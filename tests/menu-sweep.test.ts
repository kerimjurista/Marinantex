import { gunzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { guestSource, sample } from '@/components/guest/data';
import { searchText } from '@/lib/dashboard/search-text';
import { holidaysBetween } from '@/lib/deadlines/holidays';
import { calendarFile } from '@/lib/hukuk-ai/local-tools';
import { maskNames, suitable } from '@/lib/news/editorial';
import { matchesKeyword, workspacesOf } from '@/lib/news/topics';
import { LAWS, citeArticle, searchArticles } from '@/lib/udf/laws';

const open = () => {
  const data = sample();
  const source = guestSource(data, vi.fn());
  const items = async (path: string) => (await (await source.request('/api/dashboard/' + path)).json()).items as { source?: string; date: string; name: string }[];
  return { data, source, items };
};
const year = 'calendar?from=2026-01-01&to=2028-01-01';

it('gives guests the public holidays without asking the server', async () => {
  const { items } = open();
  const list = await items('calendar/holidays?from=2027-04-20&to=2027-05-02');
  expect(list.map((item) => item.date)).toEqual(expect.arrayContaining(['2027-04-23', '2027-05-01']));
  expect(holidaysBetween('2027-07-19', '2027-07-21').map((item) => item.name)).toEqual(['Adli tatil', 'Adli tatil']);
  expect(holidaysBetween('2027-08-31', '2027-09-01').filter((item) => item.name === 'Adli tatil')).toHaveLength(1);
});
it('finds guest calendar records by case code and without Turkish letters', async () => {
  const { source, items } = open();
  const [file] = source.files().filter((item) => source.events().some((event) => event.caseId === item.id && !event.undated));
  expect((await items(`${year}&q=${file.caseCode.toLowerCase()}`)).length).toBeGreaterThan(0);
  expect((await items(`${year}&q=ornek`)).length).toBe((await items(`${year}&q=örnek`)).length);
  expect(searchText('ÇIĞ Şükrü')).toBe('cig sukru');
});
it('keeps hearings out of the task type filter', async () => {
  const { items } = open();
  const list = await items(`${year}&taskType=follow_up`);
  expect(list.length).toBeGreaterThan(0);
  expect(list.every((item) => item.source === 'task_deadline')).toBe(true);
});
it('numbers a new guest client after the last one', async () => {
  const { data, source } = open();
  const last = Math.max(...data.clients.map((client) => Number(client.id.slice(2))));
  await source.request('/api/dashboard/clients', { method: 'POST', body: JSON.stringify({ fullName: 'Yeni Örnek' }) });
  expect(data.clients[0].id).toBe(`M-${last + 1}`);
});
it('writes the record title into the calendar file, escaped and folded', () => {
  const file = calendarFile('2026-12-20T13:00:00+03:00', 'a', 'Duruşma; keşif, tanık', 'Uzun dosya adı '.repeat(12));
  expect(file).toContain('SUMMARY:Duruşma\\; keşif\\, tanık\r\n');
  expect(file).toContain('DESCRIPTION:Dosya: Uzun');
  for (const line of file.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  expect(calendarFile('2026-12-20T13:00:00+03:00', 'a')).toContain('SUMMARY:Takvim kaydı');
});
it('finds breach notices with the follow-up keyword and leaves unrelated news out', () => {
  const news = (title: string) => ({ title, summary: '', detailText: '', tags: [], workspaces: workspacesOf(title) });
  expect(matchesKeyword(news('Kamuoyu Duyurusu (Veri İhlali Bildirimi) – Örnek AŞ'), 'kişisel veri ihlali')).toBe(true);
  expect(matchesKeyword(news('Kişisel Verilerin Korunması Çalıştayı'), 'kişisel veri ihlali')).toBe(false);
  expect(matchesKeyword(news('Kira bedelinde artış oranı'), 'kira artışı')).toBe(true);
  expect(matchesKeyword(news('Uşak Barosu Başkanından ziyaret'), 'kira artışı')).toBe(false);
});
it('drops garbled headlines and keeps quoted work titles', () => {
  const item = { sourceName: 'TBMM', summary: '', link: 'https://www.tbmm.gov.tr/a' };
  expect(suitable({ ...item, title: 'n 56100 uyarınca yazılı ola^' })).toBe(false);
  expect(suitable({ ...item, title: 'e-Tebligat uygulamasında yeni dönem' })).toBe(true);
  const quoted = 'Programda “Digital Omnibus, European Data ve Privacy Reform: AB Revizyonu” başlıklı çalışma sunuldu.';
  expect(maskNames(quoted)).toBe(quoted);
});
it('searches the full text of every law', () => {
  const books = LAWS.map((law) => ({
    law,
    articles: (JSON.parse(gunzipSync(readFileSync(`public/mevzuat/${law.no}.gz`)).toString()) as string[][]).map(([label = '', title = '', text = '', gone = '']) => ({ label, title, text, gone })),
  }));
  const cite = (query: string) => searchArticles(books, query).map(({ law, article }) => citeArticle(law, article));
  expect(cite('HMK 119')).toEqual(['6100 sayılı HMK m. 119']);
  expect(cite('ihtiyati tedbir').slice(0, 5).some((item) => item.includes('HMK'))).toBe(true);
  expect(cite('kira bedeli').some((item) => item.includes('TBK m. 344'))).toBe(true);
  expect(cite('zzz bulunmaz')).toEqual([]);
});
