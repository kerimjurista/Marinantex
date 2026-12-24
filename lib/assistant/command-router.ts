import type { AssistantActionPlan } from '@/types/assistant';

interface ResolveCommandInput {
  message: string;
  userName?: string | null;
}

interface RouteCommand {
  id: string;
  phrase: string;
  route: string;
  label: string;
}

interface ToolCommand {
  id: string;
  phrase: string;
  toolName: string;
  label: string;
  requiresQuery?: boolean;
  queryFallback?: string;
}

const ROUTE_COMMANDS: RouteCommand[] = [
  { id: 'route_mail_page', phrase: 'mail sayfasini ac', route: '/dashboard/mail', label: 'Mail' },
  { id: 'route_mail_open', phrase: 'maili ac', route: '/dashboard/mail', label: 'Mail' },
  { id: 'route_inbox_open', phrase: 'gelen kutusunu ac', route: '/dashboard/mail', label: 'Mail' },
  { id: 'route_dashboard_open', phrase: 'dashboard ac', route: '/dashboard', label: 'Dashboard' },
  { id: 'route_panel_open', phrase: 'ana paneli ac', route: '/dashboard', label: 'Dashboard' },
  { id: 'route_tasks_open', phrase: 'gorevlerimi ac', route: '/dashboard/tasks', label: 'Görevler' },
  { id: 'route_tasks_page', phrase: 'gorev sayfasini ac', route: '/dashboard/tasks', label: 'Görevler' },
  { id: 'route_calendar_open', phrase: 'takvimi ac', route: '/dashboard/calendar', label: 'Takvim' },
  { id: 'route_calendar_page', phrase: 'takvim sayfasini ac', route: '/dashboard/calendar', label: 'Takvim' },
  { id: 'route_cases_open', phrase: 'davalari ac', route: '/dashboard/cases', label: 'Davalar' },
  { id: 'route_case_page', phrase: 'dava sayfasini ac', route: '/dashboard/cases', label: 'Davalar' },
  { id: 'route_clients_open', phrase: 'muvekkilleri ac', route: '/dashboard/clients', label: 'Müvekkiller' },
  { id: 'route_client_page', phrase: 'muvekkil sayfasini ac', route: '/dashboard/clients', label: 'Müvekkiller' },
  { id: 'route_news_open', phrase: 'haberleri ac', route: '/dashboard/news', label: 'Haberler' },
  { id: 'route_news_page', phrase: 'haber sayfasini ac', route: '/dashboard/news', label: 'Haberler' },
  { id: 'route_profile_open', phrase: 'profilimi ac', route: '/dashboard/profile', label: 'Profil' },
  { id: 'route_settings_open', phrase: 'ayarlari ac', route: '/dashboard/settings', label: 'Ayarlar' },
  { id: 'route_office_open', phrase: 'ofis sayfasini ac', route: '/office', label: 'Ofis' },
  { id: 'route_hukukai_open', phrase: 'hukuk ai sayfasini ac', route: '/tools/hukuk-ai', label: 'Hukuk-AI' },
  { id: 'route_hukukai_short', phrase: 'hukuk ai ac', route: '/tools/hukuk-ai', label: 'Hukuk-AI' },
  { id: 'route_noblerai_open', phrase: 'noblerai sayfasini ac', route: '/tools/hukuk-ai', label: 'Noblerai' },
  { id: 'route_noblerai_short', phrase: 'noblerai ac', route: '/tools/hukuk-ai', label: 'Noblerai' },
  { id: 'route_case_law_open', phrase: 'ictihat arama ac', route: '/tools/kaynak-ictihat-arama', label: 'İçtihat Arama' },
  { id: 'route_case_law_full', phrase: 'kaynak ictihat arama ac', route: '/tools/kaynak-ictihat-arama', label: 'İçtihat Arama' },
  { id: 'route_petition_open', phrase: 'dilekce sihirbazini ac', route: '/tools/dilekce-sihirbazi', label: 'Dilekçe Sihirbazı' },
  { id: 'route_deadline_open', phrase: 'sure hesaplayiciyi ac', route: '/tools/sure-hesaplayici', label: 'Süre Hesaplayıcı' },
  { id: 'route_calc_execution', phrase: 'icra hesaplama ac', route: '/tools/calculator/execution', label: 'İcra Hesaplama' },
  { id: 'route_calc_interest', phrase: 'faiz hesaplama ac', route: '/tools/calculator/interest', label: 'Faiz Hesaplama' },
  { id: 'route_calc_smm', phrase: 'smm hesaplama ac', route: '/tools/calculator/smm', label: 'SMM Hesaplama' },
  { id: 'route_time_billing_open', phrase: 'time billing ac', route: '/dashboard/time-billing', label: 'Çalışma ve Tahsilat' },
  { id: 'route_time_billing_tr', phrase: 'zaman faturalandirmayi ac', route: '/dashboard/time-billing', label: 'Çalışma ve Tahsilat' },
  { id: 'route_lounge_open', phrase: 'lounge ac', route: '/dashboard/lounge', label: 'Lounge' },
  { id: 'route_social_open', phrase: 'sosyal akisi ac', route: '/social', label: 'Sosyal Akış' },
  { id: 'route_messages_open', phrase: 'mesajlari ac', route: '/messages', label: 'Mesajlar' },
  { id: 'route_portal_open', phrase: 'portali ac', route: '/portal', label: 'Portal' },
  { id: 'route_editor_open', phrase: 'editoru ac', route: '/tools/udf', label: 'UDF Editörü' },
  { id: 'route_documents_open', phrase: 'belge merkezini ac', route: '/tools/udf', label: 'Belge Merkezi' },
  { id: 'route_invites_open', phrase: 'davetleri ac', route: '/dashboard/invites', label: 'Davetler' },
  { id: 'route_corpus_open', phrase: 'corpus ac', route: '/dashboard/corpus', label: 'Corpus' },
];

