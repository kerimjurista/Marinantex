import { afterEach, beforeEach, it, expect, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { syncBatch } from '@/lib/udf/dual-connection.server';
import { GET, PUT } from '@/app/api/udf/drafts/route';

const mocks = vi.hoisted(()=>({ sync:vi.fn(),save:vi.fn(), read:vi.fn(), rpc:vi.fn(), pool:vi.fn() }));
vi.mock('@/lib/office/team-access',()=>({ requireInternalOfficeUser:()=>({ok:true,userId:'owner',bureauId:'bureau'}) }));
vi.mock('@/lib/udf/dual-storage.server',()=>({syncNext:mocks.sync,saveBoth:mocks.save,readVerified:mocks.read}));
vi.mock('pg',()=>({Pool:class { constructor(config:unknown){ mocks.pool(config); } on(){} }}));
vi.mock('@/utils/supabase/admin',()=>({createAdminClient:()=>({
  rpc:mocks.rpc,
  from:()=>({
    select(){return this;},eq(){return this;},is(){return this;},
    maybeSingle:async()=>({data:{name:'Örnek',revision:2,content:{type:'doc'}}}),
  }),
})}));
const id=randomUUID();
const body={id,name:'Örnek',content:{type:'doc'},revision:1,keepPrevious:true};
const request=()=>new Request('http://localhost/api/udf/drafts?id='+id,{method:'PUT',body:JSON.stringify(body)});
beforeEach(()=>{
  vi.clearAllMocks();
  vi.stubEnv('LEXLIEU_UDF_CA_PEM','test-ca');
  vi.stubEnv('LEXLIEU_UDF_DUAL','1');
  vi.stubEnv('LEXLIEU_UDF_READ','1');
  vi.stubEnv('LEXLIEU_UDF_DATABASE_URL','postgres://test:sample@localhost/fixture');
});
afterEach(()=>vi.unstubAllEnvs());

it('kapalıyken yalnız eski işlevi kullanır',async()=>{
  vi.stubEnv('LEXLIEU_UDF_DUAL','0');
  mocks.rpc.mockResolvedValue({data:{state:'saved',revision:2}});
  expect((await PUT(request())).status).toBe(200);
  expect(mocks.save).not.toHaveBeenCalled();
  expect(mocks.rpc).toHaveBeenCalledOnce();
});
it('çift yazmayı doğrulanmış oturum kapsamıyla çağırır',async()=>{
  mocks.save.mockResolvedValue({state:'saved',revision:2});
  expect((await (await PUT(request())).json()).revision).toBe(2);
  expect(mocks.pool).toHaveBeenCalledWith(expect.objectContaining({ssl:{rejectUnauthorized:true,ca:'test-ca'}}));
  expect(mocks.save).toHaveBeenCalledWith(expect.anything(),expect.objectContaining({owner:'owner',bureau:'bureau'}),body);
  expect(mocks.rpc).not.toHaveBeenCalled();
});
it('bağlantı hatasında ikinci bir yazma başlatmaz',async()=>{
  mocks.save.mockRejectedValue(Error('kesinti'));
  const response=await PUT(request());
  expect(response.status).toBe(503);
  expect((await response.json()).code).toBe('FAILED');
  expect(mocks.rpc).not.toHaveBeenCalled();
});
it('ikili içerik değişmişse aynı revizyondaki kaynağı döndürür',async()=>{
  mocks.read.mockResolvedValue({source:'binary',raw:'{"type":"doc","different":true}'});
  expect((await (await GET(request())).json()).content).toEqual(body.content);
  expect(mocks.read).toHaveBeenCalledOnce();
});
it('okuma geçişini yazmadan bağımsız durdurur',async()=>{
  vi.stubEnv('LEXLIEU_UDF_READ','0');
  expect((await (await GET(request())).json()).content).toEqual(body.content);
  expect(mocks.read).not.toHaveBeenCalled();
});
it('eşitleme kapalıyken çalışmaz ve açıkken grup sınırında durur',async()=>{
  const scope={owner:'test',bureau:'test'};
  vi.stubEnv('LEXLIEU_UDF_SYNC','0');
  await expect(syncBatch(scope)).rejects.toThrow();
  expect(mocks.sync).not.toHaveBeenCalled();
  vi.stubEnv('LEXLIEU_UDF_SYNC','1');
  mocks.sync.mockResolvedValue(true);
  expect(await syncBatch(scope,2)).toBe(2);
  expect(mocks.sync).toHaveBeenCalledTimes(2);
});

it('özetle saklanan belgeyi yalnızca doğrulanmış paketten açar',async()=>{
  const {dualContent}=await import('@/lib/udf/dual-connection.server');
  const {createHash}=await import('node:crypto');
  const raw=JSON.stringify(body.content);
  const marker={udfSha256:createHash('sha256').update(raw).digest('hex')};
  const scope={owner:'owner',bureau:'bureau'};
  vi.stubEnv('LEXLIEU_UDF_READ','0');
  mocks.read.mockResolvedValue({source:'binary',raw});
  expect(await dualContent(scope,id,marker)).toEqual(body.content);
  mocks.read.mockResolvedValue({source:'binary',raw:'{}'});
  await expect(dualContent(scope,id,marker)).rejects.toThrow();
  mocks.read.mockResolvedValue(null);
  await expect(dualContent(scope,id,marker)).rejects.toThrow();
});
