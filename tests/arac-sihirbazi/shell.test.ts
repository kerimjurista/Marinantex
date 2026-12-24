import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ENGINE_ERROR_CODES } from '@/lib/arac-sihirbazi/engine/types';
import { describeError } from '@/lib/arac-sihirbazi/hooks/errors';
import { outputFileName, toAsciiSlug } from '@/lib/arac-sihirbazi/hooks/file-name';
import { messages } from '@/lib/arac-sihirbazi/messages';
import { CATEGORY_ORDER, getActiveTool, getTool, searchTools, TOOLS } from '@/lib/arac-sihirbazi/registry';
import { toolModules } from '@/lib/arac-sihirbazi/tools';
import { knownPage } from '@/lib/page-routes';

describe('araç kaydı (registry)', () => {
  it('katalogdaki 26 araç, benzersiz slug, geçerli kategori; aktif olanların modülü var', () => {
    expect(TOOLS).toHaveLength(26);
    expect(new Set(TOOLS.map((tool) => tool.slug)).size).toBe(26);
    for (const tool of TOOLS) {
      expect(CATEGORY_ORDER).toContain(tool.category);
      expect(tool.name.length).toBeGreaterThan(0);
      expect(tool.description.length).toBeGreaterThan(0);
      expect(tool.minFiles).toBeLessThanOrEqual(tool.maxFiles);
      expect(tool.status === 'active', tool.slug).toBe(Boolean(toolModules[tool.slug]));
    }
    expect(TOOLS.filter((tool) => tool.status === 'active').map((tool) => tool.slug)).toEqual([
      'pdf-duzenle',
      'pdf-birlestir',
      'pdf-bol',
      'sayfa-cikar',
      'sayfa-sil',
      'sayfa-duzenle',
      'word-pdf',
      'excel-pdf',
      'udf-pdf',
      'gorsel-pdf',
      'metin-pdf',
      'pdf-word',
      'pdf-excel',
      'pdf-udf',
      'pdf-gorsel',
      'metin-cikar',
      'word-udf',
      'udf-word',
      'filigran',
      'sayfa-numarasi',
      'metin-ekle',
      'imza-ekle',
      'sikistir',
      'belge-bilgileri',
      'parola-kaldir',
      'parola-ekle',
    ]);
    // Parolalı dosyayı yalnızca parola kaldırma aracı kabul eder.
    expect(TOOLS.filter((tool) => tool.allowEncrypted).map((tool) => tool.slug)).toEqual(['parola-kaldir']);
    expect(getTool('pdf-birlestir')).toMatchObject({ multiple: true, minFiles: 2, maxFiles: 20 });
    expect(getTool('sayfa-cikar')).toMatchObject({ multiple: false, minFiles: 1, maxFiles: 1 });
  });

  it('yakında olan ve bilinmeyen araç açılamaz', () => {
    for (const tool of TOOLS) expect(Boolean(getActiveTool(tool.slug)), tool.slug).toBe(tool.status === 'active');
    expect(getActiveTool('olmayan-arac')).toBeUndefined();
    expect(getActiveTool('sayfa-cikar')?.slug).toBe('sayfa-cikar');
  });

  it('arama ad ve eş anlamlılarda, Türkçe harflerden bağımsız', () => {
    expect(searchTools('böl')[0].slug).toBe('pdf-bol');
    expect(searchTools('BÖL')[0].slug).toBe('pdf-bol');
    expect(searchTools('bol')[0].slug).toBe('pdf-bol');
    expect(searchTools('ayır').map((tool) => tool.slug)).toContain('pdf-bol');
    expect(searchTools('BİRLEŞ')[0].slug).toBe('pdf-birlestir');
    expect(searchTools('şifre')[0].slug).toBe('parola-kaldir');
    expect(searchTools('ıslak')[0].slug).toBe('imza-ekle');
    expect(searchTools('docx')[0].slug).toBe('word-pdf');
    expect(searchTools('jpg')[0].slug).toBe('gorsel-pdf');
    // Karşılıklı dönüşüm: arayınca iki yön de çıkar, eski ad da bulunur.
    for (const [query, both] of [['udf', ['udf-pdf', 'pdf-udf', 'word-udf', 'udf-word']], ['excel', ['excel-pdf', 'pdf-excel']], ['word', ['word-pdf', 'pdf-word', 'word-udf', 'udf-word']], ['jpg', ['gorsel-pdf', 'pdf-gorsel']], ['metin', ['metin-pdf', 'metin-cikar']]] as const) expect(searchTools(query).map((tool) => tool.slug)).toEqual(expect.arrayContaining([...both]));
    expect(searchTools('metin çıkar')[0].slug).toBe('metin-cikar');
    expect(searchTools('txt').map((tool) => tool.slug)).toContain('metin-pdf');
    expect(searchTools('kalem')[0].slug).toBe('pdf-duzenle');
    expect(searchTools('qwerty')).toEqual([]);
    expect(searchTools('html pdf')).toEqual([]);
    expect(searchTools('  ')).toHaveLength(26);
  });
});

