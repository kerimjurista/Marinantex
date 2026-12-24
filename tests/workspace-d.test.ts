import {expect,it,vi,afterEach} from 'vitest';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {sample} from '@/components/guest/data';
import {Personal} from '@/components/guest/personal';
vi.mock('@/components/guest/context',()=>({useGuest:()=>({files:()=>[],signedIn:false}),WorkspaceLink:'a'}));
vi.mock('@/components/settings/noblerai-preferences',()=>({}));
vi.mock('@/components/settings/account-tools',()=>({}));
vi.mock('@/components/settings/appearance-settings-panel',()=>({}));
afterEach(()=>vi.unstubAllGlobals());
it('distinguishes each fictional hearing without deleting events',()=>{
 const data=sample(),events=data.events.filter(e=>e.eventKind==='hearing');
 expect(events).toHaveLength(4);
 expect(new Set(events.map(e=>e.caseId)).size).toBe(4);
 expect(new Set(events.map(e=>e.title)).size).toBe(4);
 expect(events.filter(e=>e.title==='Ön inceleme duruşması')).toHaveLength(1);
});
function billing(rows:object[]){
 vi.stubGlobal('location',{search:''});
 vi.stubGlobal('sessionStorage',{getItem:()=>JSON.stringify(rows)});
 return renderToStaticMarkup(React.createElement(Personal,{route:'time-billing'}))
}
it('defaults to dated fee entry with a visible empty history',()=>{
 const html=billing([]);
 expect(html).toContain('selected="">Ücret');
 expect(html).toContain('name="date"');
 expect(html).toContain('name="minutes"');
 expect(html).toContain('Henüz işlem kaydedilmedi.');
});
it('shows persisted dates, avoids inventing legacy dates and excludes non-fee minutes',()=>{
 const html=billing([{kind:'Ücret',label:'Hazırlık',minutes:20,amount:90,date:'2026-12-21'},{kind:'Tahsilat',label:'Örnek',minutes:55,amount:50}]);
 expect(html).toContain('21.12.2026');
 expect(html).toContain('Tarih belirtilmedi');
 expect(html).toContain('20 dk');
 expect(html).not.toContain('55 dk');
 expect(html).not.toContain('75 dk');
 expect(html).toContain('Kalan ₺40,00');
});
it('records a flat fee without inventing a duration and links to the calculator',()=>{
 const html=billing([{kind:'Ücret',label:'Maktu ücret',minutes:0,amount:5000,date:'2026-12-21'}]);
 expect(html).toMatch(/Maktu ücret +· Ücret ·/);
 expect(html).toContain('href="/tools/sure-hesaplayici"');
});