const TOOL_COMMANDS: ToolCommand[] = [
  { id: 'tool_today_summary', phrase: 'bugunu ozetle', toolName: 'office.summary', label: 'Bugün Özeti' },
  { id: 'tool_office_summary', phrase: 'ofisi ozetle', toolName: 'office.summary', label: 'Ofis Özeti' },
  { id: 'tool_mail_summary', phrase: 'mailleri ozetle', toolName: 'mail.summary', label: 'Mail Özeti' },
  { id: 'tool_meetings_show', phrase: 'toplantilarimi goster', toolName: 'calendar.show', label: 'Toplantılar' },
  { id: 'tool_meetings_extract', phrase: 'toplantilarimdan gorev cikar', toolName: 'calendar.extract_tasks', label: 'Toplantıdan Görev Çıkar' },
  { id: 'tool_task_create', phrase: 'yeni gorev olustur', toolName: 'tasks.create', label: 'Yeni Görev' },
  { id: 'tool_task_add', phrase: 'gorev ekle', toolName: 'tasks.create', label: 'Yeni Görev' },
  { id: 'tool_task_complete', phrase: 'gorevi tamamla', toolName: 'tasks.complete', label: 'Görev Tamamla', requiresQuery: true },
  { id: 'tool_task_start', phrase: 'gorevi baslat', toolName: 'tasks.start', label: 'Görev Başlat', requiresQuery: true },
  { id: 'tool_task_block', phrase: 'gorevi engelle', toolName: 'tasks.block', label: 'Görev Engelle', requiresQuery: true },
  { id: 'tool_task_reopen', phrase: 'gorevi yeniden ac', toolName: 'tasks.reopen', label: 'Görev Yeniden Aç', requiresQuery: true },
  { id: 'tool_task_delete', phrase: 'gorevi sil', toolName: 'tasks.delete', label: 'Görev Sil', requiresQuery: true },
  { id: 'tool_task_today', phrase: 'bugunku gorevleri goster', toolName: 'tasks.today', label: 'Bugünkü Görevler' },
  { id: 'tool_task_upcoming', phrase: 'yaklasan gorevleri goster', toolName: 'tasks.upcoming', label: 'Yaklaşan Görevler' },
  { id: 'tool_task_upcoming_2', phrase: 'yaklasan gorevlerimi goster', toolName: 'tasks.upcoming', label: 'Yaklaşan Görevler' },
  { id: 'tool_task_upcoming_3', phrase: 'yaklasan isleri goster', toolName: 'tasks.upcoming', label: 'Yaklaşan Görevler' },
  { id: 'tool_task_summary_a', phrase: 'gorevi ozetle', toolName: 'office.summary', label: 'Görev Özeti' },
  { id: 'tool_task_summary_b', phrase: 'gorevleri ozetle', toolName: 'office.summary', label: 'Görev Özeti' },
  { id: 'tool_task_priority', phrase: 'oncelikli gorevleri goster', toolName: 'tasks.priority', label: 'Öncelikli Görevler' },
  { id: 'tool_task_priority_2', phrase: 'onemli gorevleri listele', toolName: 'tasks.priority', label: 'Öncelikli Görevler' },
  { id: 'tool_task_overdue_a', phrase: 'geciken isleri listele', toolName: 'tasks.overdue', label: 'Geciken İşler' },
  { id: 'tool_task_overdue_b', phrase: 'gecikmis isleri listele', toolName: 'tasks.overdue', label: 'Geciken İşler' },
  { id: 'tool_task_reschedule', phrase: 'gorevi yeniden planla', toolName: 'tasks.reschedule', label: 'Görevi Yeniden Planla', requiresQuery: true },
  { id: 'tool_task_reschedule_2', phrase: 'gorevi ertele', toolName: 'tasks.reschedule', label: 'Görevi Yeniden Planla', requiresQuery: true },
  { id: 'tool_file_find', phrase: 'dosya bul', toolName: 'files.search', label: 'Dosya Arama', requiresQuery: true, queryFallback: 'dosya' },
  { id: 'tool_file_search', phrase: 'dosya ara', toolName: 'files.search', label: 'Dosya Arama', requiresQuery: true, queryFallback: 'dosya' },
  { id: 'tool_commands_help', phrase: 'komutlari goster', toolName: 'assistant.help', label: 'Komut Yardımı' },
];

