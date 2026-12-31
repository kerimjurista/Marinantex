import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { importUdfArchive } from '@/apps/web/lib/editor/udf/importUdf';
import { exportUdfFromEditorJson } from '@/apps/web/lib/editor/udf/exportUdf';
import { PostBody } from '@/components/site/post-body';
import { PostPage, PostsPage } from '@/components/site/posts-page';
import { sitePath } from '@/lib/site/address';
import { DESIGNS } from '@/lib/site/designs';
import { SAMPLE_LAWYER } from '@/lib/site/samples';
import { checkPost, matches, newPost, postDraftSchema, postProblems, postSlug, postState, queryString, readQuery, realDate, searchText, searchWords, shownPosts, videoLink, type PostRow } from '@/lib/site/post';
import { bodyImages, bodyText, cleanBody, EMPTY_BODY, excerpt, fromDocument, isEmptyBody, safeLink } from '@/lib/site/post-body';
import { postPdf } from '@/lib/site/post-pdf.server';

const ID = '11111111-1111-4111-8111-111111111111';
const text = (value: string, ...marks: string[]) => ({ type: 'text', text: value, ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}) });
const p = (...content: any[]) => ({ type: 'paragraph', content });
const doc = (...content: any[]) => ({ type: 'doc', content });
const html = (body: any) => renderToStaticMarkup(createElement(PostBody, { body, imageSrc: (id: string) => '/foto/' + id, prefix: '' }));

describe('yazının gövdesi', () => {
  it('tanınmayan öğe, öznitelik ve tehlikeli bağlantı kalmaz; süzgeç ikinci kez aynı sonucu verir', () => {
    const body = cleanBody(doc(
      { type: 'paragraph', attrs: { textAlign: 'center', onclick: 'x', style: 'y', indent: 99 }, content: [text('<script>alert(1)</script>'), { type: 'text', text: 'tık', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }, { type: 'bold' }] }] },
      { type: 'script', content: [text('kod')] },
      { type: 'image', attrs: { id: '../x', src: 'https://kotu.example/x.png' } },
      { type: 'image', attrs: { id: ID, width: 9000, align: 'x', alt: 'Çizim' } },
    ));
    const out = html(body);
    expect(out).toContain('&lt;script&gt;');
    expect(out).not.toMatch(/<script|javascript:|onclick|kotu\.example/);
    expect(bodyImages(body)).toEqual([ID]);
    expect(out).toContain('width:100%');
    expect(body.content[0].attrs).toEqual({ textAlign: 'center', indent: 6 });
    expect(cleanBody(body)).toEqual(body);
  });

  it('bozuk veya çok derin belgede de geçerli bir belge döner', () => {
    for (const bad of [null, undefined, 5, 'x', [], {}, { content: 'x' }, { content: [null, 3, { type: 'text' }] }]) expect(isEmptyBody(cleanBody(bad))).toBe(true);
    let deep: any = p(text('dip'));
    for (let n = 0; n < 5000; n++) deep = { type: 'blockquote', content: [deep] };
    expect(cleanBody(doc(deep))).toEqual(EMPTY_BODY);
    expect(cleanBody(doc({ type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'image', attrs: { id: ID } }] }] })).content[0].content![0].content![0].type).toBe('paragraph');
  });

  it('yalnız web ve e-posta bağlantısını kabul eder', () => {
    expect(safeLink('https://a.tr/x y')).toBe('https://a.tr/x%20y');
    expect(safeLink('mailto:a@b.tr')).toBe('mailto:a@b.tr');
    for (const bad of ['javascript:1', ' data:text/html,x', '//a.tr', '/x', 'https://', 7]) expect(safeLink(bad)).toBeNull();
    expect(videoLink('http://youtube.com/x')).toBeNull();
    expect(videoLink('https://youtu.be/x')).toBe('https://youtu.be/x');
  });

  it('başlık düzeylerini atlamadan, dipnotları sırayla yazar', () => {
    const note = (content: string) => ({ type: 'footnote', attrs: { content } });
    const out = html(cleanBody(doc({ type: 'heading', attrs: { level: 3 }, content: [text('A')] }, p(text('x'), note('Birinci')), { type: 'heading', attrs: { level: 3 }, content: [text('B')] }, p(note('İkinci')))));
    expect(out).toContain('<h2>A</h2>');
    expect(out).toContain('<h3>B</h3>');
    expect([...out.matchAll(/id="(yer|not)-(\d)"/g)].map((m) => m[1] + m[2])).toEqual(['yer1', 'yer2', 'not1', 'not2']);
  });
});

