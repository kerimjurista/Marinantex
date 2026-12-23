import { beforeEach, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { storageSummary, MAX_USER, MAX_OFFICE, MAX_BUCKET, MAX_FILE } from '@/lib/dashboard/document-storage';
import { DocumentUsage } from '@/components/settings/storage-panel';
import { GET } from '@/app/api/dashboard/profile/storage/route';

const mock = vi.hoisted(() => ({
  user: vi.fn(), profile: vi.fn(), range: vi.fn(), list: vi.fn(), update: vi.fn(), info: vi.fn(),
}));
vi.mock('@/utils/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: mock.user },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mock.profile }) }) }),
  }),
}));
vi.mock('@/utils/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => ({
      select() { return this; }, not() { return this; }, order() { return this; },
      range: mock.range, update: mock.update,
    }),
    storage: { from: () => ({ list: mock.list, info: mock.info }) },
  }),
}));

const row = (size: number, uploaded_by = 'owner', office = 'office') =>
  ({ file_size: size, uploaded_by, metadata: { office } });
const summary = (bytes: number) => storageSummary([row(bytes)], 'owner', 'office');

beforeEach(() => {
  vi.resetAllMocks();
  mock.user.mockResolvedValue({ data: { user: { id: 'owner' } } });
  mock.profile.mockResolvedValue({ data: { role: 'lawyer', bureau_id: 'office' } });
  mock.list.mockResolvedValue({ data: [] });
  mock.range.mockResolvedValue({ data: [] });
});

it('shows used and remaining bytes for the signed-in user without exposing file details', async () => {
  mock.range.mockResolvedValue({data:[row(500),row(400,'another'),row(300,'other','other-office')]});
  const res = await GET();
  expect(res.headers.get('cache-control')).toContain('no-store');
  const json = await res.json();
  expect(json.documents).toMatchObject({ used:500, remaining:MAX_USER-500, officeRemaining:MAX_OFFICE-900 });
  expect(JSON.stringify(json)).not.toContain('another');
  expect(json.documents).not.toHaveProperty('total');
  expect(mock.list).toHaveBeenCalledWith('owner',expect.anything());
});

it('separates reserved space from retained storage and ignores missing expired objects without writes',async()=>{
  mock.range.mockResolvedValue({data:[
    {...row(41), deleted_at:'2026-01-01'},
    {...row(8),metadata:{pending:true,office:'office'},created_at:new Date().toISOString()},
    {...row(5),metadata:{pending:true,office:'office'},created_at:'2020-01-01',storage_path:'old'},
  ]});
  mock.info.mockResolvedValue({error:{statusCode:404}});
  const json=await (await GET()).json();
  expect(json.documents).toMatchObject({used:41,retained:41,reserved:MAX_FILE,remaining:MAX_USER-MAX_FILE-41});
  expect(mock.update).not.toHaveBeenCalled();
});

it('honors all three limits without reporting negative space',()=>{
  expect(summary(MAX_USER+5)).toMatchObject({remaining:0,canUpload:false});
  expect(summary(MAX_USER-MAX_FILE).canUpload).toBe(true);
  expect(summary(MAX_USER-MAX_FILE+1).canUpload).toBe(false);
  expect(storageSummary([row(MAX_OFFICE,'other')],'owner','office').canUpload).toBe(false);
  expect(storageSummary([row(MAX_BUCKET,'other','other-office')],'owner','office').canUpload).toBe(false);
});

it('does not query office records for a personal member and paginates saved answers',async()=>{
  mock.user.mockResolvedValue({data:{user:{id:'member',email_confirmed_at:'yes',identities:[{provider:'google'}]}}});
  mock.profile.mockResolvedValue({data:null});
  const item={name:'a'.repeat(64)+'.json',metadata:{size:11}};
  mock.list.mockResolvedValueOnce({data:Array(100).fill(item)}).mockResolvedValueOnce({data:[item]});
  expect(await (await GET()).json()).toEqual({documents:null,saved:{count:101,used:1111}});
  expect(mock.range).not.toHaveBeenCalled();
  expect(mock.list).toHaveBeenLastCalledWith('member',expect.objectContaining({offset:100}));
});

it('denies guests and portal clients before reading usage',async()=>{
  mock.user.mockResolvedValueOnce({data:{user:null}});
  expect((await GET()).status).toBe(401);
  mock.profile.mockResolvedValue({data:{role:'client'}});
  expect((await GET()).status).toBe(403);
  expect(mock.list).not.toHaveBeenCalled();
  expect(mock.range).not.toHaveBeenCalled();
});

it('never substitutes zero for a failed lookup',async()=>{
  mock.list.mockResolvedValue({error:true});
  expect((await (await GET()).json()).saved).toBeNull();
  mock.range.mockResolvedValue({error:true});
  expect((await GET()).status).toBe(503);
});

it('renders Turkish labels, units and an accessible capacity meter',()=>{
  const html=renderToStaticMarkup(createElement(DocumentUsage,{data:summary(42*1024*1024)}));
  expect(html).toContain('42 MiB');
  expect(html).toContain('58 MiB');
  expect(html).toContain('role="meter"');
  expect(html).toContain('Kalan hakkınız');
});