export const BUILTIN_ASSISTANT_COMMAND_COUNT = ROUTE_COMMANDS.length + TOOL_COMMANDS.length;

function normalizeForMatch(value: string) {
  return value
    .toLocaleLowerCase('tr-TR')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ı/g, 'i')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function levenshteinDistance(a: string, b: string) {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i += 1) dp[i][0] = i;
  for (let j = 0; j <= n; j += 1) dp[0][j] = j;

  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }

  return dp[m][n];
}

function similarity(a: string, b: string) {
  if (!a || !b) return 0;
  const distance = levenshteinDistance(a, b);
  const denominator = Math.max(a.length, b.length);
  return denominator === 0 ? 1 : 1 - distance / denominator;
}

function fuzzyPhraseIncluded(normalizedMessage: string, normalizedPhrase: string) {
  if (normalizedMessage.includes(normalizedPhrase)) {
    return true;
  }

  const messageTokens = normalizedMessage.split(' ').filter(Boolean);
  const phraseTokens = normalizedPhrase.split(' ').filter(Boolean);
  if (messageTokens.length === 0 || phraseTokens.length === 0) {
    return false;
  }

  const windowSize = phraseTokens.length;
  for (let i = 0; i <= messageTokens.length - windowSize; i += 1) {
    const candidate = messageTokens.slice(i, i + windowSize).join(' ');
    if (candidate === normalizedPhrase) {
      return true;
    }
    if (similarity(candidate, normalizedPhrase) >= 0.82) {
      return true;
    }
  }

  return false;
}

function hasNearToken(normalizedMessage: string, tokenCandidates: string[]) {
  const messageTokens = normalizedMessage.split(' ').filter(Boolean);
  for (const token of messageTokens) {
    for (const candidate of tokenCandidates) {
      if (token === candidate) {
        return true;
      }
      if (similarity(token, candidate) >= 0.72) {
        return true;
      }
    }
  }
  return false;
}

function buildAddressPrefix(userName?: string | null) {
  if (!userName) {
    return '';
  }
  const clean = userName.trim();
  return clean.length > 0 ? `${clean}, ` : '';
}

