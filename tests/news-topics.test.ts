import { expect, it } from 'vitest';
import { impactedCases, tagsOf, workspacesOf } from '@/lib/news/topics';
import { newsCopy, NO_SUMMARY } from '@/lib/news/display';

it('finds the legal area in text written with Turkish letters', () => {
  expect(workspacesOf('İşçilik alacağı ve kıdem tazminatı')).toEqual(['is']);
  expect(workspacesOf('Kişisel Verileri Koruma Kurulu: açık rıza')).toEqual(['kvkk']);
  expect(workspacesOf('KİRA ARTIŞI TÜFE oranı')).toEqual(['kira']);
});
it('does not read an area out of a part of another word', () => {
  expect(workspacesOf('Kişinin tahliyesi hakkında duyuru, bilgisayar ihalesi')).toEqual([]);
  expect(workspacesOf('Rekabet Kurumu idari para cezası verdi')).toEqual([]);
});
it('keeps whole Turkish words as tags', () => {
  const tags = tagsOf('Üniversitelerarası Kurul Yönetim Kurulu Türkiye kararı', []);
  expect(tags).toContain('üniversitelerarası');
  expect(tags).toContain('yönetim');
  expect(tags.join(' ')).not.toMatch(/(^| )(netim|niversiteleraras|rkiye)( |$)/);
});
it('suggests a case only for the same area or a tag the lawyer gave', () => {
  const cases = [
    { id: '1', title: 'Kira tespit davası', tags: [] },
    { id: '2', title: 'Boşanma', tags: ['velayet'] },
    { id: '3', title: 'Yılmaz - Kaya', tags: ['Konut'] },
  ] as unknown as Parameters<typeof impactedCases>[1];
  const news = { title: 'Konut kirası artış oranı açıklandı', summary: 'Karar kişilere duyuruldu.', workspaces: workspacesOf('Konut kirası') };
  expect(impactedCases(news, cases).map((item) => item.id).sort()).toEqual(['1', '3']);
});
it('leaves out a keyword list a site wrote for search engines', () => {
  const copy = newsCopy('T.C. Danıştay Başkanlığından', 'Danıştay, karar, idare, vergi, daire, savcı, tetkik hakimi, duyuru', 'Danıştay');
  expect(copy.summary).toBe(NO_SUMMARY);
});
