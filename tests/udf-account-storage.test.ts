import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocked = vi.hoisted(() => ({ access: vi.fn(), admin: vi.fn() }));
vi.mock('@/lib/office/team-access', () => ({ requireInternalOfficeUser: mocked.access }));
vi.mock('@/utils/supabase/admin', () => ({ createAdminClient: mocked.admin }));

import { DELETE, GET, PUT } from '@/app/api/udf/drafts/route';
import { PUT as PUT_LETTERHEAD } from '@/app/api/udf/letterhead/route';
import { AccountDraftSync, AccountStorageError, type DraftSyncEvent } from '@/components/tools/udf/account-drafts';
import { buildLetterhead } from '@/apps/web/lib/editor/udf';

const ID = '11111111-1111-4111-8111-111111111111';
const content = { type: 'doc', content: [] };

/** Zincirleme sorgu; hangi süzgeçlerin kullanıldığını kaydeder. */
function table(result: { data?: unknown; error?: unknown }) {
  const filters: Record<string, unknown> = {};
  const chain: Record<string, unknown> = {};
  for (const name of ['select', 'order', 'limit', 'delete', 'upsert', 'is', 'not', 'update']) chain[name] = vi.fn(() => chain);
  chain.eq = vi.fn((key: string, value: unknown) => {
    filters[key] = value;
    return chain;
  });
  chain.maybeSingle = vi.fn(async () => ({ data: null, error: null, ...result }));
  chain.then = (resolve: (value: unknown) => unknown) => Promise.resolve({ data: null, error: null, ...result }).then(resolve);
  return { chain, filters };
}
const put = (body: unknown) => new Request('http://x/api/udf/drafts', { method: 'PUT', body: JSON.stringify(body) });

beforeEach(() => {
  vi.clearAllMocks();
  mocked.access.mockResolvedValue({ ok: true, userId: 'ben', bureauId: 'büro' });
});

describe('UDF taslak uçları', () => {
  it('oturumsuz isteği reddeder', async () => {
    mocked.access.mockResolvedValue({ ok: false, status: 401, message: 'Oturum doğrulanamadı.' });
    expect((await GET(new Request('http://x/api/udf/drafts'))).status).toBe(401);
    expect((await PUT(put({}))).status).toBe(401);
    expect(mocked.admin).not.toHaveBeenCalled();
  });

  it('okuma ve silmeyi sahibi ve bürosuyla sınırlar', async () => {
    for (const call of [
      () => GET(new Request('http://x/api/udf/drafts')),
      () => GET(new Request(`http://x/api/udf/drafts?id=${ID}`)),
      () => GET(new Request(`http://x/api/udf/drafts?id=${ID}&versions=1`)),
      () => DELETE(new Request(`http://x/api/udf/drafts?id=${ID}`)),
    ]) {
      const { chain, filters } = table({ data: null });
      mocked.admin.mockReturnValue({ from: () => chain });
      await call().catch(() => undefined);
      expect(filters).toMatchObject({ owner: 'ben', bureau: 'büro' });
    }
  });

  it('başkasının taslağının sürümlerini vermez', async () => {
    const from = vi.fn(() => table({ data: null }).chain);
    mocked.admin.mockReturnValue({ from });
    expect((await GET(new Request(`http://x/api/udf/drafts?id=${ID}&version=${ID}`))).status).toBe(404);
    expect(from).toHaveBeenCalledTimes(1);
  });

  it('kaydı oturumdaki kullanıcı adına yapar, çakışmayı bildirir', async () => {
    const rpc = vi.fn(async () => ({ data: { state: 'conflict' }, error: null }));
    mocked.admin.mockReturnValue({ rpc, from: () => table({ data: null }).chain });
    const response = await PUT(put({ id: ID, name: 'Dilekçe', content, revision: 2, owner: 'başkası' }));
    expect(rpc).toHaveBeenCalledWith('udf_save_draft', expect.objectContaining({ p_owner: 'ben', p_bureau: 'büro', p_revision: 2 }));
    expect([response.status, (await response.json()).code]).toEqual([409, 'CONFLICT']);
  });

  it('tablolar kurulmadıysa saklamanın kapalı olduğunu söyler', async () => {
    mocked.admin.mockReturnValue({ from: () => table({ error: { code: 'PGRST205' } }).chain });
    const response = await GET(new Request('http://x/api/udf/drafts'));
    expect([response.status, (await response.json()).code]).toEqual([503, 'STORAGE_OFF']);
  });

  it('çok büyük belgeyi ve geçersiz veriyi geri çevirir', async () => {
    mocked.admin.mockReturnValue({});
    expect((await PUT(put({ id: ID, name: 'x', content: { type: 'doc', x: 'a'.repeat(4 * 1024 * 1024) }, revision: 0 }))).status).toBe(413);
    expect((await PUT(put({ id: 'x', name: '', content: {}, revision: -1 }))).status).toBe(400);
  });

  it('editörün ürettiği anteti kabul eder', async () => {
    mocked.admin.mockReturnValue({ from: () => table({}).chain });
    const letterhead = buildLetterhead({ officeName: 'ÖRNEK', details: 'Adres', alignment: 'center', logo: null, firstPageOnly: true, footerText: 'Alt', numbering: 'total' });
    expect((await PUT_LETTERHEAD(put(letterhead))).status).toBe(200);
    expect((await PUT_LETTERHEAD(put({ header: 'x' }))).status).toBe(400);
  });
});

