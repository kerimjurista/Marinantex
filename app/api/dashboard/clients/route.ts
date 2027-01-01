import { withoutTrashedClients } from '@/lib/dashboard/record-trash';
import { z } from 'zod';
import { requireInternalOfficeUser } from '@/lib/office/team-access';
import { logDashboardAudit } from '@/lib/dashboard/audit';
import { createAdminClient } from '@/utils/supabase/admin';
import { searchText } from '@/lib/dashboard/search-text';
import { bureauCaseFilter, resolveAccessibleClientIds, resolveInternalUserBureauScope } from '@/lib/dashboard/client-access';
import { readAllRows, readCaseRows } from '@/lib/dashboard/read-all';

const createClientInviteSchema = z.object({
  email: z.string().email(),
  fullName: z.string().min(3).max(120),
  username: z.string().trim().min(3).max(40).regex(/^[a-z0-9._]+$/).optional(),
  tcIdentity: z.string().max(0, "Kimlik numarası kaydı kapalı.").optional(),
  contactName: z.string().trim().max(120).optional(),
  phone: z.string().trim().max(40).optional(),
  partyType: z.enum(['plaintiff', 'defendant', 'consultant']).optional(),
  fileNo: z.string().trim().max(64).optional(),
  expiresInDays: z.number().int().min(1).max(30).default(7),
});

type InviteRecord = {
  id: string;
  email: string;
  full_name?: string | null;
  username?: string | null;
  tc_identity?: string | null;
  contact_name?: string | null;
  phone?: string | null;
  party_type?: 'plaintiff' | 'defendant' | 'consultant' | null;
  target_role: 'client';
  expires_at: string;
  accepted_at: string | null;
  created_at: string;
  invited_by?: string | null;
  invited_client_id?: string | null;
  token?: string | null;
};

type BureauCaseRow = { id: string; status: string; client_id: string | null; tags: string[] | null };

type InviteInsertData = {
  id: string;
  email: string;
  full_name?: string | null;
  username?: string | null;
  tc_identity?: string | null;
  contact_name?: string | null;
  phone?: string | null;
  party_type?: 'plaintiff' | 'defendant' | 'consultant' | null;
  target_role: 'client';
  expires_at: string;
  accepted_at: string | null;
  created_at: string;
};

type AtomicClientInviteRow = {
  client_id: string;
  client_full_name: string;
  client_email: string | null;
  client_file_no: string | null;
  client_public_ref_code: string | null;
  invite_id: string;
  invite_email: string;
  invite_full_name: string | null;
  invite_username: string | null;
  invite_tc_identity: string | null;
  invite_contact_name: string | null;
  invite_phone: string | null;
  invite_party_type: 'plaintiff' | 'defendant' | 'consultant' | null;
  invite_target_role: 'client';
  invite_expires_at: string;
  invite_accepted_at: string | null;
  invite_created_at: string;
};

function filterInvitesByScope(
  invites: InviteRecord[],
  input: {
    bureauProfileIds: string[];
    allowedClientIds: Set<string>;
  },
) {
  const profileIdSet = new Set(input.bureauProfileIds);
  return invites.filter((item) => {
    if (typeof item.invited_by === 'string' && profileIdSet.has(item.invited_by)) {
      return true;
    }
    if (typeof item.invited_client_id === 'string' && input.allowedClientIds.has(item.invited_client_id)) {
      return true;
    }
    return false;
  });
}

