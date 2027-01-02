import { z } from 'zod';
import { billingTotals, type BillingEntry, type BillingKind } from '@/lib/billing/entries';
import { canAccessCase } from '@/lib/dashboard/access';
import { bureauCaseFilter, resolveInternalUserBureauScope } from '@/lib/dashboard/client-access';
import { isDay } from '@/lib/deadlines/engine';
import { requireInternalOfficeUser } from '@/lib/office/team-access';
import { createAdminClient } from '@/utils/supabase/admin';

const PAGE = 1000;
const LISTED = 200;
const COLUMNS = 'id, case_id, kind, entry_date, minutes, amount, note';

const entrySchema = z
  .object({
    caseId: z.string().uuid(),
    kind: z.enum(['ucret', 'masraf', 'tahsilat']),
    date: z.string().refine(isDay),
    minutes: z.number().int().min(1).max(1440).nullable(),
    amount: z.number().min(0).max(999_999_999),
    note: z.string().trim().min(1).max(300),
  })
  // Tutarı olmayan kayıt yalnızca süre tutmak için anlamlıdır.
  .refine((entry) => entry.amount > 0 || (entry.kind === 'ucret' && entry.minutes));
const patchSchema = z.object({ id: z.string().uuid(), entry: entrySchema });
const deleteSchema = z.object({ id: z.string().uuid() });

type Admin = ReturnType<typeof createAdminClient>;
type Access = Extract<Awaited<ReturnType<typeof requireInternalOfficeUser>>, { ok: true }>;
type Row = {
  id: string;
  case_id: string;
  kind: BillingKind;
  entry_date: string;
  minutes: number | null;
  amount: number | string;
  note: string;
  cases: { title: string; tags: string[] | null };
};

const fail = (error: string, status: number) => Response.json({ error }, { status });
const mayUse = (admin: Admin, access: Access, caseId: string) =>
  canAccessCase(admin, { caseId, userId: access.userId, role: access.role });
const values = (entry: z.infer<typeof entrySchema>) => ({
  case_id: entry.caseId,
  kind: entry.kind,
  entry_date: entry.date,
  minutes: entry.kind === 'ucret' ? entry.minutes : null,
  amount: entry.amount,
  note: entry.note,
});

export async function GET(request: Request) {
  const access = await requireInternalOfficeUser();
  if (!access.ok) return fail(access.message, access.status);

  const params = new URL(request.url).searchParams;
  const caseId = params.get('caseId');
  const limit = Math.max(LISTED, Math.trunc(Number(params.get('limit'))) || 0);
  if (caseId && !z.string().uuid().safeParse(caseId).success) return fail('Dosya bulunamadı.', 404);

  const admin = createAdminClient();
  if (caseId && !(await mayUse(admin, access, caseId))) return fail('Dosya bulunamadı.', 404);
  const scope = access.role === 'assistant' ? await resolveInternalUserBureauScope(admin, access.userId) : null;
  if (access.role === 'assistant' && !scope) return fail('Büro kapsamı doğrulanamadı.', 403);

  // Toplamlar bütün kayıtlardan hesaplanır; veritabanı tek seferde en çok bin satır verir.
  const entries: BillingEntry[] = [];
  for (let from = 0; ; from += PAGE) {
    let query = admin.from('time_billing_entries').select(`${COLUMNS}, cases!inner(title, tags)`);
    if (caseId) query = query.eq('case_id', caseId);
    else if (scope) query = query.or(bureauCaseFilter(scope), { referencedTable: 'cases' });
    else query = query.eq('cases.lawyer_id', access.userId);
    const { data, error } = await query
      .order('entry_date', { ascending: false })
      .order('created_at', { ascending: false })
      .order('id')
      .range(from, from + PAGE - 1)
      .returns<Row[]>();
    if (error) return fail('Kayıtlar alınamadı.', 500);
    for (const row of data) {
      if (row.cases.tags?.includes('__lex_trash__')) continue;
      entries.push({
        id: row.id,
        caseId: row.case_id,
        caseTitle: row.cases.title,
        kind: row.kind,
        date: row.entry_date,
        minutes: row.minutes,
        amount: Number(row.amount),
        note: row.note,
      });
    }
    if (data.length < PAGE) break;
  }

  return Response.json({ items: entries.slice(0, limit), count: entries.length, totals: billingTotals(entries) });
}

export async function POST(request: Request) {
  const access = await requireInternalOfficeUser();
  if (!access.ok) return fail(access.message, access.status);
  const parsed = entrySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail('Kayıt bilgileri eksik veya hatalı.', 400);

  const admin = createAdminClient();
  if (!(await mayUse(admin, access, parsed.data.caseId))) return fail('Dosya bulunamadı.', 404);
  const { data, error } = await admin
    .from('time_billing_entries')
    .insert({ ...values(parsed.data), created_by: access.userId })
    .select('id')
    .single();
  return error ? fail('Kayıt eklenemedi.', 500) : Response.json({ id: data.id });
}

/** Kaydın bulunduğu dosyaya erişim yoksa kayıt da yokmuş gibi davranır. */
async function ownEntry(admin: Admin, access: Access, id: string) {
  const { data } = await admin.from('time_billing_entries').select('case_id').eq('id', id).maybeSingle();
  return !!data && mayUse(admin, access, data.case_id);
}

export async function PATCH(request: Request) {
  const access = await requireInternalOfficeUser();
  if (!access.ok) return fail(access.message, access.status);
  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail('Kayıt bilgileri eksik veya hatalı.', 400);

  const admin = createAdminClient();
  const { id, entry } = parsed.data;
  const allowed = await Promise.all([ownEntry(admin, access, id), mayUse(admin, access, entry.caseId)]);
  if (allowed.includes(false)) return fail('Kayıt bulunamadı.', 404);
  const { error } = await admin
    .from('time_billing_entries')
    .update({ ...values(entry), updated_at: new Date().toISOString() })
    .eq('id', id);
  return error ? fail('Kayıt güncellenemedi.', 500) : Response.json({ id });
}

export async function DELETE(request: Request) {
  const access = await requireInternalOfficeUser();
  if (!access.ok) return fail(access.message, access.status);
  const parsed = deleteSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail('Kayıt bulunamadı.', 404);

  const admin = createAdminClient();
  if (!(await ownEntry(admin, access, parsed.data.id))) return fail('Kayıt bulunamadı.', 404);
  const { error } = await admin.from('time_billing_entries').delete().eq('id', parsed.data.id);
  return error ? fail('Kayıt silinemedi.', 500) : Response.json({ id: parsed.data.id });
}
