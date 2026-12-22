import { it, expect, vi } from 'vitest';
import { sample, guestSource } from '@/components/guest/data';
it('links a fictional client, file, note and task and checks active and cleared filters', async () => {
  const save = vi.fn(),
    db = sample(),
    g = guestSource(db, save);
  const send = async (path: string, body: object, method = 'POST') => {
    const r = await g.request('/api/dashboard/' + path, { method, body: JSON.stringify(body) });
    expect(r.ok).toBe(true);
  };
  await send('clients', { fullName: 'Çığ Örnek', fileNo: 'T-01' });
  const person = db.clients[0];
  await send('cases/create', { title: 'İşçilik Örneği', clientIds: [person.id] });
  const caseId = db.cases[0].id;
  await send('cases/notes', { caseId, message: 'Türkçe not' });
  await send('cases/tasks', { caseId, title: 'Görüşme' });
  expect(db.notes[0].caseId).toBe(caseId);
  expect(db.events.some((e) => e.caseId === caseId)).toBe(true);
  const active = async () => (await g.list({ query: 'işçilik örneği', quickView: 'active' })).items;
  expect((await active())[0].clientName).toEqual('Çığ Örnek');
  await send('cases/status', { caseIds: [caseId], status: 'in_progress' }, 'PATCH');
  expect(await active()).toHaveLength(1);
  await send('cases/status', { caseIds: [caseId], status: 'closed' }, 'PATCH');
  expect(await active()).toHaveLength(0);
  expect((await g.list()).items.some((c) => c.id === caseId)).toBe(true);
  expect('çğıiöşü'.toLocaleUpperCase('tr-TR')).toBe('ÇĞIİÖŞÜ');
});
import {todayKey, formatDateTR} from '../lib/date';
it('keeps the same day on a new file, note, task and calendar at Istanbul midnight',async()=>{
 vi.useFakeTimers().setSystemTime(new Date('2026-12-19T21:01:00Z'));
 try {
  const data=sample(), g=guestSource(data,vi.fn());
  const post=(path:string,body:object)=>g.request('/api/dashboard/'+path,{method:'POST',body:JSON.stringify(body)});
  await post('cases/create',{title:'Tarih denemesi', clientIds:[]});
  const file=data.cases[0];
  await post('cases/notes',{caseId:file.id,message:'Tarih kontrolü'});
  expect(todayKey(file.updatedAt)).toBe('2026-12-20');
  expect(formatDateTR(data.notes[0].createdAt)).toBe('20.12.2026');
  for(const day of [20,21,22,23,24]){
    const key='2026-12-'+day, title='Örnek görev '+day;
    await post('cases/tasks',{caseId:file.id,title,dueAt:key+'T00:15:00+03:00'});
    const tasks=await (await g.request('/api/dashboard/tasks')).json();
    const calendar=await (await g.request('/api/dashboard/calendar?from='+key+'&to='+key)).json();
    expect(todayKey(tasks.items.find((x:{title:string})=>x.title===title).dueAt)).toBe(key);
    expect(todayKey(calendar.items.find((x:{title:string})=>x.title===title).when)).toBe(key);
  }
 }finally{vi.useRealTimers();}
});
it('gives new files distinct codes and retains the calendar workflow when editing', async()=>{
 const data=sample(), g=guestSource(data,vi.fn());
 for(const title of ['Örnek A','Örnek B'])await g.request('/api/dashboard/cases/create',{method:'POST',body:JSON.stringify({title})});
 const [a,b]=g.files();
 expect(a.caseCode).toMatch(/^D-\d+$/);
 expect(a.caseCode).not.toEqual(b.caseCode);
 expect(new Set(g.files().map(f=>f.caseCode)).size).toBe(g.files().length);
 const item=data.events.find(e=>e.source==='timeline_event')!;
 await g.request('/api/dashboard/calendar',{method:'PATCH',body:JSON.stringify({caseId:item.caseId,itemId:item.id,workflowStatus:'prepared',scheduledAt:item.when})});
 expect(g.events().find(e=>e.id===item.id)?.workflowStatus).toEqual('prepared');
});

it('keeps case codes stable, preserves wizard fields, and resolves timestamp ties',async()=>{
 const data=sample(),g=guestSource(data,()=>{});
 expect((await g.list({})).items.map(f=>f.caseCode)).toEqual(['D-101','D-102','D-103','D-104']);
 const details={fullName:'Örnek',partyType:'defendant',fileNo:'ABC',phone:'123',email:'test@example.invalid'};
 await g.request('/api/dashboard/cases/create',{method:'POST',body:JSON.stringify({title:'Deneme',lawyerId:'staff',tags:['kira'],clientDetails:details})});
 expect(data.cases[0]).toMatchObject({id:'D-105',caseCode:'D-105',details,lawyer:'Deniz Örnek',tags:['kira'],fileNo:'ABC'});
});

import {relativeDayTR} from '../lib/date';
it('counts relative days on the Istanbul calendar',()=>{
 const now='2026-12-22T21:30:00Z'; // İstanbul'da 23 Aralık 00:30
 expect(relativeDayTR('2026-12-22T21:05:00Z',now)).toBe('Bugün');
 expect(relativeDayTR('2026-12-22T20:59:00Z',now)).toBe('Dün');
 expect(relativeDayTR('2026-12-20T09:00:00Z',now)).toBe('3 gün önce');
 expect(relativeDayTR('2026-10-01T09:00:00Z',now)).toBe('01.10.2026');
 expect(relativeDayTR('bozuk',now)).toBe('—');
});
it('fills every identity field of the sample files with clearly fictional values',()=>{
 for(const f of sample().cases){
  const d=f.details!;
  for(const v of [f.fileNo,f.lawyer,f.tags?.join(),d.partyType,d.fullName,d.contactName])expect(v).toBeTruthy();
  expect(d.email).toMatch(/@example\.com$/);expect(d.phone).toMatch(/^0555 000 00 0\d$/);
 }
});