function extractQueryFromMessage(message: string) {
  const normalized = normalizeForMatch(message);
  const dropped = normalized
    .replace(/\b(dosya|dosyasi|dosyasini|ac|goster|lutfen|lütfen)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (dropped.length === 0) {
    return '';
  }

  if (dropped.length > 120) {
    return dropped.slice(0, 120);
  }
  return dropped;
}

function tryResolveFileOpenCommand(message: string, userName?: string | null): AssistantActionPlan | null {
  const normalized = normalizeForMatch(message);
  const containsFile = hasNearToken(normalized, ['dosya', 'dosyayi', 'dosyasini', 'belge', 'evrak']);
  const containsOpen = hasNearToken(normalized, ['ac', 'a', 'goster', 'gostr', 'acabilir', 'acarmisin']);
  if (!containsFile || !containsOpen) {
    return null;
  }

  const query = extractQueryFromMessage(message) || 'dosya';
  const encodedQuery = encodeURIComponent(query);
  const addressPrefix = buildAddressPrefix(userName);

  return {
    intent: 'files.open',
    reply: `${addressPrefix}"${query}" için belge merkezini açıyorum ve ilgili sonuçları listeliyorum.`,
    actions: [
      {
        toolName: 'app.navigate',
        params: {
          route: `/tools/udf?q=${encodedQuery}`,
          reason: 'Kullanıcı dosya açma komutu verdi',
        },
      },
      {
        toolName: 'files.search',
        params: {
          query,
        },
      },
    ],
    needsConfirmation: false,
    suggestions: ['Yeni görev oluştur', 'Bugünü özetle', 'Toplantılarımı göster'],
    memoryWrites: [],
  };
}

function normalizeClientName(rawName: string) {
  const cleaned = normalizeForMatch(rawName)
    .replace(/\b(muvekkil|adli|isimli)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) {
    return '';
  }

  if (cleaned.endsWith('ye') || cleaned.endsWith('ya')) {
    return cleaned.slice(0, -2).trim();
  }
  if (cleaned.endsWith('e') || cleaned.endsWith('a')) {
    return cleaned.slice(0, -1).trim();
  }
  return cleaned;
}

function tryResolveClientMessageCommand(message: string, userName?: string | null): AssistantActionPlan | null {
  const normalized = normalizeForMatch(message);
  const rawRegex = /m[üu]vekkil\s+(.+?)\s+mesaj\s+(?:at|gönder|gonder|yolla)\s*(.*)$/i;
  const normalizedRegex = /muvekkil\s+(.+?)\s+mesaj\s+(?:at|gonder|yolla)\s*(.*)$/;
  const rawMatch = message.match(rawRegex);
  const normalizedMatch = normalized.match(normalizedRegex);
  const clientPart = rawMatch?.[1] ?? normalizedMatch?.[1] ?? '';
  const bodyPart = rawMatch?.[2] ?? normalizedMatch?.[2] ?? '';

  if (!rawMatch && !normalizedMatch) {
    return null;
  }

  const clientName = normalizeClientName(clientPart);
  const messageBodyRaw = bodyPart.replace(/^["“'`]+|["”'`]+$/g, '').trim();
  const addressPrefix = buildAddressPrefix(userName);

  if (!clientName) {
    return {
      intent: 'clients.message.compose',
      reply: `${addressPrefix}müvekkil ismini net yazar mısın? Örnek: Müvekkil Kerim'e mesaj at "Duruşma saati 14:00".`,
      actions: [],
      needsConfirmation: false,
      suggestions: ['Müvekkil Kerim mesajları aç', 'Müvekkilleri aç', 'Mail sayfasını aç'],
      memoryWrites: [],
    };
  }

  if (!messageBodyRaw) {
    return {
      intent: 'clients.message.compose',
      reply: `${addressPrefix}${clientName} için mesaj metnini de yazmalısın. Örnek: Müvekkil ${clientName} mesaj at "Dosya evrakını bugün paylaşacağım."`,
      actions: [],
      needsConfirmation: false,
      suggestions: ['Müvekkilleri aç', 'Dosya bul', 'Bugünü özetle'],
      memoryWrites: [],
    };
  }

  return {
    intent: 'clients.message.send',
    reply: `${addressPrefix}${clientName} için mesajı hazırladım. Güvenlik için onayından sonra göndereceğim.`,
    actions: [
      {
        toolName: 'clients.message.send',
        params: {
          clientName,
          body: messageBodyRaw,
          sendEmailAlso: hasNearToken(normalized, ['email', 'mail']) || normalized.includes('eposta'),
        },
      },
    ],
    needsConfirmation: true,
    suggestions: ['Müvekkilleri aç', 'Dosya bul', 'Görev ekle'],
    memoryWrites: [],
  };
}

function tryResolveHandoffCommand(message: string, userName?: string | null): AssistantActionPlan | null {
  const normalized = normalizeForMatch(message);
  const hasSupport = hasNearToken(normalized, ['canli', 'destek', 'insan', 'operator', 'operatore']);
  const hasTransfer = hasNearToken(normalized, ['aktar', 'devret', 'bagla', 'baglan']);
  if (!hasSupport || !hasTransfer) {
    return null;
  }

  const addressPrefix = buildAddressPrefix(userName);
  return {
    intent: 'support.handoff',
    reply: `${addressPrefix}canlı destek devrini başlatıyorum. Kısa bir özet hazırlayıp ilgili ekrana taşıyorum.`,
    actions: [
      {
        toolName: 'support.handoff',
        params: {
          reason: message,
        },
      },
    ],
    needsConfirmation: false,
    suggestions: ['Mail sayfasını aç', 'Görevlerimi aç', 'Bugünü özetle'],
    memoryWrites: [],
  };
}

function parseRelativeDueAtFromMessage(message: string, now: Date) {
  const normalized = normalizeForMatch(message);
  const hasTomorrow = hasNearToken(normalized, ['yarin']);
  const hasToday = hasNearToken(normalized, ['bugun']);
  if (!hasTomorrow && !hasToday) {
    return null;
  }

  const dayTimeMatch = normalized.match(/\b(?:yarin|bugun)\b\s*(?:saat\s*)?(\d{1,2})(?:\s+(\d{1,2}))?/);
  const hourRaw = dayTimeMatch?.[1];
  const minuteRaw = dayTimeMatch?.[2];
  if (!hourRaw) {
    return null;
  }

  const hour = Number.parseInt(hourRaw, 10);
  const minute = minuteRaw ? Number.parseInt(minuteRaw, 10) : 0;
  if (!Number.isFinite(hour) || hour < 0 || hour > 23 || !Number.isFinite(minute) || minute < 0 || minute > 59) {
    return null;
  }

  const dueAt = new Date(now);
  dueAt.setSeconds(0, 0);
  dueAt.setHours(hour, minute, 0, 0);
  if (hasTomorrow) {
    dueAt.setDate(dueAt.getDate() + 1);
  }

  return dueAt.toISOString();
}

function parseAbsoluteDueAtFromMessage(message: string, now: Date) {
  const match = message.match(
    /\b(\d{1,2})[./-](\d{1,2})(?:[./-](\d{2,4}))?(?:\s*(?:saat)?\s*(\d{1,2})(?:[:.](\d{1,2}))?)?/i,
  );
  if (!match) {
    return null;
  }

  const day = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const rawYear = match[3] ? Number.parseInt(match[3], 10) : now.getFullYear();
  const hour = match[4] ? Number.parseInt(match[4], 10) : 9;
  const minute = match[5] ? Number.parseInt(match[5], 10) : 0;
  const year = rawYear < 100 ? 2000 + rawYear : rawYear;

  if (
    !Number.isFinite(day) ||
    !Number.isFinite(month) ||
    !Number.isFinite(year) ||
    !Number.isFinite(hour) ||
    !Number.isFinite(minute)
  ) {
    return null;
  }
  if (day < 1 || day > 31 || month < 1 || month > 12 || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return null;
  }

  const dueAt = new Date(now);
  dueAt.setSeconds(0, 0);
  dueAt.setFullYear(year, month - 1, day);
  dueAt.setHours(hour, minute, 0, 0);
  return dueAt.toISOString();
}

function extractTaskTitleFromMessage(message: string) {
  const quoted =
    message.match(/["“']([^"”']{2,220})["”']/)?.[1]?.trim() ??
    message.match(/“([^”]{2,220})”/)?.[1]?.trim() ??
    '';
  if (quoted) {
    return quoted;
  }

  const normalized = normalizeForMatch(message)
    .replace(/\bgorev\b/g, ' ')
    .replace(/\b(olustur|olusturalim|olusturun|ekle|ekleyelim|yarin|bugun|saat|da|de)\b/g, ' ')
    .replace(/\b\d{1,2}(?:\s+\d{1,2})?\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!normalized) {
    return 'Yeni görev';
  }

  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

function extractTaskQueryFromMessage(message: string) {
  const quoted =
    message.match(/["“']([^"”']{2,220})["”']/)?.[1]?.trim() ??
    message.match(/“([^”]{2,220})”/)?.[1]?.trim() ??
    '';
  if (quoted) {
    return quoted;
  }

  const normalized = normalizeForMatch(message)
    .replace(/\bgorevi\b/g, ' ')
    .replace(/\bgorev\b/g, ' ')
    .replace(/\b(tamamla|tamamlandi|bitir|kapat|isaretle|olarak)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return normalized;
}

function extractRescheduleQueryFromMessage(message: string) {
  const quoted =
    message.match(/["“']([^"”']{2,220})["”']/)?.[1]?.trim() ??
    message.match(/“([^”]{2,220})”/)?.[1]?.trim() ??
    '';
  if (quoted) {
    return quoted;
  }

  const normalized = normalizeForMatch(message)
    .replace(/\bgorevi\b/g, ' ')
    .replace(/\bgorev\b/g, ' ')
    .replace(/\b(yeniden|planla|ertele|tarihini|saat|bugun|yarin)\b/g, ' ')
    .replace(/\b\d{1,2}[./-]\d{1,2}(?:[./-]\d{2,4})?\b/g, ' ')
    .replace(/\b\d{1,2}(?:[:.]\d{1,2})?\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return normalized;
}

function tryResolveTaskCreateCommand(message: string, userName?: string | null): AssistantActionPlan | null {
  const normalized = normalizeForMatch(message);
  const hasTaskWord = hasNearToken(normalized, ['gorev']);
  const hasCreateWord = hasNearToken(normalized, ['olustur', 'ekle']);
  if (!hasTaskWord || !hasCreateWord) {
    return null;
  }

  const now = new Date();
  const dueAt = parseRelativeDueAtFromMessage(message, now);
  const title = extractTaskTitleFromMessage(message);
  const addressPrefix = buildAddressPrefix(userName);
  const dueText = dueAt
    ? ` Son tarih: ${new Date(dueAt).toLocaleString('tr-TR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })}.`
    : '';

  return {
    intent: 'tasks.create',
    reply: `${addressPrefix}"${title}" görevini oluşturuyorum.${dueText}`,
    actions: [
      {
        toolName: 'tasks.create',
        params: dueAt
          ? {
              title,
              dueAt,
            }
          : {
              title,
        },
      },
    ],
    needsConfirmation: false,
    suggestions: ['Bugünü özetle', 'Geciken işleri listele', 'Görevlerimi aç'],
    memoryWrites: [],
  };
}

function tryResolveTaskCompleteCommand(message: string, userName?: string | null): AssistantActionPlan | null {
  const normalized = normalizeForMatch(message);
  const hasTaskWord = hasNearToken(normalized, ['gorev', 'gorevi']);
  const hasCompleteWord = hasNearToken(normalized, ['tamamla', 'bitir', 'kapat']);
  if (!hasTaskWord || !hasCompleteWord) {
    return null;
  }

  const query = extractTaskQueryFromMessage(message);
  const addressPrefix = buildAddressPrefix(userName);
  if (!query) {
    return {
      intent: 'tasks.complete',
      reply: `${addressPrefix}hangi görevi tamamlayayım? Örnek: Görevi tamamla "Dilekçe taslağı".`,
      actions: [],
      needsConfirmation: false,
      suggestions: ['Bugünkü görevleri göster', 'Öncelikli görevleri göster', 'Geciken işleri listele'],
      memoryWrites: [],
    };
  }

  return {
    intent: 'tasks.complete',
    reply: `${addressPrefix}"${query}" görevini tamamlandı olarak işaretlemek için hazır.`,
    actions: [
      {
        toolName: 'tasks.complete',
        params: {
          query,
        },
      },
    ],
    needsConfirmation: true,
    suggestions: ['Bugünkü görevleri göster', 'Öncelikli görevleri göster', 'Görevlerimi aç'],
    memoryWrites: [],
  };
}

function tryResolveTaskRescheduleCommand(message: string, userName?: string | null): AssistantActionPlan | null {
  const normalized = normalizeForMatch(message);
  const hasTaskWord = hasNearToken(normalized, ['gorev', 'gorevi']);
  const hasRescheduleWord = hasNearToken(normalized, ['planla', 'ertele', 'tarihini']);
  if (!hasTaskWord || !hasRescheduleWord) {
    return null;
  }

  const now = new Date();
  const dueAt = parseRelativeDueAtFromMessage(message, now) ?? parseAbsoluteDueAtFromMessage(message, now);
  const query = extractRescheduleQueryFromMessage(message);
  const addressPrefix = buildAddressPrefix(userName);

  if (!query) {
    return {
      intent: 'tasks.reschedule',
      reply: `${addressPrefix}hangi görevi yeniden planlayayım? Örnek: Görevi ertele "Duruşma notu" yarın saat 11:30.`,
      actions: [],
      needsConfirmation: false,
      suggestions: ['Bugünkü görevleri göster', 'Öncelikli görevleri göster', 'Görevlerimi aç'],
      memoryWrites: [],
    };
  }

  if (!dueAt) {
    return {
      intent: 'tasks.reschedule',
      reply: `${addressPrefix}"${query}" için yeni tarihi de yazmalısın. Örnek: Görevi ertele "${query}" 06.04.2026 10:30.`,
      actions: [],
      needsConfirmation: false,
      suggestions: ['Bugünkü görevleri göster', 'Yaklaşan görevleri göster', 'Görevlerimi aç'],
      memoryWrites: [],
    };
  }

  return {
    intent: 'tasks.reschedule',
    reply: `${addressPrefix}"${query}" görevi ${new Date(dueAt).toLocaleString('tr-TR')} tarihine taşınmak üzere hazır.`,
    actions: [
      {
        toolName: 'tasks.reschedule',
        params: {
          query,
          dueAt,
        },
      },
    ],
    needsConfirmation: true,
    suggestions: ['Yaklaşan görevleri göster', 'Bugünkü görevleri göster', 'Görevlerimi aç'],
    memoryWrites: [],
  };
}

function resolveRouteCommand(normalizedMessage: string, userName?: string | null): AssistantActionPlan | null {
  const match = ROUTE_COMMANDS.find((command) => fuzzyPhraseIncluded(normalizedMessage, command.phrase));
  if (!match) {
    return null;
  }

  const addressPrefix = buildAddressPrefix(userName);

  return {
    intent: 'app.navigate',
    reply: `${addressPrefix}${match.label} sayfasını açıyorum.`,
    actions: [
      {
        toolName: 'app.navigate',
        params: {
          route: match.route,
          reason: `Hızlı komut: ${match.phrase}`,
        },
      },
    ],
    needsConfirmation: false,
    suggestions: ['Bugünü özetle', 'Görevlerimi aç', 'Dosya bul'],
    memoryWrites: [],
  };
}

function buildCommandCatalogReply(userName?: string | null) {
  const addressPrefix = buildAddressPrefix(userName);
  return `${addressPrefix}hazır 50+ komut yüklü. Örnekler: "mail sayfasını aç", "görevlerimi aç", "görevi başlat dilekçe taslağı", "görevi tamamla dilekçe taslağı", "görevi ertele \\"Duruşma notu\\" yarın saat 11:30", "görevi sil \\"Tahsilat raporu\\"", "dosya bul kira sözleşmesi", "müvekkil Kerim'e mesaj at \\"Duruşma 14:00\\"".`;
}

function resolveToolCommand(message: string, normalizedMessage: string, userName?: string | null): AssistantActionPlan | null {
  const match = TOOL_COMMANDS.find((command) => fuzzyPhraseIncluded(normalizedMessage, command.phrase));
  if (!match) {
    return null;
  }

  if (match.toolName === 'assistant.help') {
    return {
      intent: 'assistant.help',
      reply: buildCommandCatalogReply(userName),
      actions: [],
      needsConfirmation: false,
      suggestions: ['Mail sayfasını aç', 'Toplantılarımı göster', 'Dosya bul'],
      memoryWrites: [],
    };
  }

  const query = match.requiresQuery
    ? match.toolName === 'tasks.complete' ||
      match.toolName === 'tasks.start' ||
      match.toolName === 'tasks.block' ||
      match.toolName === 'tasks.reopen' ||
      match.toolName === 'tasks.delete'
      ? extractTaskQueryFromMessage(message)
      : match.toolName === 'tasks.reschedule'
      ? extractRescheduleQueryFromMessage(message)
      : extractQueryFromMessage(message) || match.queryFallback || 'dosya'
    : undefined;

  const dueAt =
    match.toolName === 'tasks.reschedule'
      ? parseRelativeDueAtFromMessage(message, new Date()) ?? parseAbsoluteDueAtFromMessage(message, new Date())
      : undefined;
  const createDueAt =
    match.toolName === 'tasks.create'
      ? parseRelativeDueAtFromMessage(message, new Date()) ?? parseAbsoluteDueAtFromMessage(message, new Date())
      : undefined;
  const createTitle = match.toolName === 'tasks.create' ? extractTaskTitleFromMessage(message) : undefined;
  const addressPrefix = buildAddressPrefix(userName);

  return {
    intent: match.toolName,
    reply: `${addressPrefix}${match.label} komutunu çalıştırıyorum.`,
    actions: [
      {
        toolName: match.toolName,
        params:
          match.toolName === 'tasks.create'
            ? {
                ...(createTitle ? { title: createTitle } : {}),
                ...(createDueAt ? { dueAt: createDueAt } : {}),
              }
            : match.toolName === 'tasks.reschedule'
            ? {
                ...(query ? { query } : {}),
                ...(dueAt ? { dueAt } : {}),
              }
            : query
            ? { query }
            : {},
      },
    ],
    needsConfirmation:
      match.toolName === 'calendar.extract_tasks' ||
      match.toolName === 'tasks.complete' ||
      match.toolName === 'tasks.delete' ||
      match.toolName === 'tasks.reschedule',
    suggestions: ['Bugünü özetle', 'Geciken işleri listele', 'Mail sayfasını aç'],
    memoryWrites: [],
  };
}

export function resolveDeterministicAssistantCommand(input: ResolveCommandInput): AssistantActionPlan | null {
  const normalized = normalizeForMatch(input.message);
  if (normalized.length === 0) {
    return null;
  }

  const fileOpen = tryResolveFileOpenCommand(input.message, input.userName);
  if (fileOpen) {
    return fileOpen;
  }

  const clientMessage = tryResolveClientMessageCommand(input.message, input.userName);
  if (clientMessage) {
    return clientMessage;
  }

  const handoffPlan = tryResolveHandoffCommand(input.message, input.userName);
  if (handoffPlan) {
    return handoffPlan;
  }

  const taskCreate = tryResolveTaskCreateCommand(input.message, input.userName);
  if (taskCreate) {
    return taskCreate;
  }

  const taskComplete = tryResolveTaskCompleteCommand(input.message, input.userName);
  if (taskComplete) {
    return taskComplete;
  }

  const taskReschedule = tryResolveTaskRescheduleCommand(input.message, input.userName);
  if (taskReschedule) {
    return taskReschedule;
  }

  const routePlan = resolveRouteCommand(normalized, input.userName);
  if (routePlan) {
    return routePlan;
  }

  return resolveToolCommand(input.message, normalized, input.userName);
}
