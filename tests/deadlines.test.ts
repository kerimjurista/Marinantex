import { afterEach, describe, expect, it } from 'vitest';
import { addDays, calculateDeadline, hgkNote, lawRef, longDate, remaining, type DeadlineInput } from '@/lib/deadlines/engine';
import { hasHolidays, holidayOn } from '@/lib/deadlines/holidays';
import { calculatorUrl, deadlineFacts, deadlineHint } from '@/lib/deadlines/hint';
import { presets } from '@/lib/deadlines/presets';
import { deadlineTask, saveDeadline } from '@/lib/deadlines/save';

const run = (date: string, amount: number, unit: DeadlineInput['unit'], regime: DeadlineInput['regime'] = 'hmk', more: Partial<DeadlineInput> = {}) => {
  const result = calculateDeadline({ date, amount, unit, regime, ...more });
  if (!result.ok) throw new Error(result.reason);
  return result;
};
const own = process.env.TZ;
afterEach(() => {
  process.env.TZ = own;
});

describe.each(['Europe/Istanbul', 'America/New_York', 'UTC', 'Pacific/Kiritimati'])('M6 zorunlu örnekler (%s)', (zone) => {
  it.each([
    ['2026-12-10', 7, 'gün', 'iik', {}, '17.12.2026 Perşembe'],
    ['2026-12-31', 15, 'gün', 'kabahat', {}, '15.01.2027 Cuma'],
    ['2026-12-18', 2, 'hafta', 'hmk', {}, '04.01.2027 Pazartesi'],
    ['2027-02-23', 2, 'hafta', 'hmk', {}, '12.03.2027 Cuma'],
    ['2027-05-05', 2, 'hafta', 'hmk', {}, '20.05.2027 Perşembe'],
    ['2026-12-01', 2, 'hafta', 'hmk', { electronic: true }, '21.12.2026 Pazartesi'],
    ['2026-07-10', 2, 'hafta', 'hmk', { seenInRecess: 'hayır' }, '07.09.2026 Pazartesi'],
    ['2026-08-10', 2, 'hafta', 'cmk', {}, '03.09.2026 Perşembe'],
    ['2026-07-21', 7, 'gün', 'iik', {}, '28.07.2026 Salı'],
  ] as const)('%s + %i %s (%s)', (date, amount, unit, regime, more, expected) => {
    process.env.TZ = zone;
    expect(longDate(run(date, amount, unit, regime, more).due)).toBe(expected);
  });
  it('31 Ocak + 1 ay Şubat’ın son günüdür', () => {
    process.env.TZ = zone;
    // 28.02.2026 cumartesi, 28.02.2027 pazar: süre ayın son gününde dolar, M1b ile ilk iş gününe geçer.
    expect(run('2026-01-31', 1, 'ay').steps[1].date).toBe('2026-02-28');
    expect(longDate(run('2026-01-31', 1, 'ay').due)).toBe('02.03.2026 Pazartesi');
    expect(run('2027-01-31', 1, 'ay').steps[1].date).toBe('2027-02-28');
    expect(longDate(run('2027-01-31', 1, 'ay').due)).toBe('01.03.2027 Pazartesi');
    // Hafta içine rastlayan ay sonu kaymaz.
    expect(longDate(run('2026-03-31', 1, 'ay').due)).toBe('30.04.2026 Perşembe');
  });
});

describe('gün, hafta, ay', () => {
  it('ay ve yıl sınırları', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(run('2026-11-30', 3, 'ay').steps[1].date).toBe('2027-02-28');
    expect(run('2026-10-15', 2, 'ay').due).toBe('2026-12-15');
  });
  it('yaz saatinin değiştiği ülkelerde de gün kaymaz', () => {
    for (const zone of ['America/New_York', 'Europe/Berlin']) {
      process.env.TZ = zone;
      expect(run('2026-10-26', 7, 'gün').due).toBe('2026-11-02');
      expect(run('2026-03-06', 7, 'gün').due).toBe('2026-03-13');
    }
  });
  it('e-tebligatta tebliğ günü ayrı adımdır', () => {
    const { steps, served } = run('2026-12-01', 2, 'hafta', 'hmk', { electronic: true });
    expect(served).toBe('2026-12-06');
    expect(steps[1]).toMatchObject({ title: 'Tebliğ tarihi', date: '2026-12-06', law: { label: 'Tebligat K. m. 7/a' } });
  });
  it('geçersiz girişte tarih vermez', () => {
    for (const date of ['', '2026-02-30', '30.01.2026', '2026-13-01']) expect(calculateDeadline({ date, amount: 7, unit: 'gün', regime: 'hmk' }).ok).toBe(false);
    for (const amount of [0, -1, 1.5, NaN, 1000]) expect(calculateDeadline({ date: '2026-12-10', amount, unit: 'gün', regime: 'hmk' }).ok).toBe(false);
  });
});

