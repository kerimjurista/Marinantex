export const CALENDAR_VIEWS = { day: 'gun', week: 'hafta', month: 'ay', list: 'liste' } as const;
export type CalendarView = keyof typeof CALENDAR_VIEWS;

/** Takvim adresindeki görünümü ve günü okur; tanınmayan değer yok sayılır. */
export function readCalendarView(search: string): { view?: CalendarView; day?: string } {
  const params = new URLSearchParams(search);
  const view = (Object.keys(CALENDAR_VIEWS) as CalendarView[]).find((key) => CALENDAR_VIEWS[key] === params.get('gorunum'));
  const day = params.get('gun') ?? '';
  const date = new Date(`${day}T12:00:00Z`);
  // Olmayan gün (30 Şubat, 13. ay) yok sayılır; geçersiz tarih toISOString'i patlatır.
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(date.getTime()) && date.toISOString().startsWith(day);
  return { view, day: valid ? day : undefined };
}

/** Görevle birlikte açılırken ayrıca takvim etkinliği de yazılan türler; son gün ve hatırlatma görevin kendisidir. */
export const taskNeedsEvent = (kind: string) => ['hearing', 'service', 'delivery'].includes(kind);
