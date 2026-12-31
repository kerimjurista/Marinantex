import { expect, it, vi, beforeEach } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { storageSummary, reserveAssistant, profileStorage, checkReservation, MAX_USER } from '@/lib/dashboard/document-storage';
import { STOP, WARN, claim, claims } from '@/lib/dashboard/shared-storage.server';
import { key, reference, writePdf } from '@/lib/hukuk-ai/documents.server';
import { DAILY_QUESTIONS, DAILY_EDITS, questionLimit } from '@/lib/hukuk-ai/limits';
import { LIMITS } from '@/lib/arac-sihirbazi/engine/limits';
import { saveBlocker } from '@/lib/arac-sihirbazi/hooks/documents';
import { nobleraiBlocker } from '@/lib/arac-sihirbazi/noblerai-handoff';
import { documentBlock } from '@/lib/hukuk-ai/files';

const files = vi.hoisted(() => new Map<string,number>());
vi.mock('@/lib/dashboard/appwrite-documents',()=>({localDocuments:()=>({inventory:async()=>files})}));
const owner='member', office='firm', MiB=1024*1024;
const doc = {owner,bureau:office,thread:'thread',id:'item',created_at:new Date().toISOString()};
const marker = new Map<string,string>();
const rows:Record<string,object[]> = {};
const db = {
  from:(name:string)=>({
    select(){return this;},eq(){return this;},like(){return this;},order(){return this;},not(){return this;},
    range:()=>({data:rows[name]??[]}),
  }),
  storage:{from:()=>({
    upload:(path:string)=>{marker.set(path,new Date().toISOString());return {};},
    remove:([path]:string[])=>{marker.delete(path);return {};},
    list:(folder:string)=>({data:[...marker].filter(([p])=>p.startsWith(folder+'/'))
      .map(([path,created_at])=>({name:path.split('/')[1],created_at}))}),
  })},
} as unknown as SupabaseClient;

beforeEach(()=>{
  files.clear(); marker.clear();
  for (const table in rows) rows[table]=[];
});

it('yerel sihirbaz 100 MiB alır, yalnız PDF kaydı ve Noblerai aktarımı 5 MiB ile sınırlıdır',()=>{
  expect(LIMITS.maxFileBytes).toBe(100*MiB);
  expect(MAX_USER).toBe(100*MiB);
  expect(DAILY_QUESTIONS).toBe(10);
  expect(DAILY_EDITS).toBe(15);
  expect(questionLimit(200)).toBe(10);
  expect(questionLimit(7)).toBe(7);
  for (const size of [5*MiB,5*MiB+1,100*MiB]) {
    const file={extension:'pdf',size,pageCount:1};
    expect(saveBlocker(file)).toBe(size>5*MiB?'size':null);
    expect(nobleraiBlocker(file)).toBe(size>5*MiB?'size':null);
    expect(!!documentBlock('test.PDF',size)).toBe(size>5*MiB);
  }
  expect(saveBlocker({extension:'docx',size:8*MiB})).toBeNull();
});

it('eski büyük PDF kaydını okur, sınırı aşan yeni parçayı reddeder',async()=>{
  expect(reference('noblerai:aw1:100:9000000:ready')?.size).toBe(9000000);
  await expect(writePdf(doc,'noblerai:aw1:100:9000000:pending',0,new Blob(['%PDF-']))).rejects.toThrow();
});

it('eski belgeleri ve başkasının verisini değiştirmeden kişisel alanı birleştirir',async()=>{
  rows.case_documents=[{uploaded_by:owner,metadata:{office},file_size:94*MiB,storage_path:'appwrite-v1/test'}];
  rows.hai_documents=[{...doc,content:'noblerai:aw1:123:5242880:ready'}];
  rows.hai_personal_documents=[{...doc,owner:'other',content:'noblerai:aw1:250:400:ready'}];
  marker.set(owner+'/'+'a'.repeat(64)+'-300.json',doc.created_at);
  const before=JSON.stringify(rows);
  const {documents}=await profileStorage(db,owner,office);
  expect(documents).toMatchObject({used:99*MiB+423,remaining:MiB-423,attachments:5*MiB+123});
  expect((await reserveAssistant(db,owner,MiB)).error).toContain('Kişisel');
  expect(marker.size).toBe(1);
  expect(JSON.stringify(rows)).toBe(before);
});

it('bekleyen PDF’de yazılmış parçayı iki kez saymaz, süre bitince yalnız kalanı tutar',async()=>{
  files.set(key('pdf',doc).replaceAll('-','')+'-0',4*MiB);
  files.set('other',STOP-5*MiB-1);
  rows.hai_documents=[{...doc,content:'noblerai:aw1:100:5242880:pending'}];
  expect((await profileStorage(db,owner,office)).documents).toMatchObject({used:4*MiB+100,reserved:MiB,warning:true,stopped:false});
  expect((await reserveAssistant(db,owner,1)).error).toContain('%90');
  rows.hai_documents=[{...doc,created_at:'2000-01-01',content:'noblerai:aw1:100:5242880:pending'}];
  expect((await profileStorage(db,owner,office)).documents?.reserved).toBe(0);
});

it('eşzamanlı talepler ayrılan alanı görür, başka kullanıcıya kişisel borç yazmaz',async()=>{
  const first=await claim(db,owner,96*MiB);
  expect((await reserveAssistant(db,owner,5*MiB)).error).toContain('Kişisel');
  const second=await reserveAssistant(db,'other',5*MiB);
  expect(second.error).toBeNull();
  expect(await claims(db,owner)).toEqual({personal:96*MiB,total:101*MiB});
  await first.release(); await second.release();
  expect(marker.size).toBe(0);
});

it('yüzde 70 uyarısı ve yüzde 90 durdurması büro ile Noblerai için ortaktır',async()=>{
  const data={used:0,reserved:0,saved:{count:0,used:0}};
  for(const total of [WARN-1,WARN,STOP-1,STOP]){
    files.set('other',total);
    expect(storageSummary([],owner,office,true,{...data,total})).toMatchObject({
      warning:total>=WARN,stopped:total>=STOP,canUpload:total<STOP,
    });
    expect(!!await checkReservation(db,owner,office,true)).toBe(total>=STOP);
  }
});

it('bekleyen büro yüklemesinde yazılmamış parçalar Noblerai kotasına dahildir',async()=>{
  rows.case_documents=[{id:'abc',uploaded_by:'other',metadata:{pending:true,office},
    storage_path:'appwrite-v1/test',file_size:5*MiB,created_at:doc.created_at}];
  files.set('abc-0',4*MiB);
  files.set('other',STOP-5*MiB-1);
  expect((await profileStorage(db,owner,office)).documents?.stopped).toBe(false);
  expect((await reserveAssistant(db,owner,1)).error).toContain('%90');
});

it('belirsiz boyutta yüklemeyi reddeder ve yalnız kendi geçici kaydını kaldırır',async()=>{
  const existing=await claim(db,'other',30);
  files.set('unknown',NaN);
  await expect(reserveAssistant(db,owner,25)).rejects.toThrow();
  expect(await claims(db,owner,existing.name)).toEqual({personal:0,total:30});
});