describe('tatiller', () => {
  it('yarım gün iş günüdür ve uyarır', () => {
    for (const [date, due] of [['2026-10-21', '2026-10-28'], ['2026-03-12', '2026-03-19'], ['2026-05-19', '2026-05-26'], ['2027-03-01', '2027-03-08']]) {
      const result = run(date, 7, 'gün');
      expect(result.due).toBe(due);
      expect(result.warnings.join()).toContain('öğleden sonra tatil');
    }
    expect(run('2026-12-10', 7, 'gün').warnings).toEqual([]);
  });
  it('bayram ve hafta sonu art arda atlanır', () => {
    // 27.05.2026 Kurban 1. gün … 30.05 cumartesi, 31.05 pazar → 01.06 pazartesi
    expect(run('2026-05-20', 7, 'gün').due).toBe('2026-06-01');
    expect(run('2026-10-22', 7, 'gün').due).toBe('2026-10-30');
  });
  it('2026–2027 günleri', () => {
    const days = (year: number, half: boolean) => {
      const list: string[] = [];
      for (let day = year + '-01-01'; day.startsWith(String(year)); day = addDays(day, 1)) if (holidayOn(day) && !!holidayOn(day)!.half === half) list.push(day.slice(5));
      return list;
    };
    expect(days(2026, false)).toEqual(['01-01', '03-20', '03-21', '03-22', '04-23', '05-01', '05-19', '05-27', '05-28', '05-29', '05-30', '07-15', '08-30', '10-29']);
    expect(days(2026, true)).toEqual(['03-19', '05-26', '10-28']);
    expect(days(2027, false)).toEqual(['01-01', '03-09', '03-10', '03-11', '04-23', '05-01', '05-16', '05-17', '05-18', '05-19', '07-15', '08-30', '10-29']);
    expect(days(2027, true)).toEqual(['03-08', '05-15', '10-28']);
    expect([hasHolidays('2025-12-31'), hasHolidays('2028-01-01')]).toEqual([false, false]);
  });
  it('kapsam dışındaki yılda kesin tarih vermez', () => {
    for (const [date, amount, unit] of [['2027-12-20', 2, 'hafta'], ['2027-11-10', 60, 'gün'], ['2025-06-01', 7, 'gün']] as const) {
      const result = calculateDeadline({ date, amount, unit, regime: 'hmk' });
      expect(result).toMatchObject({ ok: false });
      expect(result).not.toHaveProperty('due');
      if (!result.ok) expect(result.reason).toContain('2026–2027');
    }
    // Başlangıç 2025'te, son gün 2026'da ise hesap yapılabilir.
    expect(run('2025-12-26', 2, 'hafta').due).toBe('2026-01-09');
  });
});

