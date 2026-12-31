import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocked = vi.hoisted(() => ({
  requireInternalOfficeUser: vi.fn(),
  createAdminClient: vi.fn(),
  canAccessCase: vi.fn(),
  logDashboardAudit: vi.fn(),
}));

vi.mock('@/lib/office/team-access', () => ({
  requireInternalOfficeUser: mocked.requireInternalOfficeUser,
}));

vi.mock('@/utils/supabase/admin', () => ({
  createAdminClient: mocked.createAdminClient,
}));

vi.mock('@/lib/dashboard/access', () => ({
  canAccessCase: mocked.canAccessCase,
}));

vi.mock('@/lib/dashboard/audit', () => ({
  logDashboardAudit: mocked.logDashboardAudit,
}));

import * as external from '@/lib/dashboard/appwrite-documents';
import { afterEach } from 'vitest';
import { POST, PUT } from '@/app/api/dashboard/cases/documents/route';
import { uyapContentXml, zipLikeUyap } from './fixtures/uyap-udf';

function buildUploadRequest(fileName: string, mimeType: string, content = new Uint8Array([1, 2, 3])) {
  const formData = new FormData();
  formData.set('caseId', '11111111-1111-4111-8111-111111111111');
  formData.set('file', new File([new Uint8Array(content)], fileName, { type: mimeType }));
  return new Request('http://localhost/api/dashboard/cases/documents', {
    method: 'POST',
    body: formData,
  });
}

import { bucketOptions, documentDownload, quotaMessage, MAX_FILE, MAX_USER, MAX_OFFICE, MAX_BUCKET } from '@/lib/dashboard/document-storage';

const caseId = '11111111-1111-4111-8111-111111111111';
const documentId = '22222222-2222-4222-8222-222222222222';
const json = (data: object) => new Request('http://localhost/api/dashboard/cases/documents', {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ caseId, ...data }),
});

function setup() {
  mocked.requireInternalOfficeUser.mockResolvedValue({ok:true, userId:'actor', bureauId:'office', role:'lawyer'});
  mocked.canAccessCase.mockResolvedValue(true);
  const row = {
    id: documentId, file_name: 'proof.pdf', file_size: 3, mime_type: 'application/pdf',
    deleted_at: '2026-01-01', metadata: { pending: true, office: 'office' },
  };
  const chain = {
    insert: vi.fn().mockResolvedValue({error:null}),
    select: vi.fn().mockReturnThis(), update: vi.fn().mockReturnThis(),
    not: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(),
    range: vi.fn().mockResolvedValue({data:[],error:null}),
    maybeSingle: vi.fn().mockResolvedValue({data:row,error:null}),
  };
  const bucket = {
    createSignedUploadUrl: vi.fn().mockResolvedValue({data:{token:'test'}}),
    upload: vi.fn().mockResolvedValue({error:null}),
    info: vi.fn().mockResolvedValue({data:{size:3,contentType:'application/pdf'}}),
  };
  const storage = {
    from: vi.fn().mockReturnValue(bucket),
    getBucket: vi.fn().mockResolvedValue({data:{public:false,file_size_limit:MAX_FILE,allowed_mime_types:bucketOptions.allowedMimeTypes}}),
  };
  mocked.createAdminClient.mockReturnValue({from:()=>chain, storage});
  return {chain,bucket,storage};
}

function buildDocumentInsertChain(result: unknown) {
  const chain = {
    insert: vi.fn(),
    select: vi.fn(),
    single: vi.fn(),
  };
  chain.insert.mockReturnValue(chain);
  chain.select.mockReturnValue(chain);
  chain.single.mockResolvedValue(result);
  return chain;
}

