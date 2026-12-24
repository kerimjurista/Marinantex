import {expect,it,vi} from 'vitest';
import {GET,POST} from '@/app/api/hukuk-ai/saved/route';
vi.mock('@/lib/dashboard/document-storage',()=>({reserveAssistant:async()=>({error:null,release:async()=>{}})}));
const objects = vi.hoisted(() => new Map<string,Blob>());
vi.mock('@/lib/dashboard/appwrite-documents',()=>({localDocuments:()=>({
  write:(id:string,_size:number,_index:number,blob:Blob)=>{if(objects.has(id)) throw Error();objects.set(id,blob)},
  read:(id:string)=>objects.get(id),
})}));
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
 storage.clear(); objects.clear();
 storage.set('other/sample.json',Buffer.from('private'));
 for(let i=0;i<2;i++)expect((await POST(req('owner',item))).status).toBe(200);
 expect(objects.size).toBe(1);
 expect([...storage.values()].some(value=>value.toString().includes(item.text))).toBe(false);
 const r=await GET(req('owner'));
 expect(r.headers.get('cache-control')).toContain('no-store');
 expect((await r.json()).rows).toEqual([{...item,id:expect.stringMatching(/^[a-f0-9]{64}-\d+\.json$/)}]);
});

it('eski belgeyi Appwrite erişimi yokken dahi değiştirmeden gösterir', async()=>{
 const name='a'.repeat(64)+'.json';
 const legacy={id:'old',title:'Önceki',text:'Özgün kayıt'};
 storage.set('owner/'+name,Buffer.from(JSON.stringify(legacy)));
 objects.clear();
 const data=await (await GET(req('owner'))).json();
 expect(data.rows).toContainEqual({...legacy,id:name});
 expect(JSON.parse(storage.get('owner/'+name)!.toString())).toEqual(legacy);
});
