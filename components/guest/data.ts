import { taskNeedsEvent } from '@/lib/dashboard/calendar-view';
import type { PetitionDetails } from '@/lib/dashboard/petition-details';
import type { SavedSummary } from '@/lib/dashboard/case-summary';
import type { DocumentFacts } from '@/lib/dashboard/document-facts';
import { todayKey, istanbulDate } from '@/lib/date';
import { searchText } from '@/lib/dashboard/search-text';
import { holidaysBetween } from '@/lib/deadlines/holidays';
import { addBusinessDays, format } from 'date-fns';
import type { DashboardCaseItem, DashboardCasesQueryParams, DashboardCasesResult } from '@/lib/queries';

type FileRow = DashboardCaseItem & {
 documentDate?:string|null;kind?:string|null;
 documents?:Array<{id:string;document:string;note:string;documentDate?:string|null;kind?:string|null;found?:DocumentFacts;size?:number;addedAt?:string}>;
 summary?:SavedSummary;
 lawyer?:string;tags?:string[];details?:{partyType?:'plaintiff'|'defendant'|'consultant';email?:string;phone?:string;contactName?:string;fullName?:string};
 petitionDetails?: PetitionDetails;
 caseCode?: string; clientIds: string[]; document: string; note: string };
type Person = { id: string; fullName: string; fileNo: string; updatedAt: string };
type Entry = {
  id: string;
  caseId: string;
  title: string;
  when: string;
  undated?: boolean;
  workflowStatus?: string;
  description?: string;
  assignedTo?: string | null;
  source: 'task_deadline' | 'timeline_event';
  eventKind: 'deadline' | 'hearing' | 'service' | 'delivery' | 'reminder';
  status: string;
  priority: string;
  taskType?: string;
  deadlineType?: string;
  riskLevel?: string;
  confidentiality?: string;
};
export type Sample = {
  sequence?: number;
  /** Görevlerin elle verilen sırası. */
  taskOrder?: string[];
  cases: FileRow[];
  clients: Person[];
  events: Entry[];
  notes: { caseId: string; message: string; createdAt: string; id: string }[];
  /** Noblerai'den Belgeler'e aktarılan, henüz dosyaya eklenmemiş taslaklar. */
};
// Örnek dosyaların evrakı: ad, kaç gün önce, metin. Kişiler ve olaylar kurgudur.
const PAPERS: Array<Array<[string, number, string]>> = [
  [
    ['Tasarım sözleşmesi', 212, 'Taraflar üç çizimin teslimi ve bedelin iki taksitte ödenmesi konusunda anlaştı.'],
    ['Ödeme ihtarnamesi', 96, 'Son taksitin yedi gün içinde ödenmesi istendi.'],
    ['Dava dilekçesi', 61, 'Teslim edilen üç çizimin kalan bedelinin tahsili istendi.'],
    ['Tensip zaptı', 54, 'Dilekçenin davalıya tebliğine ve ön inceleme duruşması için gün verilmesine karar verildi.'],
    ['Cevap dilekçesi', 33, 'Davalı, çizimlerden birinin geç teslim edildiğini ileri sürdü.'],
  ],
  [
    ['İhtarname', 74, 'Kapak görselinin dijital sürümde kullanılmasına son verilmesi istendi.'],
    ['Dava dilekçesi tebligatı', 40, 'Dava dilekçesi davalı yayınevine tebliğ edildi.'],
    ['Cevap dilekçesi', 27, 'Dijital kullanımın lisans kapsamında olduğu savunuldu.'],
  ],
  [
    ['Kira sözleşmesi', 410, 'Atölye beş yıl süreyle kiralandı.'],
    ['Dava dilekçesi', 88, 'Çatı onarım bedelinin kiraya verenden alınması istendi.'],
    ['Bilirkişi raporu', 30, 'Su sızıntısının çatı kaplamasından kaynaklandığı belirtildi.'],
    ['Bilirkişi raporuna beyan dilekçesi', 16, 'Rapordaki onarım kalemlerine ilişkin beyan sunuldu.'],
  ],
  [
    ['İş sözleşmesi', 640, 'Çalışma düzeni haftalık vardiya olarak belirlendi.'],
    ['Arabuluculuk son tutanağı', 70, 'Taraflar anlaşamadı.'],
    ['Dava dilekçesi', 52, 'Ödenmediği ileri sürülen işçilik alacakları istendi.'],
  ],
];
const staff = { id: 'staff', fullName: 'Deniz Örnek', role: 'lawyer', isCurrentUser: true };
const team = [staff, { id: 'staff-2', fullName: 'Selin Örnek', role: 'assistant', isCurrentUser: false }];
const date = () => new Date().toISOString();
const uid = () => crypto.randomUUID();

