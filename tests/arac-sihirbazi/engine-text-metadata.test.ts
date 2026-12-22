import { readFile } from 'node:fs/promises';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createFontCache } from '@/lib/arac-sihirbazi/engine/fonts';
import { clearMetadata, readMetadata, writeMetadata } from '@/lib/arac-sihirbazi/engine/optimize';
import { extractText } from '@/lib/arac-sihirbazi/engine/text';
import { ctx, FONT_PATH, makeA4, makeEncrypted, makePdf, makeScanned, makeTurkish, TURKISH, useNodePdfJs } from './fixtures';

beforeAll(() => useNodePdfJs());

describe('metin çıkar', () => {
  it('Türkçe metni satır sonlarıyla birlikte çıkarır', async () => {
    const result = await extractText(await makeTurkish(), {}, ctx());
    expect(result.text.split('\n')).toEqual([TURKISH, 'Müvekkil dilekçesi, duruşma tarihi']);
  });

  it('yalnızca seçili sayfaları okur', async () => {
    const result = await extractText(await makePdf({ pages: 3 }), { pages: [3, 1] }, ctx());
    expect(result.pageTexts).toEqual(['Sayfa 1', 'Sayfa 3']);
  });

  it('taranmış belgede NO_TEXT_LAYER, parolalıda ENCRYPTED', async () => {
    await expect(extractText(await makeScanned(), {}, ctx())).rejects.toMatchObject({ code: 'NO_TEXT_LAYER' });
    await expect(extractText(await makeEncrypted(), {}, ctx())).rejects.toMatchObject({ code: 'ENCRYPTED' });
  });

  it('pdf.js\'e kopya verilir: aynı baytlar ikinci kez kullanılabilir', async () => {
    const bytes = await makeA4(1);
    await extractText(bytes, {}, ctx());
    expect(bytes.byteLength).toBeGreaterThan(0);
    expect((await extractText(bytes, {}, ctx())).text).toBe('Sayfa 1');
  });
});

describe('belge bilgileri', () => {
  it('boş bırakmak ile silmek farklıdır', async () => {
    const base = await writeMetadata(await makeA4(1), { fields: { title: 'Dilekçe', author: 'Av. Ayşe Öztürk' } }, ctx());
    expect(await readMetadata(base.bytes)).toMatchObject({ title: 'Dilekçe', author: 'Av. Ayşe Öztürk' });
    const edited = await writeMetadata(base.bytes, { fields: { title: '', author: null } }, ctx());
    const meta = await readMetadata(edited.bytes);
    expect(meta.title).toBe('');
    expect('author' in meta).toBe(false);
  });

  it('hepsini temizler', async () => {
    const base = await writeMetadata(await makeA4(1), { fields: { title: 'Gizli', subject: 'Müvekkil', creator: 'Word' } }, ctx());
    expect(await readMetadata((await clearMetadata(base.bytes, {}, ctx())).bytes)).toEqual({});
  });
});

describe('yazı tipi önbelleği', () => {
  it('yazı tipi yalnızca bir kez yüklenir', async () => {
    const loader = vi.fn(async () => new Uint8Array(await readFile(FONT_PATH)));
    const cache = createFontCache(loader);
    const [a, b] = await Promise.all([cache.get(), cache.get()]);
    await cache.get();
    expect(loader).toHaveBeenCalledTimes(1);
    expect(a).toBe(b);
  });
});
