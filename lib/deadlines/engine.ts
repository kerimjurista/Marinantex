import { hasHolidays, holidayOn, holidayYears } from './holidays';

// Süre hesabı saf fonksiyondur: günler YYYY-AA-GG metnidir, cihazın saat dilimi ve saati sonucu etkilemez.
// İlke: yanlış tarih göstermek, tarih göstermemekten kötüdür. Tartışmalı durumda erken tarih seçilir, diğeri not olur.
export type Unit = 'gün' | 'hafta' | 'ay';
/** Adli tatil kuralı süreyi doğuran kanuna göre değişir. */
export type Regime = 'hmk' | 'cmk' | 'iyuk' | 'iik' | 'kabahat' | 'diger';
/** HMK m. 103: iş adli tatilde görülüyorsa süre uzamaz. */
export type SeenInRecess = 'evet' | 'hayır' | 'bilmiyorum';
export type DeadlineInput = { date: string; amount: number; unit: Unit; regime: Regime; electronic?: boolean; seenInRecess?: SeenInRecess };
export type Step = { title: string; date?: string; text: string; law?: LawRef };
export type Alternative = { date: string; text: string };
export type DeadlineResult =
  | { ok: true; due: string; served: string; steps: Step[]; notes: string[]; warnings: string[]; alternatives: Alternative[]; asksRecess: boolean }
  | { ok: false; reason: string; steps: Step[] };

const law = (name: string, no: number, article: string, tertip = 5) => ({
  label: name + ' m. ' + article,
  url: `https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=${no}&MevzuatTur=1&MevzuatTertip=${tertip}`,
});
export type LawRef = ReturnType<typeof law>;
const numbers: Record<string, [string, number, number]> = {
  HMK: ['HMK', 6100, 5],
  CMK: ['CMK', 5271, 5],
  İYUK: ['İYUK', 2577, 5],
  İİK: ['İİK', 2004, 3],
  Kabahatler: ['Kabahatler K.', 5326, 5],
  Tebligat: ['Tebligat K.', 7201, 3],
};
/** "HMK m. 345" → resmî metnin adresi. */
export function lawRef(text: string): LawRef {
  const [name, no, tertip] = numbers[text.split(' ')[0]];
  return law(name, no, text.split(' m. ')[1], tertip);
}

const format = (at: number) => new Date(at).toISOString().slice(0, 10);
const time = (day: string) => Date.parse(day + 'T00:00:00Z');
export const isDay = (day: string) => /^\d{4}-\d\d-\d\d$/.test(day) && Number.isFinite(time(day)) && format(time(day)) === day;
export const addDays = (day: string, count: number) => format(time(day) + count * 86400000);
export const daysBetween = (from: string, to: string) => Math.round((time(to) - time(from)) / 86400000);
const weekdays = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
export const weekday = (day: string) => weekdays[new Date(time(day)).getUTCDay()];
export const shortDate = (day: string) => day.split('-').reverse().join('.');
export const longDate = (day: string) => shortDate(day) + ' ' + weekday(day);

function add(day: string, amount: number, unit: Unit) {
  if (unit !== 'ay') return addDays(day, unit === 'hafta' ? amount * 7 : amount);
  const [year, month, date] = day.split('-').map(Number);
  const last = new Date(Date.UTC(year, month + amount, 0)).getUTCDate();
  return format(Date.UTC(year, month - 1 + amount, Math.min(date, last)));
}
const offReason = (day: string) => {
  const holiday = holidayOn(day);
  if (holiday && !holiday.half) return holiday.name;
  return [0, 6].includes(new Date(time(day)).getUTCDay()) ? 'hafta sonu' : undefined;
};
/** Son gün tatilse ilk iş günü. Yarım günler iş günüdür. */
function workday(day: string) {
  const skipped: string[] = [];
  let at = day;
  for (let reason; hasHolidays(at) && (reason = offReason(at)); at = addDays(at, 1)) if (!skipped.includes(reason)) skipped.push(reason);
  return { day: at, skipped, known: hasHolidays(at) };
}
const recess = (day: string) => day.slice(5) >= '07-20' && day.slice(5) <= '08-31';

