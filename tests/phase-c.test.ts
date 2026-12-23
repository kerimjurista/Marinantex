import { it, expect, vi, afterEach } from 'vitest';
import { newsCopy } from '../lib/news/display';
import { GET } from '../app/api/dashboard/calendar/holidays/route';

afterEach(() => vi.unstubAllGlobals());
it('removes source and repeated sentences without dropping Turkish content',()=>{
  expect(newsCopy('EPDK - EPDK','Yeni karar açıklandı. Yeni karar açıklandı. Kaynak kurum: EPDK. Kaynak kurum: EPDK.','EPDK'))
    .toEqual({title:'EPDK',summary:'Yeni karar açıklandı.'});
  expect(newsCopy('Bülten - SPK','Bülten. Kaynak kurum: SPK. Duyuru yayımlandı.','SPK').summary)
    .toBe('Duyuru yayımlandı.');
});
it('keeps the inclusive judicial recess when the holiday service is offline',async()=>{
  vi.stubGlobal('fetch',vi.fn().mockRejectedValue(new Error('offline')));
  const result=await GET(new Request('https://example.org/?from=2026-07-19&to=2026-09-01'));
  // 30 Ağustos 2026 yerel tatil verisinden gelir; dış servis kapalıyken de görünür.
  const all=(await result.json()).items;
  expect(all.filter((i:{name:string})=>i.name!=='Adli tatil')).toEqual([expect.objectContaining({date:'2026-08-30',name:'Zafer Bayramı'})]);
  const items=all.filter((i:{name:string})=>i.name==='Adli tatil');
  expect(items).toHaveLength(43);
  expect(items[0].date).toBe('2026-07-20');
  expect(items[42].date).toBe('2026-08-31');
});

it('takvim 2026–2027 tatillerini yerel veriden, diğer yılları dış kaynaktan alır',async()=>{
  const remote=vi.fn(async(url:string)=>Response.json([{date:url.includes('2028')?'2028-02-27':'2027-03-10',localName:'Dış kaynak',types:['Public'],global:true}]));
  vi.stubGlobal('fetch',remote);
  const get=async(from:string,to:string)=>(await (await GET(new Request(`https://example.org/?from=${from}&to=${to}`))).json()).items.map((i:{date:string;name:string})=>i.date+' '+i.name);
  expect(await get('2027-03-01','2027-03-31')).toEqual(['2027-03-08 Ramazan Bayramı arifesi · yarım gün','2027-03-09 Ramazan Bayramı','2027-03-10 Ramazan Bayramı','2027-03-11 Ramazan Bayramı']);
  expect(await get('2026-10-28','2026-10-29')).toEqual(['2026-10-28 Cumhuriyet Bayramı arifesi · yarım gün','2026-10-29 Cumhuriyet Bayramı']);
  expect(await get('2027-05-19','2027-05-19')).toHaveLength(2);
  expect(remote).not.toHaveBeenCalled();
  expect(await get('2028-02-01','2028-02-28')).toEqual(['2028-02-27 Dış kaynak']);
});

import { displayPortalText } from '../lib/portal/display-text';
it('only hides the internal prefix, preserving user-entered content',()=>{
  expect(displayPortalText('[PORTAL_DEMO_V2] Örnek')).toBe('Örnek');
  expect(displayPortalText('Alıntı [PORTAL_DEMO_V2]')).toBe('Alıntı [PORTAL_DEMO_V2]');
});
