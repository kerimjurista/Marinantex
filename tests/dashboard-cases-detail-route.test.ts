import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocked = vi.hoisted(() => ({
  requireInternalOfficeUser: vi.fn(),
  createAdminClient: vi.fn(),
  canAccessCase: vi.fn(),
}));

vi.mock('@/lib/office/team-access', () => ({
  requireInternalOfficeUser: mocked.requireInternalOfficeUser,
}));

vi.mock('@/utils/supabase/admin', () => ({
  createAdminClient: mocked.createAdminClient,
}));

vi.mock('@/lib/dashboard/access', () => ({
  canAccessCase: mocked.canAccessCase,
}));

import { GET, PATCH } from '@/app/api/dashboard/cases/detail/route';

function buildCaseQueryChain(result: unknown) {
  const chain = {
    select: vi.fn(),
    eq: vi.fn(),
    maybeSingle: vi.fn(),
  };
  chain.select.mockReturnValue(chain);
  chain.eq.mockReturnValue(chain);
  chain.maybeSingle.mockResolvedValue(result);
  return chain;
}

function buildCaseClientsQueryChain(result: unknown) {
  const chain = {
    select: vi.fn(),
    eq: vi.fn(),
    is: vi.fn(),
  };
  chain.select.mockReturnValue(chain);
  chain.eq.mockReturnValue(chain);
  chain.is.mockResolvedValue(result);
  return chain;
}

function buildClientsLookupChain(result: unknown) {
  const chain = {
    select: vi.fn(),
    in: vi.fn(),
    is: vi.fn(),
  };
  chain.select.mockReturnValue(chain);
  chain.in.mockReturnValue(chain);
  chain.is.mockResolvedValue(result);
  return chain;
}

describe('GET /api/dashboard/cases/detail', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 403 when case access is denied', async () => {
    mocked.requireInternalOfficeUser.mockResolvedValue({
      ok: true,
      userId: 'actor-user',
      role: 'assistant',
    });
    mocked.canAccessCase.mockResolvedValue(false);
    const admin = { from: vi.fn() };
    mocked.createAdminClient.mockReturnValue(admin);

    const response = await GET(
      new Request('http://localhost/api/dashboard/cases/detail?caseId=11111111-1111-4111-8111-111111111111'),
    );
    const payload = (await response.json()) as { error?: string };

    expect(response.status).toBe(403);
    expect(payload.error).toBe('Bu dosyayı görüntüleme yetkiniz yok.');
    expect(admin.from).not.toHaveBeenCalled();
  });

  it('returns case detail for authorized lawyer', async () => {
    mocked.requireInternalOfficeUser.mockResolvedValue({
      ok: true,
      userId: 'lawyer-user',
      role: 'lawyer',
    });
    mocked.canAccessCase.mockResolvedValue(true);

    const caseLookup = buildCaseQueryChain({
      data: {
        id: '11111111-1111-4111-8111-111111111111',
        lawyer_id: 'lawyer-user',
        title: 'Örnek Dosya',
        status: 'open',
        file_no: '2026/100',
        case_code: 'MRN-2026-ABC123',
        tags: ['icra'],
        overview_notes: 'Özet',
        overview_notes_updated_at: '2026-03-26T10:00:00.000Z',
        updated_at: '2026-03-26T10:00:00.000Z',
        created_at: '2026-03-25T10:00:00.000Z',
      },
      error: null,
    });
    const caseClientsLookup = buildCaseClientsQueryChain({
      data: [
        {
          id: 'rel-1',
          case_id: '11111111-1111-4111-8111-111111111111',
          client_id: '22222222-2222-4222-8222-222222222222',
          public_ref_code: 'CLI-REF-1',
          relation_note: 'Asil',
          created_at: '2026-03-26T10:00:00.000Z',
        },
      ],
      error: null,
    });
    const aiSummaryLookup = buildCaseQueryChain({
      data: {
        id: 'sum-1',
        summary_text: 'AI özeti',
        status: 'ready',
        last_generated_at: '2026-03-26T11:00:00.000Z',
        updated_at: '2026-03-26T11:00:00.000Z',
      },
      error: null,
    });
    const clientsLookup = buildClientsLookupChain({
      data: [
        {
          id: '22222222-2222-4222-8222-222222222222',
          full_name: 'Müvekkil A',
          email: 'client@example.com',
          file_no: 'CL-100',
          public_ref_code: 'CL-REF-100',
        },
      ],
      error: null,
    });

    const admin = {
      from: vi
        .fn()
        .mockReturnValueOnce(caseLookup)
        .mockReturnValueOnce(buildCaseQueryChain({ data: { full_name: 'Örnek Avukat' } }))
        .mockReturnValueOnce(buildCaseQueryChain({ data: { details: { court: 'Ankara 3. Asliye Hukuk Mahkemesi' } }, error: null }))
        .mockReturnValueOnce(buildCaseQueryChain({ data: { settings: { card: { style: 'lacivert', phone: '', email: '', kep: '', web: '', bar: '', registry: '', address: 'Kızılay' } } } }))
        .mockReturnValueOnce({ select: () => ({ eq: () => ({ order: () => ({ limit: () => ({ data: [] }) }) }) }) })
        .mockReturnValueOnce(caseClientsLookup)
        .mockReturnValueOnce(aiSummaryLookup)
        .mockReturnValueOnce(clientsLookup),
    };
    mocked.createAdminClient.mockReturnValue(admin);

    const response = await GET(
      new Request('http://localhost/api/dashboard/cases/detail?caseId=11111111-1111-4111-8111-111111111111'),
    );
    const payload = (await response.json()) as {
      case?: { id?: string; linkedClients?: Array<{ id: string }> };
      aiSummary?: { id?: string } | null;
    };

    expect(response.status).toBe(200);
    expect(payload.case?.id).toBe('11111111-1111-4111-8111-111111111111');
    expect(payload.case).toMatchObject({ lawyer: 'Örnek Avukat', canEdit: true, notes: [], lawyerAddress: 'Kızılay', petitionDetails: { court: 'Ankara 3. Asliye Hukuk Mahkemesi', caseNumber: '' } });
    expect(payload.case?.linkedClients?.length).toBe(1);
    expect(payload.aiSummary?.id).toBe('sum-1');
  });
});