const calendarRules: Record<Regime, { day: string; week: string; off: string }> = {
  hmk: { day: 'HMK m. 92/1', week: 'HMK m. 92/2', off: 'HMK m. 93' },
  cmk: { day: 'CMK m. 39/1', week: 'CMK m. 39', off: 'CMK m. 39/4' },
  iyuk: { day: 'İYUK m. 8/1', week: 'HMK m. 92/2', off: 'İYUK m. 8/2' },
  iik: { day: 'İİK m. 19', week: 'İİK m. 19', off: 'İİK m. 19' },
  kabahat: { day: 'HMK m. 92/1', week: 'HMK m. 92/2', off: 'HMK m. 93' },
  diger: { day: 'HMK m. 92/1', week: 'HMK m. 92/2', off: 'HMK m. 93' },
};
const extension: Partial<Record<Regime, { until: string; law: string; text: string }>> = {
  hmk: { until: '09-07', law: 'HMK m. 104', text: 'Süre adli tatilde bittiği için tatilin bitiminden itibaren bir hafta uzar.' },
  iyuk: { until: '09-07', law: 'İYUK m. 8/3', text: 'Süre çalışmaya ara verme zamanında bittiği için yedi gün uzar.' },
  cmk: { until: '09-03', law: 'CMK m. 331/4', text: 'Süre adli tatile rastladığı için tatilin bitiminden itibaren üç gün uzar.' },
};
export const hgkNote = 'HGK 2017/20-2873 E. 8 Eylül’ü kabul etmiştir, ihtiyaten erken tarih gösterildi.';