export function sample(): Sample {
  const now = new Date(todayKey()+'T12:00:00');
  // Dosyalar farklı günlerde güncellenmiş görünür; duruşma ve görev tarihleri bundan etkilenmez.
  const updated=[0,3,12,25].map(days=>new Date(Date.now()-days*86400000).toISOString());
  const data: Sample = { cases: [], clients: [], events: [], notes: [] };
  [
    [
      'Mavi Kıyı Tasarım',
      'Tasarım bedelinin tahsili',
      'Teslim tutanağını incele',
      'Teslim tutanağı',
      'Üç çizim teslim edildi. Son ödeme henüz yapılmadı.',
    ],
    [
      'Bulut Adası Yayınları',
      'Kitap kapağı lisans uyuşmazlığı',
      'Lisans kapsamını karşılaştır',
      'Lisans sözleşmesi',
      'Kapak görseli yalnızca basılı sürüm için lisanslandı.',
    ],
    [
      'Mor Yelken Atölyesi',
      'Atölye kira uyuşmazlığı',
      'Onarım giderlerini listele',
      'Keşif notu',
      'Atölyenin çatısında su sızıntısı görüldü. Onarım bedeli uyuşmazlık konusu.',
    ],
    [
      'İpek Örnek',
      'İş sözleşmesinden doğan alacak',
      'Çalışma çizelgesini hazırla',
      'Çalışma çizelgesi',
      'Vardiya kayıtları dosyaya eklendi.',
    ],
  ].forEach(([fullName, title, task, document, note], i) => {
    const [tag, partyType, contactName, mail] = (
      [
        ['Alacak', 'plaintiff', 'Ada Örnek', 'mavi.kiyi'],
        ['Fikrî haklar', 'defendant', 'Umut Örnek', 'bulut.adasi'],
        ['Kira', 'plaintiff', 'Derya Örnek', 'mor.yelken'],
        ['İş hukuku', 'plaintiff', 'Ekin Örnek', 'ipek.ornek'],
      ] as const
    )[i];
    const dayAgo = (days: number) => todayKey(new Date(Date.now() - days * 86400000));
    const id = 'D-' + (101 + i),
      clientId = 'M-' + (101 + i),
      fileNo = now.getFullYear() + '/' + (104 + i);
    data.clients.push({ id: clientId, fullName, fileNo, updatedAt: updated[i] });
    data.cases.push({
      id,
      title,
      clientName: fullName,
      clientIds: [clientId],
      document,
      note,
      documentDate: dayAgo([148, 180, 121, 45][i]),
      documents: PAPERS[i].map(([name, days, text], n) => ({ id: id + '-b' + (n + 1), document: name, note: text, documentDate: dayAgo(days) })),
      status: i % 2 ? 'open' : 'in_progress',
      fileNo,
      lawyer: staff.fullName,
      tags: [tag],
      details: { partyType, fullName, contactName, phone: '0555 000 00 0' + (i + 1), email: mail + '@example.com' },
      updatedAt: updated[i],
      lastTaskAt: updated[i],
      lastNoteAt: null,
    });
    // Çizelge duruşmaya yetişmeli; diğer görevlerin süresi genel son tarihtir.
    const work = [
      { taskType: 'follow_up', deadlineType: 'due_date', assignedTo: team[0].id },
      { taskType: 'contract_review', deadlineType: 'due_date', assignedTo: team[1].id },
      { taskType: 'follow_up', deadlineType: 'due_date', assignedTo: team[1].id },
      { taskType: 'hearing_preparation', deadlineType: 'hearing_date', assignedTo: team[0].id },
    ][i];
    const beforeHearing = work.deadlineType === 'hearing_date';
    for (const hearing of [true, false])
      data.events.push({
        id: id + (hearing ? '-h' : '-t'),
        caseId: id,
        title: hearing ? ['Ön inceleme duruşması','Lisans uyuşmazlığı duruşması','Kira uyuşmazlığı duruşması','İşçilik alacağı duruşması'][i] : task,
        when:
          format(addBusinessDays(now, i + (hearing || beforeHearing ? 0 : 1)), "yyyy-MM-dd'T'") + (hearing ? ['10:30','14:00','09:30','11:00'][i]+':00+03:00' : beforeHearing ? '09:00:00+03:00' : '15:00:00+03:00'),
        eventKind: hearing ? 'hearing' : 'deadline',
        source: hearing ? 'timeline_event' : 'task_deadline',
        status: 'open',
        priority: i ? 'normal' : 'high',
        ...(!hearing && work),
      });
  });
  return data;
}