describe('adli tatil', () => {
  it('yalnız son gün 20 Temmuz–31 Ağustos arasındaysa uygulanır', () => {
    const due = (date: string) => run(date, 7, 'gün', 'hmk', { seenInRecess: 'hayır' }).due;
    expect(due('2026-07-10')).toBe('2026-07-17');
    expect(due('2026-07-13')).toBe('2026-09-07');
    expect(due('2026-08-24')).toBe('2026-09-07');
    expect(due('2026-08-25')).toBe('2026-09-01');
  });
  it('HMK: yanıta göre uzar, bilinmiyorsa erken tarih öne çıkar', () => {
    const no = run('2026-07-10', 2, 'hafta', 'hmk', { seenInRecess: 'hayır' });
    expect(no).toMatchObject({ due: '2026-09-07', notes: [hgkNote], alternatives: [], asksRecess: true });
    const yes = run('2026-07-10', 2, 'hafta', 'hmk', { seenInRecess: 'evet' });
    expect(yes).toMatchObject({ due: '2026-07-24', alternatives: [], asksRecess: true });
    for (const seenInRecess of ['bilmiyorum', undefined] as const) {
      const unknown = run('2026-07-10', 2, 'hafta', 'hmk', { seenInRecess });
      expect(unknown.due).toBe('2026-07-24');
      expect(unknown.alternatives.map((item) => item.date)).toEqual(['2026-09-07']);
      expect(unknown.alternatives[0].text).toContain('HGK 2017/20-2873');
    }
    expect(run('2026-12-10', 2, 'hafta').asksRecess).toBe(false);
  });
  it('İYUK 7 Eylül, ihtiyat notu ve ara vermeyen mahkeme uyarısıyla', () => {
    const result = run('2026-06-15', 60, 'gün', 'iyuk');
    expect(result.due).toBe('2026-09-07');
    expect(result.notes.join()).toContain('ihtiyaten erken tarih');
    expect(result.alternatives[0].date).toBe('2026-08-14');
  });
  it('CMK 3 Eylül; 2027’de cuma', () => {
    expect(longDate(run('2027-08-02', 2, 'hafta', 'cmk').due)).toBe('03.09.2027 Cuma');
  });
  it('İİK, Kabahatler ve bilinmeyen kanunda uzama yok', () => {
    expect(run('2026-07-21', 5, 'gün', 'iik').due).toBe('2026-07-27');
    const fine = run('2026-07-10', 15, 'gün', 'kabahat');
    expect(fine.due).toBe('2026-07-27');
    expect(fine.notes.join()).toContain('uzatılmadı');
    expect(run('2026-07-10', 15, 'gün', 'diger').notes.join()).toContain('uzatma yapılmadı');
  });
  it('tatil nedeniyle adli tatile kayan son günde erken tarih kalır, diğeri not olur', () => {
    // 19.07.2026 pazar → 20.07.2026 pazartesi
    const result = run('2026-07-12', 7, 'gün', 'hmk');
    expect(result.due).toBe('2026-07-20');
    expect(result.alternatives.map((item) => item.date)).toEqual(['2026-09-07']);
  });
  it('gösterilen tarih hiçbir gün için diğer tarihten geç, tatil veya kapsam dışı olmaz', () => {
    for (let day = '2026-01-01'; day < '2027-10-20'; day = addDays(day, 1))
      for (const item of presets)
        for (const electronic of [false, true]) {
          const result = calculateDeadline({ date: day, amount: item.amount, unit: item.unit, regime: item.regime, electronic });
          if (!result.ok) throw new Error(day + item.id);
          const off = holidayOn(result.due);
          if ((off && !off.half) || /Cumartesi|Pazar$/.test(longDate(result.due)) || result.due < result.served) throw new Error(day + ' ' + item.id + ' ' + result.due);
          if (item.regime === 'hmk') for (const other of result.alternatives) if (other.date <= result.due) throw new Error(day + ' ' + item.id);
        }
  });
});