async function listInvites(admin: ReturnType<typeof createAdminClient>, profileIds: string[], clientIds: string[]) {
  const read = (column: 'invited_by' | 'invited_client_id', values: string[]) =>
    readCaseRows(values, (ids, from, to) =>
      admin
        .from('user_invites')
        .select('id, email, full_name, username, tc_identity, contact_name, phone, party_type, target_role, expires_at, accepted_at, created_at, invited_by, invited_client_id, token')
        .eq('target_role', 'client')
        .in(column, ids)
        .order('id')
        .range(from, to));
  const own = await Promise.all([read('invited_by', profileIds), read('invited_client_id', clientIds)]);
  if (own.every((result) => !result.error)) {
    return {
      data: [...new Map(own.flatMap((result) => result.rows).map((row) => [row.id, row])).values()]
        .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))),
      error: null,
    };
  }

  const queryWithInviter = await admin
    .from('user_invites')
    .select('id, email, full_name, username, tc_identity, contact_name, phone, party_type, target_role, expires_at, accepted_at, created_at, invited_by')
    .eq('target_role', 'client')
    .order('created_at', { ascending: false })
    .limit(400);

  if (!queryWithInviter.error) {
    return queryWithInviter;
  }

  return admin
    .from('user_invites')
    .select('id, email, target_role, expires_at, accepted_at, created_at')
    .eq('target_role', 'client')
    .order('created_at', { ascending: false })
    .limit(400);
}