describe('taslağı hesaba yazma', () => {
  function setup(save: ConstructorParameters<typeof AccountDraftSync>[1]) {
    const events: DraftSyncEvent[] = [];
    const sync = new AccountDraftSync((event) => events.push({ ...event, draft: { ...event.draft } } as DraftSyncEvent), save, 60_000);
    sync.enabled = true;
    return { sync, events };
  }

  it('istek sürerken yazılanı sonraki istekte, doğru revizyonla yollar', async () => {
    const calls: Array<[string, number]> = [];
    let release = () => undefined as void;
    const { sync, events } = setup(async (draft) => {
      calls.push([draft.name, draft.revision]);
      if (calls.length === 1) await new Promise<void>((resolve) => (release = resolve));
      return { revision: draft.revision + 1, updatedAt: '' };
    });
    sync.queue({ name: 'a', content });
    const done = sync.flush();
    sync.queue({ name: 'b', content });
    release();
    await done;
    expect(calls).toEqual([['a', 0], ['b', 1]]);
    expect(events.map((event) => event.type === 'saved' && event.upToDate)).toEqual([false, true]);
  });

  it('belge değişince bekleyen kayıt eski taslağa yazılır', async () => {
    const ids: string[] = [];
    const { sync } = setup(async (draft) => {
      ids.push(draft.id);
      return { revision: 1, updatedAt: '' };
    });
    const first = sync.queue({ name: 'a', content }).id;
    sync.attach(null);
    const second = sync.queue({ name: 'b', content }).id;
    await sync.flush();
    await sync.flush();
    expect(second).not.toBe(first);
    expect(ids).toEqual([first, second]);
  });

  const written = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
  /** Sunucudaki tek taslak; kayıt kuralı veritabanı işleviyle aynıdır. */
  function server(text: string, revision: number) {
    const row = { id: ID, name: 'Dilekçe', revision, content: written(text) as Record<string, unknown> };
    const versions: unknown[] = [];
    let lost = false;
    const events: DraftSyncEvent[] = [];
    const sync = new AccountDraftSync(
      (event) => events.push({ ...event, draft: { ...event.draft } } as DraftSyncEvent),
      async (draft) => {
        expect(draft.id).toBe(ID);
        if (draft.revision !== row.revision) throw new AccountStorageError('değişti', 'CONFLICT');
        if (draft.keepPrevious) versions.push(row.content);
        Object.assign(row, { name: draft.name, content: draft.content, revision: row.revision + 1 });
        if (lost) {
          lost = false;
          throw new AccountStorageError('yok', 'OFFLINE');
        }
        return { revision: row.revision, updatedAt: '' };
      },
      60_000,
      async () => ({ ...row }),
    );
    sync.enabled = true;
    return { row, versions, events, sync, loseNextAnswer: () => (lost = true) };
  }

  it('başka yerde değişen belge tek kalır, oradaki hâli sürüm olur', async () => {
    const { row, versions, events, sync } = server('öteki', 4);
    sync.attach({ id: ID, revision: 3 }, false, written('ilk'));
    sync.queue({ name: 'Dilekçe', content: written('benim') });
    await sync.flush();
    expect(row).toMatchObject({ name: 'Dilekçe', revision: 5, content: written('benim') });
    expect(versions).toEqual([written('öteki')]);
    expect(events).toMatchObject([{ type: 'saved', replaced: true, draft: { id: ID, revision: 5 } }]);
  });

  it('yanıtı kaybolan kendi kaydını başkasının değişikliği sanmaz', async () => {
    const { row, versions, events, sync, loseNextAnswer } = server('ilk', 1);
    sync.attach({ id: ID, revision: 1 }, false, written('ilk'));
    loseNextAnswer();
    sync.queue({ name: 'Dilekçe', content: written('a') });
    await sync.flush();
    sync.queue({ name: 'Dilekçe', content: written('ab') });
    await sync.flush();
    expect(row.content).toEqual(written('ab'));
    expect(versions).toEqual([]);
    expect(events.at(-1)).toMatchObject({ type: 'saved', replaced: false });
  });

  it('sürekli çakışmada durur, yazılanı bekletir', async () => {
    let count = 0;
    const events: DraftSyncEvent[] = [];
    const sync = new AccountDraftSync((event) => events.push(event), async () => {
      count += 1;
      throw new AccountStorageError('değişti', 'CONFLICT');
    }, 60_000, async () => ({ id: ID, name: 'x', revision: 9, content }));
    sync.enabled = true;
    sync.attach({ id: ID, revision: 1 });
    sync.queue({ name: 'a', content });
    await sync.flush();
    expect(count).toBe(4);
    expect([events.at(-1)?.type, sync.idle]).toEqual(['failed', false]);
  });

  it('çakışma okunamazken yazılan yeni hâli eskisiyle değiştirmez', async () => {
    const sent: unknown[] = [];
    let conflict = true;
    const sync: AccountDraftSync = new AccountDraftSync(
      () => undefined,
      async (draft) => {
        if (conflict) throw new AccountStorageError('değişti', 'CONFLICT');
        sent.push(draft.content);
        return { revision: 2, updatedAt: '' };
      },
      60_000,
      async () => {
        sync.queue({ name: 'a', content: written('yeni') });
        throw new AccountStorageError('yok', 'OFFLINE');
      },
    );
    sync.enabled = true;
    sync.attach({ id: ID, revision: 1 });
    sync.queue({ name: 'a', content: written('eski') });
    await sync.flush();
    conflict = false;
    await sync.flush();
    expect(sent).toEqual([written('yeni')]);
  });

  it('aynı taslak yeniden açılınca bekleyen kaydın sürümünü bilir', async () => {
    const { row, versions, sync } = server('ilk', 1);
    sync.attach({ id: ID, revision: 1 });
    sync.queue({ name: 'Dilekçe', content: written('a') });
    sync.attach({ id: ID, revision: 1 });
    sync.queue({ name: 'Dilekçe', content: written('ab') });
    await sync.flush();
    await sync.flush();
    expect([row.content, versions]).toEqual([written('ab'), []]);
  });

  it('bağlantı koparsa içeriği tutar, silinen taslağı geri yazmaz', async () => {
    let online = false;
    let count = 0;
    const { sync, events } = setup(async () => {
      if (!online) throw new AccountStorageError('yok', 'OFFLINE');
      count += 1;
      return { revision: 1, updatedAt: '' };
    });
    const { id } = sync.queue({ name: 'a', content });
    await sync.flush();
    expect(events[0]?.type).toBe('failed');
    online = true;
    await sync.flush();
    expect(count).toBe(1);
    sync.queue({ name: 'b', content });
    sync.forget(id);
    await sync.flush();
    expect(count).toBe(1);
  });
});