describe('hazır süreler', () => {
  it('her birinde süre, madde ve başlangıç olayı vardır', () => {
    expect(presets.map((item) => [item.law, item.amount, item.unit].join(' '))).toEqual([
      'HMK m. 127 2 hafta', 'HMK m. 317/2 2 hafta', 'HMK m. 345 2 hafta', 'HMK m. 361 2 hafta', 'CMK m. 273 2 hafta', 'CMK m. 291 2 hafta',
      'İİK m. 62 7 gün', 'İİK m. 168 5 gün', 'Kabahatler K. m. 27 15 gün', 'İYUK m. 7 60 gün', 'İYUK m. 7 30 gün',
    ]);
    for (const item of presets) {
      expect(item.start.length).toBeGreaterThan(5);
      expect(lawRef(item.law).url).toMatch(/^https:\/\/www\.mevzuat\.gov\.tr\//);
    }
    expect(new Set(presets.map((item) => item.id)).size).toBe(presets.length);
  });
  it('kalan gün', () => {
    expect(remaining('2026-12-30', '2026-12-23')).toEqual({ days: 7, past: false, text: '7 gün kaldı.' });
    expect(remaining('2026-12-23', '2026-12-23').text).toBe('Bugün son gün.');
    expect(remaining('2026-12-20', '2026-12-23')).toMatchObject({ past: true, text: 'Süre 3 gün önce doldu.' });
  });
});

describe('Noblerai’den aktarım', () => {
  const link = (...texts: string[]) => calculatorUrl(deadlineHint(texts.map(deadlineFacts), '2026-12-23'));
  it('kesin tarih ve tek tür taşınır', () => {
    expect(link('Gerekçeli karar 10.12.2026 tarihinde tebliğ edildi, iş mahkemesi kararına istinaf süresi ne zaman biter?')).toBe('/tools/sure-hesaplayici?tarih=2026-12-10&tur=istinaf');
    expect(link('Bu belgeye ne kadar sürede itiraz edilir?', 'KAMBİYO SENETLERİNE ÖZGÜ ÖDEME EMRİ\nTebliğ tarihi: 14 Aralık 2026\nDüzenleme tarihi: 01.12.2026')).toBe('/tools/sure-hesaplayici?tarih=2026-12-14&tur=kambiyo');
    expect(link('Ceza mahkemesi kararını 15.12.2026’da tebliğ aldım, temyiz edeceğim')).toBe('/tools/sure-hesaplayici?tarih=2026-12-15&tur=ceza-temyiz');
  });
  it('kesin değilse boş gelir', () => {
    for (const text of [
      'Karar tarihi 10.12.2026, istinaf süresi nedir?', // tebliğ tarihi değil
      '10.12.2026 tarihli karar tebliğ edildi, istinaf?', // tarih kararın
      '01.12.2026 tarihinde tebliğ edildi. Diğer karar 05.12.2026 tarihinde tebliğ edildi.', // iki tarih
      'E-tebligat 10.12.2026 tarihinde tebliğ edildi', // ulaşma mı, tebliğ mi belli değil
      'Dün tebliğ edildi', '30.02.2026 tarihinde tebliğ edildi', '10.01.2027 tarihinde tebliğ edildi', 'Usulsüz tebliğ, tebliğ tarihi: 10.12.2026',
    ]) expect([text, link(text).includes('tarih=')]).toEqual([text, false]);
    expect(link('İstinaf süresi nedir?')).toBe('/tools/sure-hesaplayici'); // hukuk mu ceza mı belli değil
    expect(link('Ödeme emrine itiraz süresi')).toBe('/tools/sure-hesaplayici');
    expect(link('Soruda 01.12.2026 tarihinde tebliğ', 'Tebliğ tarihi: 05.12.2026')).toBe('/tools/sure-hesaplayici');
  });
  it('adrese yalnız tarih ve tür girer', () => {
    const url = new URL(link('Ahmet Kurgusal, 12345678901, ilamsız ödeme emri 10.12.2026 tarihinde tebliğ edildi'), 'https://ornek.invalid');
    expect([...url.searchParams]).toEqual([['tarih', '2026-12-10'], ['tur', 'odeme-emri']]);
    expect(calculatorUrl({ date: 'Ahmet', preset: 'Ahmet' })).toBe('/tools/sure-hesaplayici');
  });
});

describe('takvime ve görevlere ekleme', () => {
  const input = () => ({ caseId: 'd1', label: 'Hukukta istinaf', law: 'HMK m. 345', deadlineType: 'due_date' as const, result: run('2026-12-10', 2, 'hafta') });
  function server() {
    const items: { caseId: string; title: string; dueAt: string }[] = [];
    const posts: string[] = [];
    const request = async (url: string, init?: RequestInit) => {
      if (init?.method !== 'POST') return Response.json({ items });
      posts.push(url);
      items.push(JSON.parse(String(init.body)));
      return Response.json({ task: {} });
    };
    return { items, posts, request };
  }
  it('mevcut görev adresine tek istek gider, saat dilimi günü kaydırmaz', async () => {
    for (const zone of ['America/New_York', 'UTC', 'Pacific/Kiritimati']) {
      process.env.TZ = zone;
      const { items, posts, request } = server();
      expect(await saveDeadline(request, input())).toBe('saved');
      expect(posts).toEqual(['/api/dashboard/cases/tasks']);
      expect(items[0]).toMatchObject({ caseId: 'd1', title: 'Hukukta istinaf · son gün', dueAt: '2026-12-24T14:00:00.000Z', deadlineType: 'due_date', priority: 'high' });
      expect(await saveDeadline(request, input())).toBe('exists');
      expect(items).toHaveLength(1);
    }
  });
  it('yarım günde saat 13.00', () => {
    expect(deadlineTask({ ...input(), result: run('2026-10-21', 7, 'gün') }).dueAt).toBe('2026-10-28T10:00:00.000Z');
  });
  it('mevcut kayıtlar okunamazsa yazmaz', async () => {
    let posts = 0;
    await expect(saveDeadline(async (_, init) => (init?.method === 'POST' && posts++, new Response('', { status: 500 })), input())).rejects.toThrow('Kayıt yapılmadı');
    expect(posts).toBe(0);
  });
  it('sayfa rotası ve menü kayıtlıdır', async () => {
    const { knownPage } = await import('@/lib/page-routes');
    const { NAV_GROUPS } = await import('@/components/layout/workspace-nav');
    expect(knownPage('/tools/sure-hesaplayici')).toBe(true);
    expect(NAV_GROUPS.some((group) => group.items.some((item) => item.href === '/tools/sure-hesaplayici'))).toBe(true);
  });
});