export async function GET(request: Request) {
  try {
    const access = await requireInternalOfficeUser();
    if (!access.ok) {
      return Response.json({ error: access.message }, { status: access.status });
    }

    const admin = createAdminClient();
    const scope = await resolveInternalUserBureauScope(admin, access.userId);
    if (!scope) {
      return Response.json({ error: 'Büro kapsamı doğrulanamadı.' }, { status: 403 });
    }

    const url = new URL(request.url);
    const query = (url.searchParams.get('query') ?? '').trim();

    // Okuma büronun kendi kayıtlarıyla başlar; başka büroların kayıtları sınırı doldurup listeyi eksiltmez.
    const bureauCases = await readAllRows((from, to) =>
      admin.from('cases').select('id, status, client_id, tags').or(bureauCaseFilter(scope)).order('id').range(from, to));
    const caseById = new Map((bureauCases.rows as BureauCaseRow[]).map((row) => [row.id, row]));
    const links = await readCaseRows([...caseById.keys()], (ids, from, to) =>
      admin.from('case_clients').select('case_id, client_id').in('case_id', ids).is('deleted_at', null).order('id').range(from, to));
    if (bureauCases.error || (links.error && (links.error as { code?: string }).code !== '42P01')) {
      return Response.json({ error: 'Müvekkil dosya ilişkileri alınamadı.' }, { status: 500 });
    }

    const readClients = (column: 'id' | 'created_by' | 'profile_id', values: string[]) =>
      readCaseRows([...new Set(values)], (ids, from, to) =>
        admin
          .from('clients')
          .select('id, full_name, email, file_no, status, public_ref_code, created_at, updated_at, profile_id, created_by')
          .in(column, ids)
          .is('deleted_at', null)
          .order('id')
          .range(from, to));
    const clientReads = await Promise.all([
      readClients('created_by', scope.bureauProfileIds),
      readClients('id', links.rows.map((row) => String(row.client_id))),
      readClients('profile_id', [...scope.bureauProfileIds, ...[...caseById.values()].flatMap((row) => row.client_id ?? [])]),
    ]);
    const clientsResult = {
      data: [...new Map(clientReads.flatMap((result) => result.rows).map((row) => [row.id, row])).values()]
        .sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at))),
      error: (clientReads.find((result) => result.error)?.error ?? null) as { code?: string } | null,
    };

    const clientsTableMissing = clientsResult.error?.code === '42P01';

    if (clientsTableMissing) {
      const legacyClientsResult = await admin
        .from('profiles')
        .select('id, full_name, created_at, updated_at')
        .eq('role', 'client')
        .eq('bureau_id', scope.bureauId)
        .order('updated_at', { ascending: false })
        .limit(300);

      if (legacyClientsResult.error) {
        return Response.json({ error: 'Müvekkil listesi alınamadı.' }, { status: 500 });
      }

      const legacyClients = legacyClientsResult.data ?? [];
      const clientIds = legacyClients.map((item) => item.id);
      const casesResult = clientIds.length
        ? await admin
            .from('cases')
            .select('id, client_id, status')
            .in('client_id', clientIds)
            .eq('bureau_id', scope.bureauId)
        : { data: [], error: null };

      if (casesResult.error) {
        return Response.json({ error: 'Müvekkil dosya istatistikleri alınamadı.' }, { status: 500 });
      }

      const countsByClientId = new Map<string, { total: number; open: number }>();
      (casesResult.data ?? []).forEach((item) => {
        if (!item.client_id) return;
        const current = countsByClientId.get(item.client_id) ?? { total: 0, open: 0 };
        current.total += 1;
        if (item.status === 'open' || item.status === 'in_progress') {
          current.open += 1;
        }
        countsByClientId.set(item.client_id, current);
      });

      const mappedClients = legacyClients.map((item) => {
        const counts = countsByClientId.get(item.id) ?? { total: 0, open: 0 };
        return {
          id: item.id,
          fullName: item.full_name,
          email: null,
          fileNo: null,
          publicRefCode: null,
          status: 'active' as const,
          createdAt: item.created_at,
          updatedAt: item.updated_at,
          caseCount: counts.total,
          openCaseCount: counts.open,
        };
      });

      const normalizedQuery = searchText(query);
      const rawInvites = ((await listInvites(admin, scope.bureauProfileIds, clientIds)).data ?? []) as InviteRecord[];
      const allowedClientIds = new Set(mappedClients.map((item) => item.id));
      const invites = filterInvitesByScope(rawInvites, {
        bureauProfileIds: scope.bureauProfileIds,
        allowedClientIds,
      });
      const filteredClients =
        normalizedQuery.length === 0
          ? mappedClients
          : mappedClients.filter((item) => searchText(item.fullName).includes(normalizedQuery));

      const mappedInvites = invites.map((item) => ({
        id: item.id,
        fullName: item.full_name ?? null,
        username: item.username ?? null,
        tcIdentity: item.tc_identity ? "••••" + item.tc_identity.slice(-2) : null,
        contactName: item.contact_name ?? null,
        phone: item.phone ?? null,
        partyType: item.party_type ?? null,
        email: item.email,
        status: item.accepted_at ? ('accepted' as const) : ('invited' as const),
        targetRole: item.target_role,
        expiresAt: item.expires_at,
        acceptedAt: item.accepted_at,
        createdAt: item.created_at,
        invitedClientId: item.invited_client_id ?? null,
      }));

      return Response.json({
        clients: filteredClients,
        invites: mappedInvites,
        directory: [
          ...filteredClients.map((item) => ({
            id: item.id,
            type: 'client' as const,
            fullName: item.fullName,
            username: null,
            email: item.email,
            status: item.status,
            clientId: item.id,
            fileNo: item.fileNo,
            publicRefCode: item.publicRefCode,
          })),
          ...mappedInvites.map((item) => ({
            id: item.id,
            type: 'invite' as const,
            fullName: item.fullName,
            username: item.username,
            email: item.email,
            status: item.status,
            clientId: item.invitedClientId,
            fileNo: null,
            publicRefCode: null,
          })),
        ],
      });
    }

    if (clientsResult.error) {
      return Response.json({ error: 'Müvekkil listesi alınamadı.' }, { status: 500 });
    }

    const clients = (clientsResult.data ?? []) as Array<{
      id: string;
      full_name: string;
      email: string | null;
      file_no: string | null;
      status: 'active' | 'invited' | 'inactive';
      public_ref_code: string;
      created_at: string;
      updated_at: string;
      profile_id: string | null;
      created_by: string | null;
    }>;
    // Yetki kuralı tek yerdedir; kimlikler adrese yazıldığı için bölünerek sorulur.
    const groups = Array.from({ length: Math.ceil(clients.length / 200) }, (_, index) => clients.slice(index * 200, (index + 1) * 200));
    const allowedGroups = await Promise.all(groups.map((group) => resolveAccessibleClientIds(admin, {
      clientIds: group.map((item) => item.id),
      bureauId: scope.bureauId,
      bureauProfileIds: scope.bureauProfileIds,
    })));
    const accessibleClientIds = new Set(allowedGroups.flatMap((group) => [...group]));
    const scopedClients = clients.filter((item) => accessibleClientIds.has(item.id));
    const rawInvites = ((await listInvites(admin, scope.bureauProfileIds, scopedClients.map((item) => item.id))).data ?? []) as InviteRecord[];
    const invites = await withoutTrashedClients(admin, filterInvitesByScope(rawInvites, {
      bureauProfileIds: scope.bureauProfileIds,
      allowedClientIds: accessibleClientIds,
    }));

    const countsByClientId = new Map<string, { total: number; open: number }>();
    const activeCaseIds = new Set<string>();
    for (const link of links.rows as Array<{ case_id: string; client_id: string }>) {
      const row = caseById.get(link.case_id);
      // Çöp kutusundaki dosya sayılmaz; "Dosyaları gör" listesinde de yoktur.
      if (!row || row.tags?.includes('__lex_trash__') || !accessibleClientIds.has(link.client_id)) continue;
      const current = countsByClientId.get(link.client_id) ?? { total: 0, open: 0 };
      current.total += 1;
      if (row.status === 'open' || row.status === 'in_progress') {
        current.open += 1;
        activeCaseIds.add(row.id);
      }
      countsByClientId.set(link.client_id, current);
    }

    const mappedClients = scopedClients.map((item) => {
      const counts = countsByClientId.get(item.id) ?? { total: 0, open: 0 };
      return {
        id: item.id,
        fullName: item.full_name,
        email: item.email,
        fileNo: item.file_no,
        publicRefCode: item.public_ref_code,
        status: item.status,
        hasPortalAccount: Boolean(item.profile_id),
        createdAt: item.created_at,
        updatedAt: item.updated_at,
        caseCount: counts.total,
        openCaseCount: counts.open,
      };
    });

    const mappedInvites = invites.map((item) => ({
      id: item.id,
      fullName: item.full_name ?? null,
      username: item.username ?? null,
      tcIdentity: item.tc_identity ? "••••" + item.tc_identity.slice(-2) : null,
      contactName: item.contact_name ?? null,
      phone: item.phone ?? null,
      partyType: item.party_type ?? null,
      email: item.email,
      status: item.accepted_at ? ('accepted' as const) : ('invited' as const),
      targetRole: item.target_role,
      expiresAt: item.expires_at,
      acceptedAt: item.accepted_at,
      createdAt: item.created_at,
      invitedClientId: item.invited_client_id ?? null,
      inviteUrl: item.token && !item.accepted_at && Date.parse(item.expires_at) > Date.now() ? `/signup?invite=${item.token}` : null,
    }));

    const normalizedQuery = searchText(query);

    const filteredClients =
      normalizedQuery.length === 0
        ? mappedClients
        : mappedClients.filter((item) => {
            const haystack = searchText(`${item.fullName} ${item.email ?? ''} ${item.fileNo ?? ''} ${item.publicRefCode ?? ''}`);
            return haystack.includes(normalizedQuery);
          });

    const filteredInvites =
      normalizedQuery.length === 0
        ? mappedInvites
        : mappedInvites.filter((item) => {
            const haystack = searchText(`${item.fullName ?? ''} ${item.username ?? ''} ${item.email ?? ''} ${item.tcIdentity ?? ''} ${item.contactName ?? ''} ${item.phone ?? ''}`);
            return haystack.includes(normalizedQuery);
          });

    return Response.json({
      canDelete: access.role === 'lawyer',
      emailAvailable: Boolean(process.env.CLIENT_EMAIL_WEBHOOK_URL?.trim()),
      // İki müvekkili olan dosya bir kez sayılır.
      activeCaseCount: activeCaseIds.size,
      clients: filteredClients,
      invites: filteredInvites,
      directory: [
        ...filteredClients.map((item) => ({
          id: item.id,
          type: 'client' as const,
          fullName: item.fullName,
          username: null,
          email: item.email,
          status: item.status,
          clientId: item.id,
          fileNo: item.fileNo,
          publicRefCode: item.publicRefCode,
        })),
        ...filteredInvites.map((item) => ({
          id: item.id,
          type: 'invite' as const,
          fullName: item.fullName,
          username: item.username,
          email: item.email,
          status: item.status,
          clientId: item.invitedClientId,
          fileNo: null,
          publicRefCode: null,
        })),
      ],
    });
  } catch (error) {
    console.error('clients_list_failed', error);
    return Response.json({ error: 'Müvekkil listesi alınamadı.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const access = await requireInternalOfficeUser();
    if (!access.ok) {
      return Response.json({ error: access.message }, { status: access.status });
    }
    const admin = createAdminClient();
    const scope = await resolveInternalUserBureauScope(admin, access.userId);
    if (!scope) {
      return Response.json({ error: 'Büro kapsamı doğrulanamadı.' }, { status: 403 });
    }

    const parsed = createClientInviteSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return Response.json({ error: 'Bilgileri kontrol edin. Ad en az 3 karakter, e-posta geçerli bir adres olmalı.' }, { status: 400 });
    }

    const payload = parsed.data;
    const normalizedEmail = payload.email.trim().toLowerCase();
    const token = `${crypto.randomUUID().replace(/-/g, '')}${crypto.randomUUID().replace(/-/g, '')}`;
    const expiresAt = new Date(Date.now() + payload.expiresInDays * 24 * 60 * 60 * 1000).toISOString();
    const inviteUrl = `/signup?invite=${token}`;
    const duplicateAccountOrInviteMessage = 'Bu e-posta için aktif bir hesap veya davet zaten mevcut.';

    let clientId: string | null = null;
    let createdClientId: string | null = null;
    let clientPayload: { id: string; full_name: string; email: string | null; file_no: string | null; public_ref_code: string | null } | null = null;
    let invitePayload: InviteInsertData | null = null;
    let usedAtomicCreate = false;
    const activeInviteResult = await admin
      .from('user_invites')
      .select('id, invited_by, invited_client_id')
      .eq('target_role', 'client')
      .ilike('email', normalizedEmail)
      .is('accepted_at', null)
      .gt('expires_at', new Date().toISOString())
      .limit(1);

    if (activeInviteResult.error) {
      return Response.json({ error: 'Müvekkil daveti oluşturulamadı.' }, { status: 500 });
    }

    if ((activeInviteResult.data ?? []).length > 0) {
      // Çöpteki müvekkilin daveti listede görünmez; engelin nedeni yalnız aynı büroya söylenir.
      const own = (activeInviteResult.data ?? []).filter((item) => scope.bureauProfileIds.includes(item.invited_by));
      if (own.length && !(await withoutTrashedClients(admin, own)).length) {
        return Response.json({ error: 'Bu e-posta çöp kutusundaki bir müvekkile ait. Müvekkili geri alın veya kalıcı silin.' }, { status: 409 });
      }
      return Response.json({ error: duplicateAccountOrInviteMessage }, { status: 409 });
    }

    const clientsTableProbe = await admin.from('clients').select('id').limit(1);
    const clientsTableMissing = clientsTableProbe.error?.code === '42P01';

    if (!clientsTableMissing) {
      const existingClientsResult = await admin
        .from('clients')
        .select('id, full_name, email, file_no, public_ref_code, profile_id')
        .ilike('email', normalizedEmail)
        .is('deleted_at', null)
        .limit(20);

      if (existingClientsResult.error) {
        return Response.json({ error: 'Müvekkil kaydı oluşturulamadı.' }, { status: 500 });
      }

      const existingClients = (existingClientsResult.data ?? []) as Array<{
        id: string;
        full_name: string;
        email: string | null;
        file_no: string | null;
        public_ref_code: string | null;
        profile_id?: string | null;
      }>;

      if (existingClients.length > 0) {
        const allowedExistingClientIds = await resolveAccessibleClientIds(admin, {
          clientIds: existingClients.map((item) => item.id),
          bureauId: scope.bureauId,
          bureauProfileIds: scope.bureauProfileIds,
        });
        const selectedClient = existingClients.find((item) => allowedExistingClientIds.has(item.id)) ?? null;

        if (!selectedClient) {
          return Response.json({ error: duplicateAccountOrInviteMessage }, { status: 409 });
        }

        if (selectedClient.profile_id) {
          return Response.json({ error: 'Bu e-posta kayıtlı bir müvekkilinize ait ve portal hesabı zaten açık.' }, { status: 409 });
        }

        clientId = selectedClient.id;
        clientPayload = selectedClient;
      } else {
        const atomicCreateResult = await admin.rpc('create_client_invite_atomic', {
          p_full_name: payload.fullName.trim(),
          p_email: normalizedEmail,
          p_phone: payload.phone?.trim() || null,
          p_tc_identity: payload.tcIdentity?.trim() || null,
          p_party_type: payload.partyType || null,
          p_file_no: payload.fileNo?.trim() || null,
          p_created_by: access.userId,
          p_invited_by: access.userId,
          p_username: payload.username?.trim().toLowerCase() || null,
          p_contact_name: payload.contactName?.trim() || null,
          p_expires_at: expiresAt,
          p_token: token,
        });

        if (atomicCreateResult.error) {
          const atomicErrorMessage = atomicCreateResult.error.message ?? '';
          const missingAtomicFn =
            atomicCreateResult.error.code === 'PGRST202'
            || (atomicCreateResult.error.code === '42883' && atomicErrorMessage.includes('create_client_invite_atomic'));

          if (!missingAtomicFn) {
            if (atomicCreateResult.error.code === '23505') {
              return Response.json({ error: duplicateAccountOrInviteMessage }, { status: 409 });
            }
            return Response.json({ error: 'Müvekkil kaydı oluşturulamadı.' }, { status: 500 });
          }
        } else {
          const atomicRows = (atomicCreateResult.data ?? []) as AtomicClientInviteRow[];
          const atomicRow = atomicRows[0];

          if (!atomicRow) {
            return Response.json({ error: 'Müvekkil kaydı oluşturulamadı.' }, { status: 500 });
          }

          clientId = atomicRow.client_id;
          clientPayload = {
            id: atomicRow.client_id,
            full_name: atomicRow.client_full_name,
            email: atomicRow.client_email,
            file_no: atomicRow.client_file_no,
            public_ref_code: atomicRow.client_public_ref_code,
          };
          invitePayload = {
            id: atomicRow.invite_id,
            email: atomicRow.invite_email,
            full_name: atomicRow.invite_full_name,
            username: atomicRow.invite_username,
            tc_identity: atomicRow.invite_tc_identity,
            contact_name: atomicRow.invite_contact_name,
            phone: atomicRow.invite_phone,
            party_type: atomicRow.invite_party_type,
            target_role: atomicRow.invite_target_role,
            expires_at: atomicRow.invite_expires_at,
            accepted_at: atomicRow.invite_accepted_at,
            created_at: atomicRow.invite_created_at,
          };
          usedAtomicCreate = true;
        }

        if (!usedAtomicCreate) {
          const clientInsert = await admin
            .from('clients')
            .insert({
              full_name: payload.fullName.trim(),
              email: normalizedEmail,
              phone: payload.phone?.trim() || null,
              tc_identity: payload.tcIdentity?.trim() || null,
              party_type: payload.partyType || null,
              file_no: payload.fileNo?.trim() || null,
              status: 'invited',
              created_by: access.userId,
            })
            .select('id, full_name, email, file_no, public_ref_code')
            .single();

          if (clientInsert.error || !clientInsert.data) {
            if (clientInsert.error?.code === '23505') {
              return Response.json({ error: duplicateAccountOrInviteMessage }, { status: 409 });
            }
            return Response.json({ error: 'Müvekkil kaydı oluşturulamadı.' }, { status: 500 });
          }

          clientId = clientInsert.data.id;
          createdClientId = clientInsert.data.id;
          clientPayload = clientInsert.data;
        }
      }
    }

    if (!invitePayload) {
      const inviteInsert = await admin
        .from('user_invites')
        .insert({
          email: normalizedEmail,
          full_name: payload.fullName.trim(),
          username: payload.username?.trim().toLowerCase() || null,
          tc_identity: payload.tcIdentity?.trim() || null,
          contact_name: payload.contactName?.trim() || null,
          phone: payload.phone?.trim() || null,
          party_type: payload.partyType || null,
          target_role: 'client',
          token,
          invited_by: access.userId,
          invited_client_id: clientId,
          expires_at: expiresAt,
        })
        .select('id, email, full_name, username, tc_identity, contact_name, phone, party_type, target_role, expires_at, accepted_at, created_at')
        .single();

      const inviteInsertResult =
        inviteInsert.error?.code === '42703'
          ? await admin
              .from('user_invites')
              .insert({
                email: normalizedEmail,
                target_role: 'client',
                token,
                invited_by: access.userId,
                expires_at: expiresAt,
              })
              .select('id, email, target_role, expires_at, accepted_at, created_at')
              .single()
          : inviteInsert;

      const data = inviteInsertResult.data as InviteInsertData | null;
      const error = inviteInsertResult.error;

      if (error || !data) {
        if (error?.code === '23505') {
          if (createdClientId) {
            await admin
              .from('clients')
              .update({
                status: 'inactive',
                deleted_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
              })
              .eq('id', createdClientId)
              .is('deleted_at', null);
          }
          return Response.json({ error: duplicateAccountOrInviteMessage }, { status: 409 });
        }
        if (createdClientId) {
          await admin
            .from('clients')
            .update({
              status: 'inactive',
              deleted_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            })
            .eq('id', createdClientId)
            .is('deleted_at', null);
        }
        return Response.json({ error: 'Müvekkil daveti oluşturulamadı.' }, { status: 500 });
      }

      invitePayload = data;
    }

    if (!invitePayload) {
      return Response.json({ error: 'Müvekkil daveti oluşturulamadı.' }, { status: 500 });
    }

    if (clientId && !usedAtomicCreate) {
      await admin
        .from('clients')
        .update({ source_invite_id: invitePayload.id })
        .eq('id', clientId);
    }

    await logDashboardAudit(access.supabase, {
      actorUserId: access.userId,
      action: 'client_invited',
      entityType: 'client',
      entityId: clientId,
      metadata: {
        inviteId: invitePayload.id,
        email: invitePayload.email,
      },
    });

    return Response.json({
      invite: {
        id: invitePayload.id,
        email: invitePayload.email,
        fullName: invitePayload.full_name ?? payload.fullName.trim(),
        username: invitePayload.username ?? payload.username?.trim().toLowerCase() ?? null,
        tcIdentity: null,
        contactName: invitePayload.contact_name ?? payload.contactName?.trim() ?? null,
        phone: invitePayload.phone ?? payload.phone?.trim() ?? null,
        partyType: invitePayload.party_type ?? payload.partyType ?? null,
        targetRole: invitePayload.target_role,
        expiresAt: invitePayload.expires_at,
        acceptedAt: invitePayload.accepted_at,
        createdAt: invitePayload.created_at,
      },
      client: clientPayload
        ? {
            id: clientPayload.id,
            fullName: clientPayload.full_name,
            email: clientPayload.email,
            fileNo: clientPayload.file_no,
            publicRefCode: clientPayload.public_ref_code,
          }
        : null,
      inviteUrl,
    });
  } catch (error) {
    console.error('client_invite_failed', error);
    return Response.json({ error: 'Müvekkil daveti oluşturulamadı.' }, { status: 500 });
  }
}

