import { todayKey, istanbulDate } from '@/lib/date';
import { addBusinessDays, format } from 'date-fns';
import type { DashboardCaseItem, DashboardCasesQueryParams, DashboardCasesResult } from '@/lib/queries';

type FileRow = DashboardCaseItem & {
 documents?:Array<{id:string;document:string;note:string}>;
 lawyer?:string;tags?:string[];details?:{partyType?:'plaintiff'|'defendant'|'consultant';email?:string;phone?:string;contactName?:string;fullName?:string};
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
  cases: FileRow[];
  clients: Person[];
  events: Entry[];
  notes: { caseId: string; message: string; createdAt: string; id: string }[];
};
const lower = (s: string) => s.normalize('NFC').toLocaleLowerCase('tr');
const staff = { id: 'staff', fullName: 'Deniz Örnek', role: 'lawyer', isCurrentUser: true };
const date = () => new Date().toISOString();
const uid = () => crypto.randomUUID();

export function sample(): Sample {
  const now = new Date(todayKey()+'T12:00:00');
  const seedTime=date();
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
    const id = 'D-' + (101 + i),
      clientId = 'M-' + (101 + i),
      fileNo = now.getFullYear() + '/' + (104 + i);
    data.clients.push({ id: clientId, fullName, fileNo, updatedAt: date() });
    data.cases.push({
      id,
      title,
      clientName: fullName,
      clientIds: [clientId],
      document,
      note,
      status: i % 2 ? 'open' : 'in_progress',
      fileNo,
      lawyer: staff.fullName,
      tags: [tag],
      details: { partyType, fullName, contactName, phone: '0555 000 00 0' + (i + 1), email: mail + '@example.com' },
      updatedAt: seedTime,
      lastTaskAt: null,
      lastNoteAt: null,
    });
    for (const hearing of [true, false])
      data.events.push({
        id: id + (hearing ? '-h' : '-t'),
        caseId: id,
        title: hearing ? ['Ön inceleme duruşması','Lisans uyuşmazlığı duruşması','Kira uyuşmazlığı duruşması','İşçilik alacağı duruşması'][i] : task,
        when:
          format(addBusinessDays(now, i + (hearing ? 0 : 1)), "yyyy-MM-dd'T'") + (hearing ? ['10:30','14:00','09:30','11:00'][i]+':00+03:00' : '15:00:00+03:00'),
        eventKind: hearing ? 'hearing' : 'deadline',
        source: hearing ? 'timeline_event' : 'task_deadline',
        status: 'open',
        priority: i ? 'normal' : 'high',
      });
  });
  return data;
}

