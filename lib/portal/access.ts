import { cache } from 'react';
import { createAdminClient } from '@/utils/supabase/admin';
import { createClient } from '@/utils/supabase/server';

export interface PortalClientContext {
  userId: string;
  bureauId: string;
  clientId: string;
}

export interface PortalCase {
  id: string;
  title: string;
  status: 'open' | 'in_progress' | 'closed' | 'archived';
  updatedAt: string;
  fileNo: string | null;
}

type PortalClientAccessResult =
  | { ok: true; context: PortalClientContext }
  | { ok: false; status: number; message: string };

const deny = (status: number, message: string) => ({ ok: false as const, status, message });

/** Oturumu, müvekkil rolünü ve büronun müvekkil kaydını doğrular. Aynı istekte bir kez çalışır. */
export const requirePortalClientAccess = cache(async (): Promise<PortalClientAccessResult> => {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) return deny(401, 'Oturumunuz kapanmış. Yeniden giriş yapın.');

  const admin = createAdminClient();
  const [profileResult, clientResult] = await Promise.all([
    supabase.from('profiles').select('role, bureau_id').eq('id', user.id).maybeSingle(),
    admin
      .from('clients')
      .select('id, status, created_by')
      .eq('profile_id', user.id)
      .is('deleted_at', null)
      .order('created_at', { ascending: true })
      .limit(1),
  ]);

  const profile = profileResult.data;
  if (profileResult.error || !profile) return deny(403, 'Profiliniz doğrulanamadı.');
  if (profile.role !== 'client') return deny(403, 'Bu alan yalnızca müvekkil hesabına açıktır.');

  const client = clientResult.data?.[0];
  if (clientResult.error || !client) return deny(403, 'Hesabınız bir müvekkil kaydına bağlı değil.');
  if (client.status === 'inactive') return deny(403, 'Müvekkil hesabınız pasif durumda.');

  let bureauId = profile.bureau_id as string | null;
  if (!bureauId && client.created_by) {
    // Eski davetlerde büro profile yazılmamıştı; kaydı açan ekip üyesinin bürosu geçerlidir.
    const owner = await admin
      .from('profiles')
      .select('bureau_id')
      .eq('id', client.created_by)
      .in('role', ['lawyer', 'assistant'])
      .maybeSingle();
    bureauId = owner.data?.bureau_id ?? null;
  }
  if (!bureauId) return deny(403, 'Hesabınız bir büroya bağlı değil.');

  return { ok: true, context: { userId: user.id, bureauId, clientId: client.id } };
});

interface CaseRow {
  id: string;
  title: string;
  status: PortalCase['status'];
  updated_at: string;
  bureau_id: string | null;
  file_no: string | null;
  tags: string[] | null;
}

const CASE_COLUMNS = 'id, title, status, updated_at, bureau_id, file_no, tags';

/** Müvekkile bağlı, aynı bürodaki ve çöp kutusunda olmayan dosyalar; en son güncellenen önce. */
export const listPortalCases = cache(async (context: PortalClientContext): Promise<PortalCase[]> => {
  const admin = createAdminClient();
  const [linked, direct] = await Promise.all([
    admin
      .from('case_clients')
      .select(`cases!inner(${CASE_COLUMNS})`)
      .eq('client_id', context.clientId)
      .is('deleted_at', null)
      .returns<{ cases: CaseRow }[]>(),
    admin.from('cases').select(CASE_COLUMNS).eq('client_id', context.userId).returns<CaseRow[]>(),
  ]);
  if (linked.error || direct.error) throw new Error('Dosya listesi alınamadı.');

  const byId = new Map<string, PortalCase>();
  for (const row of [...linked.data.map((item) => item.cases), ...direct.data]) {
    if (row.bureau_id !== context.bureauId || row.tags?.includes('__lex_trash__')) continue;
    byId.set(row.id, { id: row.id, title: row.title, status: row.status, updatedAt: row.updated_at, fileNo: row.file_no });
  }
  return [...byId.values()].sort((left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt));
});

export async function findPortalCase(context: PortalClientContext, caseId: string) {
  return (await listPortalCases(context)).find((item) => item.id === caseId) ?? null;
}
