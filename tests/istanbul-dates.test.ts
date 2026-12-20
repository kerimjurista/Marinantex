import {it,expect} from 'vitest';
import {todayKey,formatDateTR,calendarLabel,calendarDates,istanbulDate} from '../lib/date';
it('uses Istanbul calendar days before and after midnight',()=>{
 expect(todayKey('2026-12-19T20:59:59Z')).toBe('2026-12-19');
 expect(todayKey('2026-12-19T21:00:00Z')).toBe('2026-12-20');
 expect(calendarLabel('2026-12-20')).toContain('Pazar');
 for(let day=20;day<=24;day++)expect(formatDateTR('2026-12-'+day)).toBe(day+'.12.2026');
 expect(istanbulDate('2026-12-21T01:00').toISOString()).toBe('2026-12-20T22:00:00.000Z');
});
it('exports an exclusive holiday end day and timed events in UTC',()=>{
 expect(calendarDates('2027-01-01T00:00:00+03:00',true)).toBe('20270101/20270102');
 expect(calendarDates('2026-12-31',true)).toBe('20261231/20270101');
 expect(calendarDates('2026-12-20T10:30',false)).toBe('20261220T073000Z/20261220T083000Z');
});