describe('POST /api/dashboard/cases/documents', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects upload when extension is not allowed even if mime type is allowed', async () => {
    mocked.requireInternalOfficeUser.mockResolvedValue({
      ok: true,
      userId: 'actor-user',
      role: 'assistant',
    });
    mocked.canAccessCase.mockResolvedValue(true);
    const admin = { from: vi.fn() };
    mocked.createAdminClient.mockReturnValue(admin);

    const response = await POST(buildUploadRequest('proof.exe', 'application/pdf'));
    const payload = (await response.json()) as { error?: string };

    expect(response.status).toBe(400);
    expect(payload.error).toContain('Desteklenmeyen dosya formatı');
    expect(admin.from).not.toHaveBeenCalled();
  });

  it('rejects upload when mime type is not allowed even if extension is allowed', async () => {
    mocked.requireInternalOfficeUser.mockResolvedValue({
      ok: true,
      userId: 'actor-user',
      role: 'assistant',
    });
    mocked.canAccessCase.mockResolvedValue(true);
    const admin = { from: vi.fn() };
    mocked.createAdminClient.mockReturnValue(admin);

    const response = await POST(buildUploadRequest('proof.pdf', 'text/plain'));
    const payload = (await response.json()) as { error?: string };

    expect(response.status).toBe(400);
    expect(payload.error).toContain('Desteklenmeyen dosya formatı');
    expect(admin.from).not.toHaveBeenCalled();
  });

  it('stores multipart uploads outside Postgres and publishes only verified files', async () => {
    const {chain,bucket} = setup();
    const response = await POST(buildUploadRequest('proof.pdf','application/pdf'));
    expect(response.status).toBe(200);
    const record = chain.insert.mock.calls[0][0];
    expect(record).not.toHaveProperty('content_base64');
    expect(record.storage_path).toBe(caseId + '/' + record.id);
    expect(record.deleted_at).toBeTruthy();
    expect(bucket.upload).toHaveBeenCalledWith(record.storage_path,expect.any(ArrayBuffer),expect.objectContaining({upsert:false}));
    expect(chain.update).toHaveBeenCalledWith(expect.objectContaining({deleted_at:null}));
    expect(mocked.logDashboardAudit).toHaveBeenCalledOnce();
  });

  const prepare = {action:'prepare',fileName:'proof.pdf',mimeType:'application/pdf',size:5*1024*1024};
  it('issues a write-once upload token without marking the document visible',async()=>{
    const {bucket,chain}=setup();
    const res=await POST(json(prepare));
    const ticket=await res.json();
    expect(ticket.token).toBe('test');
    expect(ticket.path).toBe(caseId+'/'+ticket.documentId);
    expect(bucket.createSignedUploadUrl).toHaveBeenCalledWith(ticket.path,{upsert:false});
    expect(chain.update).not.toHaveBeenCalled();
    expect(mocked.logDashboardAudit).not.toHaveBeenCalled();
  });
  it('refuses unauthorized uploads and finalization',async()=>{
    const {storage}=setup();
    mocked.canAccessCase.mockResolvedValue(false);
    for(const body of [prepare,{action:'finish',documentId}]) expect((await POST(json(body))).status).toBe(403);
    expect(storage.from).not.toHaveBeenCalled();
  });
  it('refuses a public bucket',async()=>{
    const {storage,chain}=setup();
    storage.getBucket.mockResolvedValue({data:{public:true}});
    expect((await POST(json(prepare))).status).toBe(503);
    expect(chain.insert).not.toHaveBeenCalled();
  });
  it('rejects zero bytes, oversize and mismatched types',async()=>{
    setup();
    expect((await POST(json({...prepare,size:prepare.size+1}))).status).toBe(413);
    for(const options of [{size:0},{size:MAX_FILE+1},{mimeType:'image/png'}]){
      expect((await POST(json({...prepare,...options}))).status).toBe(400);
    }
  });
  it('verifies owner and size before enabling a direct upload',async()=>{
    const {chain,bucket}=setup();
    bucket.info.mockResolvedValueOnce({data:{size:4,contentType:'application/pdf'}});
    expect((await POST(json({action:'finish',documentId}))).status).toBe(409);
    expect(chain.update).not.toHaveBeenCalled();
    expect((await POST(json({action:'finish',documentId}))).status).toBe(200);
    expect(chain.eq).toHaveBeenCalledWith('uploaded_by','actor');
    expect(chain.eq).toHaveBeenCalledWith('storage_path',caseId+'/'+documentId);
    expect(mocked.logDashboardAudit).toHaveBeenCalledOnce();
  });
  it('limits all three scopes and counts pending reservations conservatively',()=>{
    const usage=(file_size:number,uploaded_by:string,office:string)=>({file_size,uploaded_by,metadata:{office}});
    expect(quotaMessage([usage(MAX_USER,'actor','office')],'actor','office')).toBeNull();
    expect(quotaMessage([usage(MAX_USER+1,'actor','office')],'actor','office')).toContain('Kişisel');
    expect(MAX_OFFICE).toBe(1000*1024*1024);
    expect(quotaMessage([usage(MAX_OFFICE,'other','office')],'actor','office',true)).toBeNull();
    expect(quotaMessage([usage(MAX_OFFICE+1,'other','office')],'actor','office',true)).toContain('Büronun');
    expect(quotaMessage([usage(MAX_BUCKET,'other','another'),{file_size:1,uploaded_by:'actor',metadata:{pending:true}}],'actor','office')).toBeTruthy();
  });
  it.each([
    ['user', MAX_USER, 'actor', 'office'],
    ['office', MAX_OFFICE, 'other', 'office'],
    ['bucket', MAX_BUCKET, 'other', 'another'],
  ] as const)('blocks signing at the %s cap even for a one-byte request', async (_, limit, uploadedBy, office) => {
    const { chain, bucket } = setup();
    chain.range.mockResolvedValue({ data: [
      { file_size: limit, uploaded_by: uploadedBy, metadata: { office } },
      { file_size: 1, uploaded_by: 'actor', metadata: { office: 'office', pending: true } },
    ] });
    const response = await POST(json({ ...prepare, size: 1 }));
    expect(response.status).toBe(413);
    expect(chain.update).toHaveBeenCalledWith({ storage_path: null });
    expect(bucket.createSignedUploadUrl).not.toHaveBeenCalled();
    expect(bucket.upload).not.toHaveBeenCalled();
    expect(mocked.logDashboardAudit).not.toHaveBeenCalled();
  });

  it('does not issue an upload token when the quota cannot be verified', async () => {
    const { chain, bucket } = setup();
    chain.range.mockResolvedValue({ error: { message: 'unavailable' } });
    expect((await POST(json(prepare))).status).toBe(503);
    expect(bucket.createSignedUploadUrl).not.toHaveBeenCalled();
    expect(bucket.upload).not.toHaveBeenCalled();
  });

  it('permits the final full slot at the exact shared limit', async () => {
    const { chain, bucket } = setup();
    chain.range.mockResolvedValue({ data: [
      { file_size: MAX_BUCKET - prepare.size, uploaded_by: 'other', metadata: { office: 'another' } },
      { file_size: prepare.size, uploaded_by: 'actor', metadata: { office: 'office', pending: true } },
    ] });
    expect((await POST(json(prepare))).status).toBe(200);
    expect(bucket.createSignedUploadUrl).toHaveBeenCalledOnce();
  });

  it('signs only the scoped object and preserves Turkish filenames as a single parameter',async()=>{
    const {bucket}=setup();
    const sign=vi.fn().mockResolvedValue({data:{signedUrl:'https://example.org/object?token=test'}});
    Object.assign(bucket,{createSignedUrl:sign});
    const row={id:documentId,file_name:'İş & Ücret #2.pdf',mime_type:'application/pdf',content_base64:null,storage_path:caseId+'/'+documentId};
    const res=await documentDownload(mocked.createAdminClient(),caseId,row);
    expect(sign).toHaveBeenCalledWith(row.storage_path,60);
    expect(res.status).toBe(303);
    const target=new URL(res.headers.get('location')!);
    expect(target.searchParams.get('download')).toBe(row.file_name);
    expect(target.searchParams.get('token')).toBe('test');
  });
  it('reads legacy bytes and rejects paths outside the exact case/document pair',async()=>{
    const row={id:documentId, file_name:'test.pdf',mime_type:'application/pdf',content_base64:'YWJj',storage_path:null};
    const admin=mocked.createAdminClient();
    expect(await (await documentDownload(admin,caseId,row)).text()).toBe('abc');
    expect((await documentDownload(admin,caseId,{...row,storage_path:'other/'+documentId})).status).toBe(409);
  });
});

