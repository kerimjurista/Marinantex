import {expect,it,vi} from 'vitest';
import {GET,POST} from '@/app/api/hukuk-ai/saved/route';
const storage=vi.hoisted(()=>new Map<string,Buffer>());
vi.mock('@/utils/supabase/server',()=>({createClient:()=>({auth:{getUser:()=>({data:{user:{id:'owner'}}})}})}));
vi.mock('@/utils/supabase/admin',()=>({createAdminClient:()=>({storage:{from:()=>({
 upload:(path:string,value:Buffer)=>{storage.set(path,value);return {error:null}},
 list:(prefix:string)=>({data:[...storage.keys()].filter(k=>k.startsWith(prefix+'/')).map(k=>({name:k.slice(prefix.length+1)}))}),
 download:(path:string)=>({data:{text:()=>storage.get(path)?.toString()}})
})}})}));
const req=(owner:string,item?:object)=>new Request('https://example.invalid/api/hukuk-ai/saved',{method:item?'POST':'GET',headers:{'x-document-owner':owner},body:item?JSON.stringify(item):undefined});
it('rejects stale account and guest requests before accessing storage',async()=>{
 expect((await GET(req('guest'))).status).toBe(403);
 expect((await POST(req('different',{}))).status).toBe(403);
 expect((await POST(req('owner',{text:''}))).status).toBe(400);
});
it('stores one private copy per version, independent of client path and other accounts',async()=>{
 const item={id:'../other',title:'Deneme',text:'İlk cevap'};
 storage.set('other/sample.json',Buffer.from('private'));
 for(let i=0;i<2;i++)expect((await POST(req('owner',item))).status).toBe(200);
 const r=await GET(req('owner'));
 expect(r.headers.get('cache-control')).toContain('no-store');
 expect((await r.json()).rows).toEqual([{...item,id:expect.stringMatching(/^[a-f0-9]{64}\.json$/)}]);
});