const codeOf = (f: FileRow) => f.caseCode || (/^D-\d+$/.test(f.id) ? f.id : 'D-' + f.id.slice(-6).toUpperCase());

export function guestSource(data: Sample, save: () => void | boolean) {
  const files = () =>
    data.cases.map((f) => {
      const clients = data.clients
        .filter((c) => f.clientIds.includes(c.id))
        .map((c) => ({ ...c, publicRefCode: c.id, relationRefCode: c.id }));
      const caseCode = codeOf(f);
      return { ...f, caseCode, fileNo: f.fileNo === 'Örnek' ? '' : f.fileNo, clients, clientName: clients.map((c) => c.fullName).join(', ') || f.clientName };
    });
  async function list(params: DashboardCasesQueryParams = {}): Promise<DashboardCasesResult> {
    const { page = 1, pageSize = 20, quickView, statusFilter, sortBy } = params;
    const all = files(),
      count = (s: string) => all.filter((f) => f.status === s).length;
    const rows = all.filter(
      (f) =>
        (!statusFilter || statusFilter === 'all' || f.status === statusFilter) &&
        (!quickView ||
          quickView === 'all' ||
          (quickView === 'active'
            ? ['in_progress', 'open'].includes(f.status)
            : quickView === 'updated_this_week'
              ? Date.now() - Date.parse(f.updatedAt) < 604800000
              : quickView === 'high_risk'
                ? ['in_progress', 'open'].includes(f.status) && Date.now() - Date.parse(f.updatedAt) > 864000000
                : f.status === quickView)) &&
        searchText([f.title, f.caseCode, f.fileNo, f.clientName, f.id].join(' ')).includes(searchText(params.query?.trim() ?? '')),
    );
    rows.sort((a, b) =>
      sortBy === 'title_asc'
        ? a.title.localeCompare(b.title, 'tr')
        : (sortBy === 'updated_asc' ? 1 : -1) * a.updatedAt.localeCompare(b.updatedAt) || a.caseCode.localeCompare(b.caseCode,'tr',{numeric:true}),
    );
    return {
      items: rows.slice((page - 1) * pageSize, page * pageSize),
      pagination: { page, pageSize, total: rows.length, totalPages: Math.max(1, Math.ceil(rows.length / pageSize)) },
      stats: {
        total: all.length,
        open: count('open'),
        closed: count('closed'),
        archived: count('archived'),
        inProgress: count('in_progress'),
      },
    };
  }
  const events = () =>
    data.events.map((e) => {
      const f = data.cases.find((f) => f.id === e.caseId);
      const day = todayKey(e.when),
        today = todayKey();
      // Üye takviminde olduğu gibi yalnız görevlerin sorumlusu vardır; sorumlusu yazılmamış eski görevler oturum sahibinindir.
      const assignee = e.source === 'task_deadline' ? team.find((m) => m.id === (e.assignedTo === undefined ? staff.id : e.assignedTo)) : undefined;
      return {
        ...e,
        sourceId: e.id,
        caseTitle: f?.title ?? '',
        caseFileNo: f?.fileNo,
        caseCode: f && codeOf(f),
        when: istanbulDate(e.when).toISOString(),
        dueAt: e.undated?null:istanbulDate(e.when).toISOString(),
        taskStatus: e.status,
        workflowStatus: e.workflowStatus || (e.status === 'done' ? 'completed' : e.status === 'in_progress' ? 'prepared' : 'planned'),
        assignedName: assignee?.fullName ?? null,
        assigneeName: assignee?.fullName ?? null,
        assigneeId: assignee?.id ?? null,
        assignedTo: assignee?.id ?? null,
        canEdit: true,
        canDelete: true,
        createdAt: date(),
        updatedAt: date(),
        temporalStatus: day === today ? 'today' : day < today ? 'overdue' : 'upcoming',
        // Görev alanları duruşma ve toplantıda boş kalır; yoksa "Takip" süzgeci duruşmaları da getirir.
        deadlineType: e.deadlineType || (e.source === 'task_deadline' ? 'due_date' : null),
        taskType: e.taskType || (e.source === 'task_deadline' ? 'follow_up' : null),
        riskLevel: e.riskLevel || (e.source === 'task_deadline' ? 'medium' : null),
        confidentiality: e.confidentiality || (e.source === 'task_deadline' ? 'team' : null),
      };
    });
  // This adapter deliberately has no network fallback, including for unknown mutations.
  async function request(path: string, init?: RequestInit) {
    const url = new URL(path, 'https://guest.invalid'),
      route = url.pathname.replace(/^\/api\/dashboard/, '');
    const q = url.searchParams,
      method = init?.method || 'GET',
      body = JSON.parse(String(init?.body || '{}'));
    const json = (value: unknown) => Response.json(value);
    const changed = (value: unknown = {}) => {
      save();
      return json(value);
    };
    const matches = (name: string, value: string | null) => !q.get(name) || q.get(name) === value;
    if (method === 'GET') {
      if (route === '/api/office/team/members') return json({ members: team });
      if (route === '/cases/create') return json({ clients: data.clients, lawyers: [staff] });
      if (route === '/calendar/holidays') return json({ items: holidaysBetween(q.get('from') || '', q.get('to') || '9999') });
      if (route === '/clients/drafts') return json({ items: [], drafts: [] });
      if (route === '/clients') {
        const clients = data.clients.map((c) => {
          const related = data.cases.filter((f) => f.clientIds.includes(c.id));
          return {
            ...c,
            publicRefCode: c.id,
            clientId: c.id,
            status: 'active',
            type: 'client',
            caseCount: related.length,
            openCaseCount: related.filter((f) => ['open', 'in_progress'].includes(f.status)).length,
          };
        });
        return json({
          clients,
          activeCaseCount: files().filter((f) => f.clientIds.length && ['open', 'in_progress'].includes(f.status)).length,
          invites: [],
          directory: clients.filter((c) => searchText(c.fullName).includes(searchText(q.get('query') || ''))),
        });
      }
      if (route.startsWith('/clients/') && route.endsWith('/cases'))
        return json({ items: files().filter((f) => f.clientIds.includes(route.split('/')[2])).map((f) => ({ ...f, publicRefCode: f.caseCode })) });
      if (route === '/cases/notes') return json({ notes: data.notes.filter((n) => matches('caseId', n.caseId)).map(n=>({...n,created_at:n.createdAt})) });
      if (route === '/cases/documents')
        return json({
          items: data.cases
            .filter((f) => matches('caseId', f.id) && f.document)
            .map((f) => ({ id: f.id, publicRefCode: f.id, fileName: f.document })),
        });
      if (route === '/tasks') return json({ items: events().filter((e) => e.source === 'task_deadline') });
      if (route === '/calendar') {
        const inScope = events().filter((e) => {
          if(e.undated)return false;
          // Üye takvimindeki gibi biten görev yalnız "Tamamlandı" filtresinde görünür.
          if (e.source === 'task_deadline' && e.status === 'done' && q.get('status') !== 'completed') return false;
          const day = todayKey(e.when);
          return (
            day >= (q.get('from') || '') &&
            day <= (q.get('to') || '9999') &&
            matches('caseId', e.caseId) &&
            matches('taskType', e.taskType) &&
            matches('deadlineType', e.deadlineType) &&
            matches('riskLevel', e.riskLevel) &&
            matches('confidentiality', e.confidentiality)
          );
        });
        const items = inScope.filter(
          (e) =>
            matches('eventType', e.eventKind) &&
            matches('status', e.workflowStatus) &&
            matches('assigneeId', e.assigneeId) &&
            searchText([e.title, e.caseTitle, e.caseFileNo, e.caseCode, e.assigneeName].join(' ')).includes(searchText(q.get('q')?.trim() || '')),
        );
        const count = (s: string) => items.filter((e) => e.temporalStatus === s).length;
        return json({
          items,
          cases: files(),
          range: { from: q.get('from'), to: q.get('to') },
          // Sorumlu seçiliyken de iki kişinin yükü görünür; sayım üye API'sindeki gibi görev üzerindendir.
          assignees: team.map((m) => ({ ...m, itemCount: inScope.filter((e) => e.assigneeId === m.id).length })),
          summary: {
            total: items.length,
            overdue: count('overdue'),
            today: count('today'),
            upcoming: count('upcoming'),
          },
        });
      }
    }
    if (route === '/clients' && method === 'POST') {
      const code = 1 + Math.max(100, ...data.clients.map((c) => Number(/^M-(\d+)$/.exec(c.id)?.[1]) || 0));
      data.clients.unshift({ id: 'M-' + code, fullName: body.fullName, fileNo: body.fileNo || '', updatedAt: date() });
      return changed();
    }
    if (route === '/cases/create' && method === 'POST') {
      data.sequence=1+Math.max(100,data.sequence||0,...files().map(row=>Number(row.caseCode.slice(2))||0));
      const code='D-'+data.sequence;
      const f: FileRow = {
        id:code,caseCode:code,lawyer:body.lawyerId===staff.id?staff.fullName:undefined,tags:body.tags,details:body.clientDetails,petitionDetails:body.petitionDetails,
        title: body.title,
        clientIds: body.clientIds || [],
        clientName: body.clientDetails?.fullName || '',
        fileNo: body.fileNo || body.clientDetails?.fileNo || '',
        status: body.status || 'open',
        updatedAt: date(),
        lastTaskAt: null,
        lastNoteAt: null,
        document: '',
        note: '',
      };
      data.cases.unshift(f);
      return changed({ case: f });
    }
    if (route === '/cases/status') {
      for (const f of data.cases)
        if (body.caseIds.includes(f.id)) {
          f.status = body.status;
          f.updatedAt = date();
        }
      return changed();
    }
    if (route === '/cases/notes' && method === 'POST') {
      data.notes.unshift({ id: uid(), message: body.message, caseId: body.caseId, createdAt: date() });
      const file = data.cases.find((f) => f.id === body.caseId);
      if (file) file.lastNoteAt = file.updatedAt = date();
      return changed();
    }
    if (route === '/calendar' && method !== 'POST') {
      const e = data.events.find((e) => e.id === body.itemId);
      if (e && method === 'PATCH') {
        Object.assign(e, body);
        if (body.scheduledAt) Object.assign(e, { when: body.scheduledAt, undated: false });
        if (body.scheduledAt === null) e.undated = true;
      }
      if (e && method === 'DELETE') {
        if(e.source==='task_deadline') e.undated=true;
        else data.events = data.events.filter((item) => item !== e);
      }
      const file = e && data.cases.find((f) => f.id === e.caseId);
      if (file) file.updatedAt = date();
      if (e) return changed();
    }
    if (method === 'POST' && ['/cases/tasks', '/cases/tasks/bulk', '/calendar'].includes(route)) {
      for (const caseId of body.caseIds || [body.caseId]) {
        const entry = {
          ...body,
          id: uid(),
          caseId,
          undated:!body.scheduledAt&&!body.dueAt,
          when: body.scheduledAt || body.dueAt || date(),
          priority: body.priority || 'normal',
          status: 'open',
        };
        if (route === '/calendar' && (!body.createTask || taskNeedsEvent(body.eventKind))) 
          data.events.push({ ...entry, source: 'timeline_event', ...(body.createTask && { assignedTo: undefined, taskType: undefined, deadlineType: undefined, riskLevel: undefined, confidentiality: undefined }) });
        if (route !== '/calendar' || body.createTask)
          data.events.push({ ...entry, id: uid(), source: 'task_deadline', eventKind: 'deadline' });
        const file = data.cases.find((f) => f.id === caseId);
        if (file) file.lastTaskAt = file.updatedAt = date();
      }
      return changed();
    }
    return Response.json({ error: 'Bu işlem misafir oturumunda kapalıdır.' }, { status: 403 });
  }
  return { request, list, files, events, data, save };
}