describe('araç arama', () => {
  it('kullanıcının yazdığı gibi arayınca doğru araç ilk sırada gelir', () => {
    const wanted: Record<string, string> = {
      'pdf birleştirme': 'pdf-birlestir',
      "PDF'leri birleştir": 'pdf-birlestir',
      'pdf bölme': 'pdf-bol',
      'sayfa silme': 'sayfa-sil',
      'sayfa döndürme': 'sayfa-duzenle',
      'pdf sıkıştırma': 'sikistir',
      'dosya küçült': 'sikistir',
      'word pdf': 'word-pdf',
      "Word'den PDF'e": 'word-pdf',
      'pdf to word': 'pdf-word',
      'pdf word çevirme': 'pdf-word',
      'udf word': 'udf-word',
      'word udf': 'word-udf',
      'excel pdf yap': 'excel-pdf',
      'resimden pdf': 'gorsel-pdf',
      'şifre kaldırma': 'parola-kaldir',
      'parola ekleme': 'parola-ekle',
      'şifre koy': 'parola-ekle',
      'pdf şifreleme': 'parola-ekle',
      imzala: 'imza-ekle',
      'yazı silme': 'pdf-duzenle',
      kvkk: 'pdf-duzenle',
      excell: 'excel-pdf',
      wrod: 'word-pdf',
    };
    for (const [query, slug] of Object.entries(wanted)) expect(searchTools(query)[0]?.slug, query).toBe(slug);
    expect(searchTools('birleştirme')).toHaveLength(1);
  });

  it('her araç kendi adıyla ve her eş anlamlısıyla bulunur', () => {
    for (const tool of TOOLS) {
      expect(searchTools(tool.name)[0]?.slug, tool.name).toBe(tool.slug);
      for (const synonym of tool.synonyms) expect(searchTools(synonym).map((item) => item.slug), synonym).toContain(tool.slug);
    }
  });
});

describe('hata mesajları', () => {
  it('her motor hata kodunun kendi Türkçe mesajı var; bilinmeyen kod yedek mesaja düşer', () => {
    for (const code of ENGINE_ERROR_CODES) {
      const text = describeError({ code });
      expect(text, code).not.toBe(messages.errors.fallback);
      expect(text.length).toBeGreaterThan(10);
    }
    expect(describeError({ code: 'BILINMEYEN' })).toBe(messages.errors.fallback);
    expect(describeError(null)).toBe(messages.errors.fallback);
  });

  it('sınır mesajı neyin aşıldığını söyler', () => {
    expect(describeError({ code: 'TOO_LARGE', details: { limit: 'fileCount', max: 20, actual: 23 } })).toContain('20 dosya');
    expect(describeError({ code: 'TOO_LARGE', details: { limit: 'fileSize', max: 100 * 1024 * 1024, actual: 150 * 1024 * 1024 } })).toContain('100 MB');
    expect(describeError({ code: 'TOO_MANY_PAGES', details: { max: 1000, actual: 1200 } })).toContain('1200 sayfa');
    expect(describeError({ code: 'INVALID_RANGE', details: { reason: 'outOfBounds' } }, { pageCount: 12 })).toContain('12 sayfa');
    expect(describeError({ code: 'INVALID_RANGE', details: { reason: 'reversed' } })).toContain('3-9');
  });
});