describe('Yerel özel belge deposu', () => {
  afterEach(() => { vi.restoreAllMocks(); });
  function connected() {
    const state = setup();
    state.chain.range.mockResolvedValue({data:[]});
    Object.assign(state.chain,{like:vi.fn().mockReturnThis()});
    Object.assign(state.bucket,{list:vi.fn().mockResolvedValue({data:[]})});
    const store = { inventory:vi.fn().mockResolvedValue(new Map()), ready: vi.fn(), write: vi.fn(), read: vi.fn(), verify: vi.fn(), retainedBytes: vi.fn(), remove: vi.fn() };
    vi.spyOn(external, 'localDocuments').mockReturnValue(store);
    return { ...state, store };
  }
  const prepare = { action: 'prepare', fileName: 'test.pdf', mimeType: 'application/pdf', size: 5 };
  const current = { created_at: new Date().toISOString(), file_size: 5, mime_type: 'application/pdf' };
  const put = (data = '%PDF-') => PUT(new Request(
    'http://localhost/api/dashboard/cases/documents?caseId=' + caseId + '&documentId=' + documentId + '&part=0',
    { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(data.length) }, body: data },
  ));

  it('yeni belgede tarayıcıya anahtar vermez ve özel alana yazar', async () => {
    const { chain, storage, store } = connected();
    const ticket = await (await POST(json(prepare))).json();
    expect(ticket).toEqual({ provider: 'appwrite', documentId: expect.any(String), mimeType: 'application/pdf' });
    expect(chain.insert.mock.calls[0][0].storage_path).toBe('appwrite-v1/' + caseId + '/' + ticket.documentId);
    chain.maybeSingle.mockResolvedValueOnce({ data: current });
    expect((await put()).status).toBe(204);
    expect(chain.eq).toHaveBeenCalledWith('uploaded_by', 'actor');
    expect(chain.eq).toHaveBeenCalledWith('metadata->>office', 'office');
    expect(store.write).toHaveBeenCalledWith(documentId, 5, 0, expect.any(Blob), 'application/pdf');
    expect(storage.from).toHaveBeenCalledWith('noblerai-private-v1');
    expect(storage.from).not.toHaveBeenCalledWith('case-documents-private-v1');
  });
  it('yetkisiz, süresi geçmiş veya türü yanlış parçayı reddeder', async () => {
    const { chain, store } = connected();
    mocked.canAccessCase.mockResolvedValueOnce(false);
    expect((await put()).status).toBe(403);
    chain.maybeSingle.mockResolvedValueOnce({ data: { ...current, created_at: '2020-01-01' } })
      .mockResolvedValueOnce({ data: current }).mockResolvedValueOnce({ data: current });
    expect((await put()).status).toBe(409);
    expect((await put('abcde')).status).toBe(400);
    expect((await put('abc')).status).toBe(413);
    expect(store.write).not.toHaveBeenCalled();
  });
  it('sağlayıcı kesintisinde başka alana yazmaz ve eksik belgeyi yayımlamaz', async () => {
    const { chain, store, storage } = connected();
    store.ready.mockRejectedValueOnce(new Error());
    expect((await POST(json(prepare))).status).toBe(503);
    expect(chain.insert).not.toHaveBeenCalled();
    store.verify.mockRejectedValueOnce(new Error());
    expect((await POST(json({ action: 'finish', documentId }))).status).toBe(503);
    expect(chain.update).not.toHaveBeenCalled();
    expect(storage.from).not.toHaveBeenCalled();
  });
  it('indirmede yalnız dosya ve belge kimliği tam eşleşirse özel alana erişir', async () => {
    const { store } = connected();
    const row = { id: documentId, file_name: 'ücret.pdf', file_size: 5, mime_type: 'application/pdf',
      content_base64: null, storage_path: 'appwrite-v1/' + caseId + '/' + documentId };
    store.read.mockResolvedValue(new Blob(['%PDF-']));
    expect((await documentDownload(mocked.createAdminClient(), documentId, row)).status).toBe(409);
    const response = await documentDownload(mocked.createAdminClient(), caseId, row);
    expect(await response.text()).toBe('%PDF-');
    expect(store.read).toHaveBeenCalledOnce();
    expect(response.headers.get('cache-control')).toContain('no-store');
  });

  const udfRow = { id: documentId, file_name: 'dilekce.udf', mime_type: 'application/octet-stream', deleted_at: '2026-01-01',
    metadata: { pending: true, office: 'office', extension: 'udf' } };
  it('UDF belgesini özel alana alır, içini tamamlanınca doğrular', async () => {
    const { chain, store } = connected();
    const archive = zipLikeUyap({ 'content.xml': uyapContentXml().xml });
    const ticket = await (await POST(json({ ...prepare, fileName: 'dilekce.udf', mimeType: 'application/zip', size: archive.length }))).json();
    expect(ticket).toMatchObject({ provider: 'appwrite', mimeType: 'application/octet-stream' });
    chain.maybeSingle.mockResolvedValue({ data: { ...udfRow, file_size: archive.length } });
    store.read.mockResolvedValue(new Blob([new Uint8Array(archive)]));
    expect((await POST(json({ action: 'finish', documentId }))).status).toBe(200);
    expect(chain.update).toHaveBeenCalledWith(expect.objectContaining({ deleted_at: null }));
    expect(store.remove).not.toHaveBeenCalled();
  });
  it('UYAP yapısında olmayan UDF belgesini yayımlamaz ve saklamaz', async () => {
    const { chain, store } = connected();
    chain.maybeSingle.mockResolvedValue({ data: { ...udfRow, file_size: 4 } });
    store.read.mockResolvedValue(new Blob(['PK\u0003\u0004']));
    const response = await POST(json({ action: 'finish', documentId }));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toContain('UYAP yapısında değil');
    expect(store.remove).toHaveBeenCalledWith(documentId, 4);
    expect(chain.update).not.toHaveBeenCalledWith(expect.objectContaining({ deleted_at: null }));
  });
});

