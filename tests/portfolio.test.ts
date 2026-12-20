import { expect, it } from 'vitest';
import { sample, guestSource } from '@/components/guest/data';
import { calculateSmm } from '@/lib/finance/smm';
import { calculateExecutionCosts } from '@/lib/finance/execution';
import { calculateVariableInterest } from '@/lib/finance/interest';
const smm = {
  mode: 'gross_to_net',
  netAmount: '1000',
  taxpayerStatus: 'taxpayer',
  stopajRatePercent: '20',
  kdvRatePercent: '20',
  tevkifatEnabled: true,
  tevkifatDenominator: '10',
  tevkifatNumerator: '5',
} as const;
const interest = {
  principal: '3650',
  startDate: '2024-02-29',
  endDate: '2024-03-01',
  rateRows: [
    { effective_date: '2024-02-29', rate_annual: '10' },
    { effective_date: '2024-03-01', rate_annual: '20' },
  ],
};
const execution = {
  collectedAmount: '123.45',
  tahsilHarciRatePercent: '10',
  prisonFeeEnabled: false,
  prisonFeeRatePercent: '2',
};
it('deducts withholding from both gross and VAT', () => {
  expect(calculateSmm(smm).totalReceivable).toBe('900.00');
  expect(calculateSmm({ ...smm, mode: 'net_to_gross', netAmount: '800' }).grossAmount).toBe('1000.00');
  expect(() => calculateSmm({ ...smm, tevkifatDenominator: '0' })).toThrow();
});
it('keeps local dates over leap day and a rate change', () => {
  const r = calculateVariableInterest(interest);
  expect(r.totalInterest).toBe('3.00');
  expect(r.slices[0].period.startDate).toBe(interest.startDate);
  expect(() => calculateVariableInterest({ ...interest, startDate: '2024-03-02' })).toThrow();
});
it('rounds half up and handles the optional fee', () => {
  expect(calculateExecutionCosts(execution).totalCost).toBe('12.35');
  expect(calculateExecutionCosts({ ...execution, prisonFeeEnabled: true }).totalCost).toBe('14.81');
  expect(calculateExecutionCosts({ ...execution, collectedAmount: '0' }).totalCost).toBe('0.00');
});
it.each(['', '-3', 'NaN', 'abc'])('rejects invalid amounts %s', (v) => {
  expect(() => calculateSmm({ ...smm, netAmount: v })).toThrow();
  expect(() => calculateExecutionCosts({ ...execution, collectedAmount: v })).toThrow();
  expect(() => calculateVariableInterest({ ...interest, principal: v })).toThrow();
});
it('links fictional records and blocks external actions', async () => {
  const s = guestSource(sample(), () => {});
  const post = (route: string, body: unknown) =>
    s.request('/api/dashboard/' + route, { method: 'POST', body: JSON.stringify(body) });
  await post('clients', { fullName: 'Şişli İstanbul' });
  await post('cases/create', { title: 'İcra Müdürlüğü', clientIds: [s.data.clients[0].id] });
  const caseId = s.data.cases[0].id;
  await post('cases/tasks', { title: 'Duruşma Günlüğü',dueAt:new Date().toISOString(), caseId });
  expect((await s.list({ query: 'istanbul' })).items[0].title).toBe('İcra Müdürlüğü');
  expect((await (await s.request('/api/dashboard/calendar?caseId=' + caseId)).json()).items[0].title).toBe(
    'Duruşma Günlüğü',
  );
  expect((await post('clients/x/messages', {})).status).toBe(403);
  expect(sample().cases.some((f) => f.id === caseId)).toBe(false);
});

it('keeps an undated task after its deadline is removed',async()=>{
 const guest=guestSource(sample(),()=>{});
 const entry=guest.data.events.find(e=>e.source==='task_deadline')!;
 const r=await guest.request('/api/dashboard/calendar',{method:'DELETE',body:JSON.stringify({itemId:entry.id})});
 expect(r.ok).toBe(true);
 expect(guest.events().find(e=>e.id===entry.id)?.dueAt).toBeNull();
 expect((await (await guest.request('/api/dashboard/calendar')).json()).items.map((e:{id:string})=>e.id)).not.toContain(entry.id);
});