export function calculateDeadline(input: DeadlineInput): DeadlineResult {
  const steps: Step[] = [];
  const fail = (reason: string): DeadlineResult => ({ ok: false, reason, steps });
  if (!isDay(input.date)) return fail('Başlangıç tarihini girin.');
  if (!Number.isInteger(input.amount) || input.amount < 1 || input.amount > 999) return fail('Süreyi 1 ile 999 arasında bir tam sayı olarak girin.');

  const rules = calendarRules[input.regime];
  const notes: string[] = [],
    warnings: string[] = [],
    alternatives: Alternative[] = [];
  let served = input.date;
  if (input.electronic) {
    steps.push({ title: 'E-tebligatın ulaştığı gün', date: served, text: 'Mesajın elektronik tebligat adresine ulaştığı gün.' });
    served = addDays(served, 5);
    steps.push({ title: 'Tebliğ tarihi', date: served, text: 'E-tebligat, ulaştığı günü izleyen beşinci günün sonunda yapılmış sayılır.', law: lawRef('Tebligat m. 7/a') });
  } else steps.push({ title: 'Başlangıç', date: served, text: 'Tebliğ veya sürenin başladığı gün.' });

  const raw = add(served, input.amount, input.unit);
  const clamped = input.unit === 'ay' && raw.slice(8) !== served.slice(8);
  steps.push({
    title: `${input.amount} ${input.unit} eklendi`,
    date: raw,
    text:
      input.unit === 'gün'
        ? 'Tebliğ günü sayılmadı. Aradaki tatil günleri süreye dâhildir.'
        : clamped
          ? 'Bu ayda karşılık gelen gün yok; ayın son günü alındı.'
          : `Süre, ${input.unit === 'hafta' ? 'son haftada aynı adı taşıyan' : 'son ayda karşılık gelen'} günde biter. Aradaki tatil günleri süreye dâhildir.`,
    law: lawRef(input.unit === 'gün' ? rules.day : rules.week),
  });

  const outside = (day: string) =>
    fail(`Son gün ${day.slice(0, 4)} yılına rastlıyor. Tatil verisi yalnız ${holidayYears.join('–')} yıllarını kapsadığı için kesin tarih gösterilmiyor. Son günü resmî tatil listesinden doğrulayarak kendiniz belirleyin.`);
  if (!hasHolidays(raw)) return outside(raw);

  const plain = workday(raw);
  if (!plain.known) return outside(plain.day);
  const rule = extension[input.regime];
  const inRecess = recess(raw);
  const asksRecess = inRecess && input.regime === 'hmk';
  const seen = input.seenInRecess ?? 'bilmiyorum';
  const later = rule ? workday(raw.slice(0, 5) + rule.until) : plain;

  let due = plain.day;
  const settle = (from: { day: string; skipped: string[] }) => {
    if (from.skipped.length) steps.push({ title: 'İlk iş günü', date: from.day, text: `Son gün tatile rastladı (${from.skipped.join(', ')}); süre ilk iş gününde biter.`, law: lawRef(rules.off) });
  };
  if (inRecess && rule && !(asksRecess && seen !== 'hayır')) {
    due = later.day;
    steps.push({ title: 'Adli tatil uzaması', date: raw.slice(0, 5) + rule.until, text: rule.text, law: lawRef(rule.law) });
    settle(later);
    if (input.regime === 'hmk') notes.push(hgkNote);
    if (input.regime === 'iyuk') {
      notes.push('İYUK m. 8/3’teki “izleyen tarihten itibaren yedi gün” ifadesi 8 Eylül olarak da hesaplanabilir; ihtiyaten erken tarih gösterildi.');
      alternatives.push({ date: plain.day, text: 'Tek idare veya tek vergi mahkemesi bulunan bazı yerlerde mahkeme çalışmaya ara vermez (İYUK m. 61/1). Orada uzama uygulanmayabilir; bu tarihi esas alın.' });
    }
    if (input.regime === 'cmk') notes.push(`Uzama uygulanmasaydı son gün ${longDate(plain.day)} olurdu. Tutuklu işlerde ve soruşturma evresinde uzamaya güvenmeden önce kontrol edin.`);
  } else {
    settle(plain);
    if (asksRecess && seen === 'evet') steps.push({ title: 'Adli tatil', text: 'İş adli tatilde görüldüğü için süre uzamaz.', law: lawRef('HMK m. 103') });
    if (asksRecess && seen === 'bilmiyorum') {
      steps.push({ title: 'Adli tatil', text: 'İşin adli tatilde görülüp görülmediği bilinmediği için erken tarih alındı.', law: lawRef('HMK m. 103') });
      alternatives.push({ date: later.day, text: 'İş adli tatilde görülmüyorsa süre bu tarihe uzar (HMK m. 104). ' + hgkNote });
    }
    if (inRecess && input.regime === 'iik') steps.push({ title: 'Adli tatil', text: 'İcra ve iflas takiplerindeki süreler adli tatilde uzamaz.' });
    if (inRecess && input.regime === 'kabahat') notes.push('Kabahatler Kanunu’nda adli tatil uzaması düzenlenmemiştir; süre uzatılmadı.');
    if (inRecess && input.regime === 'diger') notes.push('Son gün adli tatile rastlıyor. Süreyi doğuran kanun bilinmediği için uzatma yapılmadı.');
    // Son gün tatil nedeniyle adli tatilin içine kayarsa uzama tartışmalıdır.
    if (!inRecess && rule && recess(plain.day)) alternatives.push({ date: later.day, text: `Son gün, hafta sonu veya tatil nedeniyle adli tatilin içine kaydı. ${rule.law} uzaması kabul edilirse süre bu tarihte biter; ihtiyaten erken tarih gösterildi.` });
  }
  if (!hasHolidays(due)) return outside(due);

  const half = holidayOn(due);
  if (half?.half) warnings.push(`${half.name}: öğleden sonra tatil. İşlemi saat 13.00’ten önce yapın.`);
  return { ok: true, due, served, steps, notes, warnings, alternatives, asksRecess };
}

/** Bugüne göre durum; gün farkı takvim günüdür. */
export function remaining(due: string, today: string) {
  const days = daysBetween(today, due);
  return { days, past: days < 0, text: days < 0 ? `Süre ${-days} gün önce doldu.` : days === 0 ? 'Bugün son gün.' : `${days} gün kaldı.` };
}
