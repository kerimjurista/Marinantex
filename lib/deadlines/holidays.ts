// Süre hesabının ve 2026–2027 takviminin tek tatil kaynağı. Sabit günler: 2429 sayılı Kanun m. 1 ve 2.
// Bayramlar: Diyanet İşleri Başkanlığı 2026 ve 2027 dini günler listesi. Son kontrol: 23.12.2026.
export const holidayYears = [2026, 2027] as const;
export type Holiday = { name: string; half?: boolean };

const fixed: Record<string, Holiday> = {
  '01-01': { name: 'Yılbaşı' },
  '04-23': { name: 'Ulusal Egemenlik ve Çocuk Bayramı' },
  '05-01': { name: 'Emek ve Dayanışma Günü' },
  '05-19': { name: 'Atatürk’ü Anma, Gençlik ve Spor Bayramı' },
  '07-15': { name: 'Demokrasi ve Millî Birlik Günü' },
  '08-30': { name: 'Zafer Bayramı' },
  '10-28': { name: 'Cumhuriyet Bayramı arifesi', half: true },
  '10-29': { name: 'Cumhuriyet Bayramı' },
};
const feasts: Record<string, Holiday> = {
  '2026-03-19': { name: 'Ramazan Bayramı arifesi', half: true },
  '2026-03-20': { name: 'Ramazan Bayramı' },
  '2026-03-21': { name: 'Ramazan Bayramı' },
  '2026-03-22': { name: 'Ramazan Bayramı' },
  '2026-05-26': { name: 'Kurban Bayramı arifesi', half: true },
  '2026-05-27': { name: 'Kurban Bayramı' },
  '2026-05-28': { name: 'Kurban Bayramı' },
  '2026-05-29': { name: 'Kurban Bayramı' },
  '2026-05-30': { name: 'Kurban Bayramı' },
  '2027-03-08': { name: 'Ramazan Bayramı arifesi', half: true },
  '2027-03-09': { name: 'Ramazan Bayramı' },
  '2027-03-10': { name: 'Ramazan Bayramı' },
  '2027-03-11': { name: 'Ramazan Bayramı' },
  '2027-05-15': { name: 'Kurban Bayramı arifesi', half: true },
  '2027-05-16': { name: 'Kurban Bayramı' },
  '2027-05-17': { name: 'Kurban Bayramı' },
  '2027-05-18': { name: 'Kurban Bayramı' },
  '2027-05-19': { name: 'Kurban Bayramı' },
};

export const hasHolidays = (day: string) => (holidayYears as readonly number[]).includes(Number(day.slice(0, 4)));
/** YYYY-AA-GG biçimindeki günün tatili. half: yalnız saat 13.00’ten sonrası tatildir. */
export const holidayOn = (day: string): Holiday | undefined => feasts[day] ?? fixed[day.slice(5)];
/** Yılın bütün tatilleri; 19 Mayıs 2027 gibi iki tatilin çakıştığı günde ikisi de döner. */
export const holidaysOf = (year: number): ({ date: string } & Holiday)[] =>
  [...Object.entries(fixed).map(([day, item]) => ({ date: year + '-' + day, ...item })), ...Object.entries(feasts).filter(([day]) => day.startsWith(year + '-')).map(([date, item]) => ({ date, ...item }))].sort((a, b) => a.date.localeCompare(b.date));

/** Misafir takvimi: sunucuya gitmeden, üye takvimindeki kayıtlarla aynı biçimde. */
export const holidaysBetween = (from: string, to: string) =>
  holidayYears.flatMap((year) => [
    ...holidaysOf(year).map(({ date, name, half }) => ({ id: `holiday-${date}-${name}`, date, name: name + (half ? ' · yarım gün' : '') })),
    // Adli tatil (HMK m.102): 20 Temmuz - 31 Ağustos. Yalnız bilgi amaçlı işaret.
    ...Array.from({ length: 43 }, (_, day) => {
      const date = new Date(Date.UTC(year, 6, 20 + day)).toISOString().slice(0, 10);
      return { id: 'adli-' + date, date, name: 'Adli tatil' };
    }),
  ]).filter(({ date }) => date >= from && date <= to).sort((a, b) => a.date.localeCompare(b.date));