export function guestSource(data: Sample, save: () => void | boolean) {
  const files = () =>
    data.cases.map((f) => {
      const clients = data.clients
        .filter((c) => f.clientIds.includes(c.id))
        .map((c) => ({ ...c, publicRefCode: c.id, relationRefCode: c.id }));
      const caseCode = f.caseCode || (/^D-\d+$/.test(f.id) ? f.id : 'D-' + f.id.slice(-6).toUpperCase());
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
                ? Date.now() - Date.parse(f.updatedAt) > 864000000
                : f.status === quickView)) &&
        lower([f.title, f.caseCode, f.fileNo, f.clientName, f.id].join(' ')).includes(lower(params.query?.trim() ?? '')),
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
      return {
        ...e,
        sourceId: e.id,
        caseTitle: f?.title ?? '',
        caseFileNo: f?.fileNo,
        when: istanbulDate(e.when).toISOString(),
        dueAt: e.undated?null:istanbulDate(e.when).toISOString(),
        taskStatus: e.status,
        workflowStatus: e.workflowStatus || (e.status === 'done' ? 'completed' : e.status === 'in_progress' ? 'prepared' : 'planned'),
        assignedName: staff.fullName,
        assigneeName: staff.fullName,
        assigneeId: staff.id,
        assignedTo: staff.id,
        canEdit: true,
        canDelete: true,
        createdAt: date(),
        updatedAt: date(),
        temporalStatus: day === today ? 'today' : day < today ? 'overdue' : 'upcoming',
        deadlineType: e.deadlineType || 'due_date',
        taskType: e.taskType || 'follow_up',
        riskLevel: e.riskLevel || 'medium',
        confidentiality: e.confidentiality || 'team',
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
    const matches = (name: string, value: string) => !q.get(name) || q.get(name) === value;
    if (method === 'GET') {
      if (route === '/api/office/team/members') return json({ members: [staff] });
      if (route === '/cases/create') return json({ clients: data.clients, lawyers: [staff] });
      if (route === '/calendar/holidays') return fetch('/api/dashboard/calendar/holidays'+url.search);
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
          invites: [],
          directory: clients.filter((c) => lower(c.fullName).includes(lower(q.get('query') || ''))),
        });
      }
      if (route.startsWith('/clients/') && route.endsWith('/cases'))
        return json({ items: files().filter((f) => f.clientIds.includes(route.split('/')[2])) });
      if (route === '/cases/notes') return json({ notes: data.notes.filter((n) => matches('caseId', n.caseId)).map(n=>({...n,created_at:n.createdAt})) });
      if (route === '/cases/documents')
        return json({
          items: data.cases
            .filter((f) => matches('caseId', f.id) && f.document)
            .map((f) => ({ id: f.id, publicRefCode: f.id, fileName: f.document })),
        });
      if (route === '/tasks') return json({ items: events().filter((e) => e.source === 'task_deadline') });
      if (route === '/calendar') {
        const items = events().filter((e) => {
          if(e.undated)return false;
          const day = todayKey(e.when);
          return (
            day >= (q.get('from') || '') &&
            day <= (q.get('to') || '9999') &&
            matches('caseId', e.caseId) &&
            matches('eventType', e.eventKind) &&
            matches('status', e.workflowStatus) &&
            matches('assigneeId', e.assigneeId) &&
            matches('taskType', e.taskType) &&
            matches('deadlineType', e.deadlineType) &&
            matches('riskLevel', e.riskLevel) &&
            matches('confidentiality', e.confidentiality) &&
            lower(e.title + ' ' + e.caseTitle).includes(lower(q.get('q') || ''))
          );
        });
        const count = (s: string) => items.filter((e) => e.temporalStatus === s).length;
        return json({
          items,
          cases: files(),
          range: { from: q.get('from'), to: q.get('to') },
          assignees: [{ ...staff, itemCount: items.length }],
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
      data.clients.unshift({ id: uid(), fullName: body.fullName, fileNo: body.fileNo || '', updatedAt: date() });
      return changed();
    }
    if (route === '/cases/create' && method === 'POST') {
      data.sequence=1+Math.max(100,data.sequence||0,...files().map(row=>Number(row.caseCode.slice(2))||0));
      const code='D-'+data.sequence;
      const f: FileRow = {
        id:code,caseCode:code,lawyer:body.lawyerId===staff.id?staff.fullName:undefined,tags:body.tags,details:body.clientDetails,
        title: body.title,
        clientIds: body.clientIds || [],
        clientName: body.clientDetails?.fullName || '',
        fileNo: body.clientDetails?.fileNo || '',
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
      if (file) file.lastNoteAt = date();
      return changed();
    }
    if (route === '/calendar' && method !== 'POST') {
      const e = data.events.find((e) => e.id === body.itemId);
      if (e && method === 'PATCH') Object.assign(e, body, { when: body.scheduledAt });
      if (e && method === 'DELETE') {
        if(e.source==='task_deadline') e.undated=true;
        else data.events = data.events.filter((item) => item !== e);
      }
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
        if (route === '/calendar') data.events.push({ ...entry, source: 'timeline_event' });
        if (route !== '/calendar' || body.createTask)
          data.events.push({ ...entry, id: uid(), source: 'task_deadline', eventKind: 'deadline' });
        const file = data.cases.find((f) => f.id === caseId);
        if (file) file.lastTaskAt = date();
      }
      return changed();
    }
    return Response.json({ error: 'Bu işlem misafir oturumunda kapalıdır.' }, { status: 403 });
  }
  return { request, list, files, events, data, save };
}