const change = (action: string) =>
  PATCH(
    new Request('https://example.invalid/api/dashboard/cases/detail', {
      method: 'PATCH',
      body: JSON.stringify({
        action,
        caseId: '11111111-1111-4111-8111-111111111111',
        updatedAt: '2026-03-26T11:00:00.000Z',
        title: 'Yeni başlık',
        fileNo: 'ABC',
        tags: ['icra'],
      }),
    }),
  );
it('rejects assistant edits and non-owner changes', async () => {
  mocked.requireInternalOfficeUser.mockResolvedValue({ ok: true, userId: 'other', role: 'assistant' });
  expect((await change('edit')).status).toBe(403);
  mocked.requireInternalOfficeUser.mockResolvedValue({ ok: true, userId: 'other', role: 'lawyer' });
  const q = buildCaseQueryChain({ data: null });
  mocked.createAdminClient.mockReturnValue({ from: () => q });
  expect((await change('trash')).status).toBe(403);
  expect(q.eq).toHaveBeenCalledWith('lawyer_id', 'other');
});
it.each([
  ['edit', 'open'],
  ['trash', 'open'],
  ['restore', 'closed'],
  ['restore', 'open'],
])('scopes %s to the owner and version (%s)', async (action, previousStatus) => {
  mocked.requireInternalOfficeUser.mockResolvedValue({ ok: true, userId: 'owner', role: 'lawyer' });
  const read = buildCaseQueryChain({ data: { tags: action === 'restore' ? ['__lex_trash__'] : [] } });
  const write = buildCaseQueryChain({ data: { id: 'one' } });
  const update = vi.fn(() => write);
  // Eski kayıtta önceki durum yazmıyorsa dosya açık olarak döner.
  const history = {
    ...Object.fromEntries(['select', 'eq', 'order', 'limit'].map((name) => [name, () => history])),
    maybeSingle: async () => ({ data: { metadata: previousStatus === 'open' ? {} : { previousStatus } } }),
  } as Record<string, unknown>;
  const from = vi.fn().mockReturnValueOnce(read);
  if (action === 'restore') from.mockReturnValueOnce(history);
  mocked.createAdminClient.mockReturnValue({
    from: from.mockReturnValueOnce({ update }).mockReturnValueOnce({ insert: vi.fn() }),
  });
  expect((await change(action)).status).toBe(200);
  expect(write.eq).toHaveBeenCalledWith('lawyer_id', 'owner');
  expect(write.eq).toHaveBeenCalledWith('updated_at', '2026-03-26T11:00:00.000Z');
  expect(update).toHaveBeenCalledWith(
    expect.objectContaining(
      action === 'edit'
        ? { file_no: 'ABC' }
        : action === 'trash'
          ? { status: 'archived', tags: ['__lex_trash__'] }
          : { status: previousStatus, tags: [] },
    ),
  );
});

it('dava bilgilerini yalnız dosya kaydedildiyse yazar, yazılamazsa söyler', async () => {
  mocked.requireInternalOfficeUser.mockResolvedValue({ ok: true, userId: 'owner', role: 'lawyer' });
  const send = async (written: unknown, saved: { error: unknown }) => {
    const upsert = vi.fn(async () => saved);
    const from = vi
      .fn()
      .mockReturnValueOnce(buildCaseQueryChain({ data: { tags: [] } }))
      .mockReturnValueOnce({ update: () => buildCaseQueryChain({ data: written }) })
      .mockReturnValueOnce({ upsert })
      .mockReturnValueOnce({ insert: vi.fn() });
    mocked.createAdminClient.mockReturnValue({ from });
    const body = { action: 'edit', caseId: '11111111-1111-4111-8111-111111111111', updatedAt: '2026-03-26T11:00:00.000Z', title: 'Dosya', fileNo: '', tags: [], petitionDetails: { opponent: ' Deneme A.Ş. ' } };
    const response = await PATCH(new Request('https://example.invalid/', { method: 'PATCH', body: JSON.stringify(body) }));
    return { status: response.status, body: await response.json(), upsert };
  };
  const saved = await send({ id: 'one' }, { error: null });
  expect(saved.body).toEqual({ ok: true, petitionDetailsFailed: false });
  expect(saved.upsert).toHaveBeenCalledWith(expect.objectContaining({ updated_by: 'owner', details: { court: '', caseNumber: '', clientAddress: '', opponent: 'Deneme A.Ş.', opponentAddress: '' } }), { onConflict: 'case_id' });
  expect((await send({ id: 'one' }, { error: { code: 'x' } })).body.petitionDetailsFailed).toBe(true);
  const stale = await send(null, { error: null });
  expect(stale.status).toBe(409);
  expect(stale.upsert).not.toHaveBeenCalled();
});