describe('UDF belgesi, Appwrite bağlı değilken', () => {
  it.each(['', 'application/octet-stream', 'application/zip'])('accepts a UYAP file sent as "%s"', async (mimeType) => {
    mocked.requireInternalOfficeUser.mockResolvedValue({ ok: true, userId: 'actor-user', role: 'lawyer' });
    mocked.canAccessCase.mockResolvedValue(true);
    const documentInsert = buildDocumentInsertChain({ data: { id: 'doc-2', file_name: 'dilekce.udf' }, error: null });
    const timelineInsert = { insert: vi.fn().mockResolvedValue({ error: null }) };
    mocked.createAdminClient.mockReturnValue({
      from: vi.fn().mockReturnValueOnce(documentInsert).mockReturnValueOnce(timelineInsert),
    });
    const archive = zipLikeUyap({ 'content.xml': uyapContentXml().xml });

    const response = await POST(buildUploadRequest('dilekce.udf', mimeType, archive));

    expect(response.status).toBe(200);
    expect(documentInsert.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        mime_type: 'application/octet-stream',
        content_base64: Buffer.from(archive).toString('base64'),
      }),
    );
  });

  it('rejects a file that only has the udf extension', async () => {
    mocked.requireInternalOfficeUser.mockResolvedValue({ ok: true, userId: 'actor-user', role: 'lawyer' });
    mocked.canAccessCase.mockResolvedValue(true);
    const admin = { from: vi.fn() };
    mocked.createAdminClient.mockReturnValue(admin);

    const response = await POST(buildUploadRequest('dilekce.udf', 'application/octet-stream'));

    expect(response.status).toBe(400);
    expect(((await response.json()) as { error?: string }).error).toContain('UYAP yapısında değil');
    expect(admin.from).not.toHaveBeenCalled();
  });
});