describe('belgeden alma', () => {
  it('UDF belgesinin biçimini yazıya taşır', async () => {
    const source = doc(
      { type: 'paragraph', attrs: { textAlign: 'center' }, content: [text('KİRA TESPİTİNDE SÜRE', 'bold')] },
      p(text('\tKiracı '), text('otuz gün', 'bold', 'italic'), text(' içinde '), text('yazılı', 'underline'), text(' bildirir.')),
      p(),
      { type: 'paragraph', content: [text('Uygulama', 'bold')] },
      { type: 'paragraph', attrs: { textAlign: 'justify', marginLeft: '66px' }, content: [text('Girintili satır.')] },
      { type: 'orderedList', attrs: { start: 1, listStyleType: 'lower-alpha' }, content: [{ type: 'listItem', content: [p(text('üç')), { type: 'bulletList', content: [{ type: 'listItem', content: [p(text('alt madde'))] }] }] }, { type: 'listItem', content: [p(text('dört'))] }] },
      { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', attrs: { colspan: 2 }, content: [p(text('Geniş'))] }] }, { type: 'tableRow', content: [{ type: 'tableCell', content: [p(text('sol'))] }, { type: 'tableCell', content: [p(text('sağ', 'italic'))] }] }] },
      p(text('Son'), { type: 'footnote', attrs: { content: 'TBK m. 344' } }),
    );
    // Gerçek bir .udf dosyasına yazılıp geri okunur.
    const { editorJson } = await importUdfArchive(exportUdfFromEditorJson(source).archive);
    const { title, body } = fromDocument(editorJson);
    expect(title).toBe('KİRA TESPİTİNDE SÜRE');
    const out = html(body);
    expect(out).not.toContain('KİRA TESPİTİNDE');
    expect(out).toContain('<p class="first">Kiracı <strong><em>otuz gün</em></strong> içinde <u>yazılı</u> bildirir.</p>');
    expect(out).toContain('<h2>Uygulama</h2>');
    expect(out).toMatch(/<p style="text-align:justify;margin-left:min\(4em, 12%\)">Girintili/);
    expect(out).toMatch(/<ol start="1" style="list-style-type:lower-alpha"><li><p>üç<\/p><ul><li><p>alt madde/);
    expect(out).toContain('<td colSpan="2"><p>Geniş</p></td>');
    expect(out).toContain('<em>sağ</em>');
    expect(out).toContain('TBK m. 344');
    expect(out).not.toContain('<p></p>');
  });

  it('cümle, imza satırı ve tek başına kalan kalın paragraf başlık sayılmaz', () => {
    const { title, body } = fromDocument(doc(p(text('Bu bir cümledir.', 'bold')), { type: 'paragraph', attrs: { textAlign: 'right' }, content: [text('Av. Ada Er', 'bold')] }));
    expect(title).toBe('');
    expect(body.content.map((node) => node.type)).toEqual(['paragraph', 'paragraph']);
    expect(fromDocument(doc(p(text('Yalnız başlık', 'bold')))).body.content).toHaveLength(1);
    expect(fromDocument(doc(p()))).toEqual({ title: '', body: EMPTY_BODY });
  });

  it('Word’ün büyük punto başlığını yazının başlığı yapar', () => {
    const sized = (value: string, fontSize: string) => ({ type: 'text', text: value, marks: [{ type: 'textStyle', attrs: { fontSize } }] });
    const { title, body } = fromDocument(doc(p(), p(sized('Fazla mesai ücreti', '34.67px')), p(sized('Metin.', '14.67px')), p(text('Hesap', 'bold')), p(text('Devam.'))));
    expect(title).toBe('Fazla mesai ücreti');
    expect(body.content.map((node) => node.type)).toEqual(['paragraph', 'heading', 'paragraph']);
    expect(fromDocument(doc(p(sized('Düz satır', '16px')), p(text('Metin.')))).title).toBe('');
  });

  it('satır içi görseli paragrafın altına alır', () => {
    const { body } = fromDocument(doc(p(text('önce'), { type: 'inlineImage', attrs: { id: ID, widthPt: 226 } }, text(' sonra'))));
    expect(body.content.map((node) => node.type)).toEqual(['paragraph', 'image']);
    expect(body.content[1].attrs?.width).toBe(50);
  });
});

describe('yazı bilgileri', () => {
  const post = postDraftSchema.parse({ ...newPost('Av. Ada Er'), title: 'İşçinin ihbar süresi', date: '2026-12-31', area: 'İş hukuku' });
  const body = cleanBody(doc(p(text('Süre kıdeme göre değişir.'))));

  it('takvimde olmayan tarihi kabul etmez', () => {
    expect(['2026-02-30', '2026-13-01', '1999-01-01', '2027-1-1', '20270101'].map(realDate)).toEqual([false, false, false, false, false]);
    expect(realDate('2028-02-29')).toBe(true);
    expect(postDraftSchema.safeParse({ date: '2026-02-30' }).success).toBe(false);
  });
  it('eksikleri söyler', () => {
    expect(postProblems(post, body)).toEqual([]);
    expect(postProblems({ ...post, title: '!?', date: '' }, EMPTY_BODY).map(({ field }) => field)).toEqual(['title', 'date', 'body']);
    expect(postProblems({ ...post, type: 'Video' }, EMPTY_BODY).map(({ field }) => field)).toEqual(['video']);
  });
  it('adresi başlıktan üretir, aynı başlığa sayı ekler', () => {
    expect(postSlug('İşçinin “ihbar” süresi: 2027', new Set())).toBe('iscinin-ihbar-suresi-2027');
    expect(postSlug('Kira', new Set(['kira', 'kira-2']))).toBe('kira-3');
    const long = postSlug('çok uzun başlık '.repeat(12), new Set());
    expect(long.length).toBeLessThanOrEqual(80);
    expect(sitePath('/yayinlar/' + long + '.pdf')).toBe(true);
    expect(['/yayinlar', '/yayinlar/a', '/yayinlar/a/b', '/yayinlar/A', '/yayinlar/a.html', '/yayinlar/..'].map(sitePath)).toEqual([true, true, false, false, false, false]);
  });
  it('ileri tarihli yazıyı günü gelince gösterir', () => {
    const row = { id: ID, slug: 'x', draft: post, live: { ...post, date: '2027-01-15' }, changed: false, updatedAt: '' } as PostRow;
    expect(postState(row, '2027-01-14')).toEqual({ kind: 'ileri', label: '15 Ocak 2027 günü yayınlanacak' });
    expect(postState({ ...row, changed: true }, '2027-01-15').kind).toBe('yayinda');
    expect(shownPosts([row], '/g/', '2027-01-14')).toEqual([]);
    expect(shownPosts([row, { ...row, live: null }], '/g/', '2027-01-15')).toHaveLength(1);
  });
  it('reklam ifadesini ve kişisel numarayı bulur, her on bir haneyi kimlik saymaz', () => {
    const bad = cleanBody(doc(p(text('Kimlik 10000000146, sayı 12345678901, telefon 0532 111 22 33, a@b.com. En iyi avukat biziz.')), p({ type: 'footnote', attrs: { content: 'TR33 0006 1005 1978 6457 8413 26' } })));
    const kinds = checkPost(post, bad).map(({ kind }) => kind);
    expect(kinds).toEqual(expect.arrayContaining(['T.C. kimlik numarası', 'Telefon numarası', 'E-posta adresi', 'IBAN', 'Övgü veya karşılaştırma']));
    expect(kinds.filter((kind) => kind === 'T.C. kimlik numarası')).toHaveLength(1);
    expect(checkPost(post, body)).toEqual([]);
    expect(checkPost({ ...post, title: 'Davanızı kazandırıyoruz', summary: 'Ücretsiz danışma' }, body).map(({ label }) => label)).toEqual(['Başlık', 'Özet']);
  });
  it('arama Türkçe harfe takılmaz ve özel işaret taşımaz', () => {
    const stored = searchText(post, body);
    for (const q of ['isci', 'İŞÇİ', 'kıdeme', 'ada er']) expect(searchWords(q).every((word) => stored.includes(word))).toBe(true);
    expect(searchWords('%_ \' ) or 1=1')).toEqual(['or', '1']);
    expect(excerpt(body)).toBe('Süre kıdeme göre değişir.');
    expect(bodyText(body)).toBe('Süre kıdeme göre değişir.');
  });
  it('süzme sorgusunu okur ve yazar', () => {
    const query = readQuery(new URLSearchParams('q=kira&tur=Makale&yil=2026&sayfa=-4&x=1'));
    expect(query).toEqual({ q: 'kira', type: 'Makale', area: '', year: '2026', page: 1 });
    expect(queryString({ ...query, page: 2 })).toBe('?q=kira&tur=Makale&yil=2026&sayfa=2');
    expect(SAMPLE_LAWYER.posts.filter((item) => matches(item, query)).length).toBe(2);
  });
});

describe('ziyaretçi sayfaları', () => {
  const look = (design: string) => ({ content: SAMPLE_LAWYER, design, palette: 0, style: {} });
  it('yazı metni HTML olarak yorumlanmaz, her tasarımda tek ana başlık vardır', () => {
    for (const { key } of DESIGNS) {
      const page = renderToStaticMarkup(createElement(PostPage, { ...look(key), slug: 'a', post: { ...newPost('<b>x</b>'), title: '<img src=x onerror=1>' }, body: EMPTY_BODY, imageSrc: (id: string) => id }));
      expect(page).not.toMatch(/<img src=x|<b>x|<script/);
      expect(page.match(/<h1/g)).toHaveLength(1);
      const list = renderToStaticMarkup(createElement(PostsPage, { ...look(key), all: SAMPLE_LAWYER.posts, found: SAMPLE_LAWYER.posts.slice(0, 2), query: readQuery(new URLSearchParams('q="><script>')) }));
      expect(list).not.toContain('<script');
      expect(list).toContain('2 yazı bulundu');
      expect(list).toContain('href="/yayinlar/1"');
    }
  });
  it('PDF üretir', async () => {
    const image = readFileSync('tests/fixtures/post-image.b64', 'utf8').trim();
    const content = cleanBody(doc({ type: 'heading', attrs: { level: 1 }, content: [text('Şartlar')] }, p(text('Ğüşiöç ₺', 'bold')), { type: 'image', attrs: { id: ID } }, { type: 'blockquote', content: [p(text('alıntı'))] }, { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableHeader', content: [p(text('b'))] }, { type: 'tableCell', content: [p()] }] }] }, p({ type: 'footnote', attrs: { content: 'not' } })));
    const file = Buffer.from(await postPdf({ post: { ...newPost('Av. Ada Er'), title: 'Başlık' }, body: content }, new Map([[ID, image]]), 'Ada Er'));
    expect(file.subarray(0, 5).toString()).toBe('%PDF-');
    expect(file.toString('latin1')).toContain('/Subtype /Image');
  }, 30_000);
});
