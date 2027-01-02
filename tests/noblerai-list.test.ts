import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ThreadList, type ThreadActs } from '@/components/hukuk-ai/thread-list';
import { dropReads, readAhead, recallList, rememberList, takeRead } from '@/lib/hukuk-ai/thread-cache';

const state = { threads: [], trash: [], consent: true, admin: false, used: 0, limit: 20 } as never;
afterEach(() => { dropReads(); vi.unstubAllGlobals(); });

describe('sohbet listesinin bellekteki kopyası', () => {
  it('sunucuda ve misafirde saklanmaz, başka hesaba gösterilmez', () => {
    rememberList('a', state);
    expect(recallList('a')).toBeNull();
    vi.stubGlobal('window', {});
    rememberList('a', state);
    rememberList('guest', state);
    expect(recallList('a')).toBe(state);
    expect(recallList('b')).toBeNull();
    expect(recallList('guest')).toBeNull();
  });

  it('üzerine gelinen sohbet bir kez istenir, tıklayınca beklenmez, sonraki açılış günceldir', async () => {
    const load = vi.fn(async () => load.mock.calls.length);
    void readAhead('s', load);
    void readAhead('s', load);
    expect(await takeRead('s', load)).toBe(1);
    expect(await takeRead('s', load)).toBe(2);
  });

  it('eskiyen, başarısız olan ve sohbet değişince düşürülen okuma yeniden istenir', async () => {
    const load = vi.fn(async () => 1);
    void readAhead('s', load, 0);
    void readAhead('s', load, 20000);
    expect(load).toHaveBeenCalledTimes(2);
    dropReads();
    void readAhead('s', load, 20001);
    expect(load).toHaveBeenCalledTimes(3);
    await expect(readAhead('x', () => Promise.reject(Error('ağ')))).rejects.toThrow('ağ');
    expect(await readAhead('x', async () => 5)).toBe(5);
  });
});

describe('sohbet listesi', () => {
  const acts = new Proxy({}, { get: () => () => {} }) as ThreadActs;
  const thread = (id: string, title: string, extra = {}) => ({ id, title, pinned: false, archived: false, updated_at: new Date().toISOString(), ...extra });
  const draw = (props = {}) => renderToStaticMarkup(createElement(ThreadList, {
    threads: [thread('1', 'Kira #tahliye'), thread('2', 'Kıdem', { pinned: true }), thread('3', 'Eski iş', { archived: true })] as never,
    trash: [{ ...thread('4', 'Silinen'), deletedAt: new Date().toISOString() }] as never,
    status: 'ready', view: 'all', current: '1', locked: false, quota: '12 / 20', hidden: false, early: false, acts, ...props,
  }));

  it('sabitleneni üstte, açık sohbeti işaretli gösterir; arşivdekini karıştırmaz', () => {
    const html = draw();
    expect(html.indexOf('Kıdem')).toBeLessThan(html.indexOf('Kira #tahliye'));
    expect(html.split('aria-current="true"')).toHaveLength(2);
    expect(html).not.toContain('Eski iş');
    expect(html).toContain('12 / 20');
    expect(html).toContain('#tahliye</option>');
  });

  it('arşiv ve çöp kutusu kendi sohbetlerini gösterir', () => {
    expect(draw({ view: 'archive' })).toContain('Eski iş');
    const bin = draw({ view: 'bin' });
    expect(bin).toContain('Silinen');
    expect(bin).toContain('Kalıcı sil');
    expect(bin).not.toContain('Kıdem');
  });

  it('sınırsız hesapta kalan soru satırı çıkmaz', () => expect(draw({ quota: '—' })).not.toContain('Bugün kalan soru'));
});