describe('çıktı dosya adı (K8)', () => {
  it('<islem>-<tarih>-<saat>.pdf, ASCII', () => {
    expect(outputFileName('birleştirilmiş', 'pdf', new Date(2026, 11, 22, 9, 5))).toBe('birlestirilmis-20261222-0905.pdf');
    expect(toAsciiSlug('Çıkarılan Sayfalar — İĞÜŞÖ')).toBe('cikarilan-sayfalar-iguso');
    expect(toAsciiSlug('???')).toBe('cikti');
    expect(outputFileName('x', 'pdf')).toMatch(/^[a-z0-9-]+\.pdf$/);
  });
});

describe('rota kuralı', () => {
  it('ızgara ve araç sayfaları biliniyor, daha derin yol 404', () => {
    expect(knownPage('/tools/arac-sihirbazi')).toBe(true);
    expect(knownPage('/tools/arac-sihirbazi/pdf-birlestir')).toBe(true);
    expect(knownPage('/tools/arac-sihirbazi/pdf-birlestir/ek')).toBe(false);
    expect(knownPage('/tools/arac-sihirbazi-x')).toBe(false);
  });
});

describe('katman kuralı (K3)', () => {
  const root = path.resolve(__dirname, '../../lib/arac-sihirbazi');
  // Arayüz tarafı yalnızca saf yardımcılara dokunabilir; PDF işi worker üzerinden gider.
  const allowedEngine = new Set([
    'range', 'limits', 'signature', 'types', 'split-plan',
    'geometry', 'stamp-layout', 'charset', 'font-paths', 'image-type', 'image-layout', 'raster-plan',
    'metadata-fields', 'compress-levels', 'font-families', 'document-type', 'text-layout', 'editor-model', 'excel-options',
  ]);

  // Aşama 1'in duman testi artık hiçbir sayfada kullanılmıyor; dosya silinmediği için listeden çıkarılır.
  const retired = new Set(['smoke-test.tsx', 'smoke-loader.tsx']);

  async function sources(dir: string): Promise<string[]> {
    const entries = await readdir(path.join(root, dir), { withFileTypes: true });
    return entries
      .filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name) && !retired.has(entry.name))
      .map((entry) => path.join(root, dir, entry.name));
  }

  it('registry araç modüllerine referans vermez (sunucu sayfası ilk paketi şişmesin)', async () => {
    expect(await readFile(path.join(root, 'registry.ts'), 'utf8')).not.toMatch(/import\(/);
  });

  it('arayüzün dokunabildiği motor dosyaları pdf-lib ve jszip içermez', async () => {
    for (const name of allowedEngine) {
      const text = await readFile(path.join(root, 'engine', `${name}.ts`), 'utf8');
      expect(text, name).not.toMatch(/from '(pdf-lib|@pdf-lib\/fontkit|jszip|pdfjs-dist)'/);
      for (const match of text.matchAll(/^import (?!type )[^;]*from '\.\/([\w-]+)'/gm)) expect(allowedEngine.has(match[1]), `${name} -> ${match[1]}`).toBe(true);
    }
  });

  it('duman testi hiçbir sayfadan içe aktarılmıyor', async () => {
    const pages = ['app/(dashboard)/tools/arac-sihirbazi/page.tsx', 'app/(dashboard)/tools/arac-sihirbazi/[tool]/page.tsx'];
    for (const page of pages) expect(await readFile(path.resolve(__dirname, '../..', page), 'utf8')).not.toMatch(/smoke/);
  });

  it('ui, hooks ve tools motoru doğrudan çağırmaz, pdf-lib içe aktarmaz', async () => {
    const files = [...(await sources('ui')), ...(await sources('hooks')), ...(await sources('tools'))];
    expect(files.length).toBeGreaterThan(8);
    for (const file of files) {
      const text = await readFile(file, 'utf8');
      expect(text, file).not.toMatch(/from 'pdf-lib'|from '@pdf-lib\/fontkit'|import\('pdf-lib'\)/);
      for (const match of text.matchAll(/^import (type )?[^;]*from '(?:\.\.\/)+engine\/([\w-]+)'/gm)) {
        if (match[1]) continue;
        expect(allowedEngine.has(match[2]), `${path.basename(file)} -> engine/${match[2]}`).toBe(true);
      }
    }
  });

  it('kullanıcıya görünen metin ve dosya adı console\'a yazılmaz', async () => {
    const files = [...(await sources('ui')), ...(await sources('hooks')), ...(await sources('tools'))];
    for (const file of files) {
      expect(await readFile(file, 'utf8'), file).not.toMatch(/console\.(log|info|warn|error|debug)/);
    }
  });
});
