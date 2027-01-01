'use client';
import { usePdfUpload } from '@/components/dashboard/pdf-upload';
import { fetchSavedPdf } from '@/lib/hukuk-ai/pdf-download';
import { MAX_PDF, PART_BYTES } from '@/lib/dashboard/document-parts';
import {WorkspaceDialog} from '@/components/ui/workspace-dialog';
import {ConfirmDialog} from '@/components/ui/confirm-dialog';
import {threadTitle} from '@/lib/hukuk-ai/guard';
import {LawSource} from './law-panel';
import {historyLabels,threadDate} from '@/lib/hukuk-ai/local-tools';
import {freeAnswer,guidanceOnly,sanitizeCitations} from '@/lib/hukuk-ai/guard';
import {exportText} from '@/lib/hukuk-ai/export';
import {ReadAnswer} from './local-tools';
import {Menu} from './menu';
import {CommandPaletteTrigger} from '@/components/ui/command-palette';
import { takeDocument, type DocumentTransfer } from '@/lib/udf/document-transfer';
import {anonymousName} from '@/lib/hukuk-ai/redact';
import {emptyVault,maskText,roleConflicts,vaultAfter,type Masked,type Vault} from '@/lib/hukuk-ai/pseudonyms';
import {restoreReport,restoreText} from '@/lib/hukuk-ai/restore';
import {tagPattern,tagsIn} from '@/lib/hukuk-ai/tags';
import {documentTasks} from '@/lib/hukuk-ai/document-tasks';
import {loadCaseDocument,type Origin} from '@/lib/hukuk-ai/case-documents';
import {useGuest} from '@/components/guest/context';
import {DocumentPicker,type ChosenDocument,type PendingDocument} from './document-picker';
import {ExportChoice,MaskReview} from './mask-review';
import {useDraftActions} from './draft-actions';
import {caseSearchUrl,needsCases} from '@/lib/hukuk-ai/review';
import {FailedTurn} from './failed-turn';
import {AskMissing,Review,RealValues} from './answer';
import {RevealingAnswer,stillMotion} from './revealing-answer';
import {stageText} from '@/lib/hukuk-ai/stage';
import { takeNobleraiFile } from '@/lib/arac-sihirbazi/noblerai-handoff';
import { useEffect, useLayoutEffect, useRef, useState, useMemo, useCallback, type ReactNode } from 'react';
import {
  Plus,
  PanelLeft,
  Scale,
  FilePenLine,
  FileSearch,
  Library,
  BookOpen,
  AlignLeft,
  PenLine,
  PenTool,
  ShieldCheck,
  Maximize2,
  Minimize2,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Paperclip,
  FolderOpen,
  Square,
  X,
  Copy,
  RotateCcw,
  ArrowLeft,
  ThumbsUp,
  ThumbsDown,
  Archive,
  Pin,
  Trash2,
  Settings2,
  Download,
  Search,
} from 'lucide-react';
import {
  modes,
  sanitize,
  privacyRanges,
  sensitive,
  type Turn,
  type Thread,
} from '@/lib/hukuk-ai/context';

import { Permission, PdfEditor, backupChoice } from './dialogs';
import { Admin } from './admin';
import { requiresAIChallenge, resumeChallengeAt } from '@/lib/hukuk-ai/challenge';
import { todayKey } from '@/lib/date';
import { calculatorUrl, deadlineFacts, deadlineHint, type DeadlineFacts } from '@/lib/deadlines/hint';
import { BotCheck, needsCheck } from '@/components/auth/bot-check';
import { defaults, preferences, savePreferences } from '@/lib/hukuk-ai/preferences';
import type { HistoryState } from '@/lib/hukuk-ai/history.server';
import { canExplain, isPlain, plainCost, plainLabel, plainQuestion } from '@/lib/hukuk-ai/plain';
import { onlyArticles } from '@/lib/mevzuat/cite';
import { branches, type Branch } from '@/lib/mevzuat/topics';
import './workspace.css';
const url = '/api/hukuk-ai/workspace';
const guestChoiceKey = 'noblerai.consent.guest.v1';
// İlk dördü ana karttır, kalanı "Diğer işlemler" altındadır.
const choices = [
  [Scale, 0, 'Soru sor', 'Kavram ve koşullar', 'İş güvencesinden yararlanma şartları nelerdir?'],
  [FilePenLine, 1, 'Dilekçe hazırla', 'Taslak ve talepler', 'Kurgusal bir kira uyuşmazlığı için dilekçe taslağı hazırla.'],
  [FileSearch, 2, 'Sözleşme incele', 'Maddeler ve riskler', 'Sözleşmedeki riskli hükümleri incele.'],
  [AlignLeft, 5, 'Belge özetle', 'Önemli noktalar', 'Bu belgenin ana noktalarını özetle.'],
  [Library, 3, 'İçtihat araştır', 'Karar arama stratejisi', 'Kira tespitiyle ilgili içtihat araştırması için arama terimleri öner.'],
  [BookOpen, 4, 'Mevzuat incele', 'Düzenleme ve kapsam', 'Kira sözleşmesinin feshi nasıl gerçekleşir?'],
  [PenLine, 6, 'Hukuki metin düzenle', 'Dil ve anlatım', 'Bu dilekçeyi hukuki dil açısından düzenle.'],
  [ShieldCheck, 7, 'Hukuki riskleri değerlendir', 'Risk ve önlemler', 'Hukuki riskleri önem sırasına göre değerlendir.'],
] as const;
/** Kutudan kaldırılan sınırlar ataş düğmesinin açıklamasındadır. */
const attachHint = 'Belge ekle · PDF seçimi 100 MB, kayıt 5 MB · En fazla 60 sayfa · DOCX, UDF, TXT, JPG, PNG · 10 MB';
async function request(body: object, endpoint = url) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw Error(data?.error || 'Sohbet alınamadı. Oturumunuzu kontrol edin.');
  return data;
}
type Doc = { id: string; name: string; pdf?: boolean; removable?: boolean };
const groups = ['Sabitlenenler', 'Bugün', 'Dün', 'Son 7 gün', 'Son 30 gün', 'Daha eski'];
const dayFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Istanbul' });
function group(t: Thread, today: number) {
  const age = (today - Date.parse(dayFormat.format(new Date(t.updated_at)))) / 86400000;
  return t.pinned ? 0 : age < 1 ? 1 : age < 2 ? 2 : age < 7 ? 3 : age < 30 ? 4 : 5;
}
const threadActions = (t: Thread) => [
  [t.pinned ? 'Sabitlemeyi kaldır' : 'Sabitle', 'pin', Pin],
  ['Adını değiştir', 'rename', PenLine],
  [t.archived ? 'Arşivden çıkar' : 'Arşivle', 'archive', Archive],
  ['Sohbeti sil', 'delete', Trash2],
] as const;
function Icon({
  name,
  children,
  run,
  disabled = false,
  pressed,
}: {
  name: string;
  children: ReactNode;
  run: () => void;
  disabled?: boolean;
  pressed?: boolean;
}) {
  return (
    <button type="button" title={name} aria-label={name} aria-pressed={pressed} disabled={disabled} onClick={run}>
      {children}
    </button>
  );
}
export function Workspace({
  visitor,
  compact = false,
  owner = 'guest',
  initial,
}: {
  visitor?: 'guest';
  compact?: boolean;
  owner?: string;
  initial?: Promise<HistoryState | null>;
}) {
  const [prefs, setPrefs] = useState(defaults);
  useKeyboardFit(!compact);
  const [historyStatus, setHistoryStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const revision = useRef(0);
  const [privacy,setPrivacy]=useState(false);
  const [nextBackup,setNextBackup]=useState(false);
  const [permissions, setPermissions] = useState(false);
  const [savingChoice, setSavingChoice] = useState(false);
  const [choiceError, setChoiceError] = useState('');
  const initialized = useRef(false);
  const restoreChoice = useCallback((value: unknown) => {
    if (initialized.current) return;
    initialized.current = true;
    check(typeof value === 'boolean');
    setBackup(value === true);
    setPermissions(typeof value !== 'boolean');
  }, []);
  const [backup, setBackup] = useState(false);
  const [pdfText, setPdfText] = useState<string | null>(null);
  const [challenge, setChallenge] = useState(() => needsCheck && Date.now() >= resumeChallengeAt);
  useEffect(() => {
    if (!needsCheck) return;
    void fetch('/api/noblerai/challenge',{cache:'no-store'}).then(r=>r.json()).then(data=>setChallenge(data.required===true)).catch(()=>setChallenge(requiresAIChallenge()));
  }, []);
  const [proof, setProof] = useState('');
  const endpoint = visitor ? '/api/visitor/noblerai' : url;
  const [fullscreen, setFullscreen] = useState(false);
  const [threads, setThreads] = useState<Thread[]>([]),
    [turns, setTurns] = useState<Turn[]>([]),
    [docs, setDocs] = useState<Doc[]>([]);
  const [thread, setThread] = useState(''),
    [search, setSearch] = useState(''),
    [tag,setTag]=useState(''), [caseCode,setCaseCode]=useState(''),
    [archive, setArchive] = useState(false),
    [trash, setTrash] = useState<HistoryState['trash']>([]),
    [bin, setBin] = useState(false);
  const [branch, setBranch] = useState<Branch>('Otomatik');
  // Sadeleştirilen yanıtın hangi yanıttan üretildiği; "Yeniden oluştur" aynı yanıtı kullanır.
  const [explained, setExplained] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState(''),
    [mode, setMode] = useState(modes[0]),
    [note, setNote] = useState(''),
    [quota, setQuota] = useState('—');
  const hits=useMemo(()=>privacyRanges(draft),[draft]);
  // file yalnız "Kontrol ettim, gönder" ile onaylanmış belgedir; onay bekleyen belge pending'dedir.
  const [removingPdf, setRemovingPdf] = useState(false);
  const [file, setFile] = useState<ChosenDocument>(),
    [docId, setDocId] = useState(''),
    [pending, setPending] = useState<PendingDocument | null>(null),
    [picking, setPicking] = useState(false);
  // Belgenin adı ve dosyası yalnız bu sayfada tutulur, isteğe eklenmez.
  const [origins, setOrigins] = useState<Record<string, Origin>>({});
  // Belgedeki tebliğ tarihi ve süre türü; yalnız bellekte durur, süre hesaplayıcıyı açarken kullanılır.
  const [facts, setFacts] = useState<Record<string, DeadlineFacts>>({});
  // Etiketlerin gerçek karşılıkları. Yalnız bellekte durur; hiçbir isteğe veya depolamaya yazılmaz.
  const [vault, setVault] = useState<Vault>(emptyVault);
  const otherVaults = useRef(new Map<string, Vault>());
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(new Set());
  const [masking, setMasking] = useState<Masked | null>(null);
  const [readingAnswer, setReadingAnswer] = useState<Turn | null>(null);
  const [exporting, setExporting] = useState<{ text: string; run: (real: boolean) => void } | null>(null);
  /** Yerleştirilecek bilgi varsa sorar, yoksa doğrudan maskeli sürer. */
  function withChoice(list: Turn[], run: (real: boolean | null) => void) {
    const text = list.map((item) => item.answer).join('\n') + (list.length > 1 ? '\n' + list.map((item) => item.question).join('\n') : '');
    if (restoreReport(text, vault).restorable) setExporting({ text, run });
    else run(null);
  }
  const guest = useGuest();
  const drafts = useDraftActions(!!visitor);
  const [panel, setPanel] = useState(''),
    [selected, select] = useState(''),
    [admin, setAdmin] = useState(false),
    [checked, check] = useState(false);
  const [busy, setBusy] = useState(false),
    [reading, setReading] = useState(false),
    [loading, setLoading] = useState(false),
    [away, setAway] = useState(false);
  const active = useRef<AbortController | null>(null),
    input = useRef<HTMLTextAreaElement>(null),
    picker = useRef<HTMLInputElement>(null),
    feed = useRef<HTMLDivElement>(null),
    // Geçmiş sohbet açıldığında bir kez en alta inilir; yeni soruda sorunun başı üstte durur.
    follow = useRef(true),
    moved = useRef(false);
  const [stage, setStage] = useState('');
  const [asked, setAsked] = useState('');
  const [arrived, setArrived] = useState('');
  const [revealing, setRevealing] = useState('');
  const [spoken, setSpoken] = useState('');
  const current = threads.find((t) => t.id === thread),
    review = turns.find((t) => t.id === selected) || turns.at(-1);
  const [hideSuggestions, setHideSuggestions] = useState(false);
  useEffect(() => {
    const chosen = preferences(owner);
    setPrefs(chosen);
    setMode(chosen.mode);
    setHideSuggestions(!chosen.suggestions);
    if (!visitor && chosen.history && (feed.current?.clientWidth || 0) > 965) setPanel('history');
    // Ortak çöp kutusundaki "Noblerai sohbetleri" bağlantısı.
    if (!visitor && !compact && new URLSearchParams(window.location.search).has('cop')) {
      setPanel('history');
      setBin(true);
    }
  }, [owner, visitor, compact]);
  useEffect(() => {
    if (!visitor) return;
    function read() {
      try {
        const value = localStorage.getItem(guestChoiceKey);
        restoreChoice(value === 'yes' ? true : value === 'no' ? false : null);
      } catch {
        restoreChoice(null);
      }
    }
    read();
    function sync(e: StorageEvent) {
      if (e.key === guestChoiceKey || e.key === null) {
        initialized.current = false;
        read();
      }
    }
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [visitor, restoreChoice]);
  async function acceptChoice(allow: boolean) {
    if (savingChoice) return;
    setChoiceError('');
    setSavingChoice(true);
    try {
      if (visitor) {
        try {
          localStorage.setItem(guestChoiceKey, allow ? 'yes' : 'no');
        } catch {
          setNote('Tarayıcı tercihinizi saklayamadı. Seçiminiz bu sayfada geçerli.');
        }
      } else {
        await request({ action: 'consent', backup: allow });
      }
      initialized.current = true;
      setBackup(allow);
      setPrivacy(false);
      check(true);
      setPermissions(false);
    } catch {
      setChoiceError('Tercihiniz hesabınıza kaydedilemedi. Lütfen tekrar deneyin.');
    } finally {
      setSavingChoice(false);
    }
  }
  function toggleSuggestions(hidden: boolean) {
    setHideSuggestions(hidden);
    try {
      savePreferences(owner, { ...preferences(owner), suggestions: !hidden });
    } catch {
      /* Keep the preference in memory. */
    }
    if (hidden) input.current?.focus();
    else feed.current?.scrollTo(0, 0);
  }
  const [pendingChange,setPendingChange]=useState<{t:Thread;op:string}|null>(null);
  const [asking,setAsking]=useState<{t:Thread;op:string}|null>(null);
  const [negative,setNegative]=useState('');
  const [leaving,leave]=useState('');
  const [leaveNote,setLeaveNote]=useState('');
  const [quotaError,setQuotaError]=useState(false);
  const hasGuestWork=!!visitor && !!(turns.length||draft.trim()||file);
  useEffect(()=>{
    if(!hasGuestWork)return;
    const click=(e:MouseEvent)=>{
      const a=e.target instanceof Element?e.target.closest('a'):null;
      if(!a||a.target==='_blank'||e.ctrlKey||e.metaKey||e.shiftKey||a.hasAttribute('download')||!a.href)return;
      e.preventDefault();e.stopPropagation();leave(a.href);
    };
    const unload=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true};
    // Küçük pencere sayfa değişince açık kalır; yalnız sayfa gerçekten kapanırken tarayıcı sorar.
    if(!compact)document.addEventListener('click',click,true);
    window.addEventListener('beforeunload',unload);
    return ()=>{document.removeEventListener('click',click,true);window.removeEventListener('beforeunload',unload)};
  },[hasGuestWork,compact]);
  const changeRef = useRef(change);
  useEffect(() => { changeRef.current = change; });
  const pdfUpload = usePdfUpload(MAX_PDF, true);
  const locked = busy || reading || loading || !!pendingChange;
  useEffect(()=>{
    if(!pendingChange)return;
    const timer=setTimeout(()=>{
      setPendingChange(null);
      void changeRef.current(pendingChange.t,pendingChange.op,true);
    },6500);
    return ()=>clearTimeout(timer);
  },[pendingChange]);
  useEffect(() => {
    if (!visitor) return;
    function discard() {
      active.current?.abort();
      setFile(undefined);
      setPending(null);
      setMasking(null);
      setExporting(null);
      setVault(emptyVault());
      otherVaults.current.clear();
      setTurns([]);
      setDraft('');
      setPdfText(null);
      setThread('');
    }
    function restore(e: PageTransitionEvent) {
      if (e.persisted) location.reload();
    }
    window.addEventListener('pagehide', discard);
    window.addEventListener('pageshow', restore);
    return () => {
      window.removeEventListener('pagehide', discard);
      window.removeEventListener('pageshow', restore);
    };
  }, [visitor]);
  const [joined, setJoined] = useState(false);
  async function keep() {
    setLoading(true);
    try {
      await request({
        action: 'keep',
        turns: turns
          .filter((t) => t.state === 'done')
          .map(({ question, answer, mode }) => ({ question, answer, mode })),
      });
      location.replace('/tools/hukuk-ai');
    } catch {
      setNote('Bu sekmeye dönmeden önce üyelik girişini tamamlayın.');
    } finally {
      setLoading(false);
    }
  }
  const exhausted = quota.startsWith('0 /');
  const blankChat = !turns.length;
  // Kalan hak yalnız azaldığında yazılır.
  const left = quota === '—' ? null : Number.parseInt(quota, 10);
  const lowQuota = left !== null && left <= 5 ? left + ' hak kaldı' : '';
  // Telefonda sohbet okunurken kutu tek satırdır; yazmaya başlayınca bütün düğmeler gelir.
  const [writing, setWriting] = useState(false);
  const source = file ? file.origin : origins[docId];
  // Yalnız madde metnini soran soru hak kullanmaz; hak bittiğinde de gönderilebilir.
  const lawOnly = (text: string) => !file && !docId && (onlyArticles(sanitize(text)).length > 0 || freeAnswer(sanitize(text), mode) !== null);
  const freeDraft = lawOnly(draft);
  const unavailable=exhausted || (!!visitor && (quota==='—'||quotaError));

  function error(e: unknown) {
    setNote(e instanceof Error ? e.message : 'İşlem tamamlanamadı.');
  }
  const guestMeterKey = 'noblerai:guest:used';
  const refresh = useCallback(
    async (preload?: Promise<HistoryState | null>) => {
      if (visitor) {
        const state = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'list' }),
        });
        if (state.status === 403 || state.status === 401) {
          setJoined(true);
          return;
        }
        if (!state.ok) {setQuotaError(true);throw Error('Deneme hakkı kontrol edilemedi.');}
        setQuotaError(false);
        const data = await state.json();
        try {
          localStorage.setItem(guestMeterKey, String(data.used));
        } catch {
          // Yerel depolama kapalıysa sunucu sayacı geçerlidir.
        }
        setQuota(Math.max(0, data.limit - data.used) + ' / ' + data.limit);
        return;
      }
      const version = ++revision.current;
      let data: HistoryState;
      try {
        data = (await preload) ?? (await request({ action: 'list' }, endpoint));
      } catch (e) {
        if (version !== revision.current) return;
        setHistoryStatus('error');
        throw e;
      }
      if (version !== revision.current) return;
      setHistoryStatus('ready');
      restoreChoice(data.consent);
      setThreads(data.threads);
      setTrash(data.trash);
      setAdmin(data.admin);
      setQuota(data.limit === null ? '—' : Math.max(0, data.limit - data.used) + ' / ' + data.limit);
    },
    [endpoint, visitor, restoreChoice],
  );
  useEffect(() => {
    refresh(initial).catch(e=>{setQuotaError(true);error(e)});
    let timer: ReturnType<typeof setTimeout>;
    function schedule() {
      clearTimeout(timer);
      const now = new Date();
      const day = now.toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
      const midnight = Date.parse(day + 'T00:00:00+03:00') + 86400000;
      timer = setTimeout(reloadQuota, midnight - now.getTime() + 1000);
    }
    function reloadQuota() {
      if (document.hidden) return;
      refresh().catch(error);
      schedule();
    }
    schedule();
    function syncGuestMeter(event: StorageEvent) {
      if (event.key === guestMeterKey) reloadQuota();
    }
    if (visitor) window.addEventListener('storage', syncGuestMeter);
    document.addEventListener('visibilitychange', reloadQuota);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('storage', syncGuestMeter);
      document.removeEventListener('visibilitychange', reloadQuota);
      active.current?.abort();
    };
  }, [refresh, initial, visitor]);
  useEffect(() => {
    const el = input.current;
    if (el) {
      el.style.height = 'auto';
      el.style.height = Math.min(el.scrollHeight, 140) + 'px';
    }
  }, [draft, blankChat]);
  const watchEnd = useCallback(() => {
    const el = feed.current;
    if (el) setAway(el.scrollHeight - el.scrollTop - el.clientHeight >= 55);
  }, []);
  useEffect(() => {
    if (!follow.current || !feed.current) return;
    feed.current.scrollTop = turns.length ? feed.current.scrollHeight : 0;
    if (turns.length) follow.current = false;
  }, [turns]);
  const showTop = useCallback((selector: string) => {
    const el = feed.current, target = el?.querySelector('.hai-asked' + selector);
    if (el && target) el.scrollTop += target.getBoundingClientRect().top - el.getBoundingClientRect().top - 8;
  }, []);
  useLayoutEffect(() => {
    if (asked) showTop('');
  }, [asked, showTop]);
  // Alçak ekranda veya uzun soruda "Kısa cevap" görünmeyecekse, kullanıcı kaydırmadıysa yanıtın başı üste alınır.
  useLayoutEffect(() => {
    const el = feed.current, article = el?.querySelector<HTMLElement>('.hai-asked');
    const by = article?.querySelector('.hai-by'), first = article?.querySelector('.hai-reveal .hai-h, .hai-reveal .hai-markdown');
    if (!arrived || moved.current || !el || !article || !by || !first) return;
    if (first.getBoundingClientRect().top - el.getBoundingClientRect().top + 90 < el.clientHeight) return;
    article.style.minHeight = by.getBoundingClientRect().top - article.getBoundingClientRect().top + el.clientHeight + 'px';
    showTop(' .hai-by');
  }, [arrived, showTop]);
  useEffect(() => {
    if (!spoken) return;
    const timer = setTimeout(() => setSpoken(''), 5000);
    return () => clearTimeout(timer);
  }, [spoken]);
  function finishReveal(t: Turn) {
    setRevealing('');
    setSpoken(exportText(t.answer));
  }
  function clear() {
    setFile(undefined);
    setDocId('');
    setPending(null);
    setMasking(null);
    setExporting(null);
    setRevealed(new Set());
    setDraft('');
    setNote('');
    select('');
    setMode(prefs.mode);
    setBranch('Otomatik');
    follow.current = true;
    setAsked('');
    setRevealing('');
    setAway(false);
    if (window.innerWidth < 1320) setPanel('');
  }
  async function open(id = '', force = false) {
    if (locked && !force) return;
    setLoading(true);
    try {
      const data = id ? await request({ action: 'open', thread: id }) : { turns: [], docs: [] };
      clear();
      // Her sohbetin eşlemesi ayrıdır; aynı numara iki sohbette farklı kişiyi gösterebilir.
      if (thread) otherVaults.current.set(thread, vault);
      setVault((id && otherVaults.current.get(id)) || (id ? vaultAfter(data.turns.flatMap((t: Turn) => [t.question, t.answer]), data.docs.length > 0) : emptyVault()));
      setThread(id);
      setTurns(data.turns.map((t:Turn)=>({...t,answer:sanitizeCitations(t.answer)})));
      setDocs(data.docs);
      setDocId(data.docs[0]?.id || '');
      if (!id) input.current?.focus();
    } catch (e) {
      error(e);
    } finally {
      setLoading(false);
    }
  }
  async function change(t: Thread, op: string, confirmed=false) {
    if (locked&&!confirmed) return;
    if(!confirmed && ['archive','delete','purge'].includes(op)){
      setAsking({t,op});
      return;
    }
    const changes: Record<string, unknown> = {};
    if (op === 'rename') {
      const title = prompt('Sohbet adı · İsterseniz #etiket ve +dosyakodu ekleyin. Yalnız anonim kod kullanın.', t.title)?.trim();
      if (!title) return;
      changes.title = title;
    }
    if (op === 'pin') changes.pinned = !t.pinned;
    if (op === 'archive') changes.archived = !t.archived;
    try {
      await request(
        op === 'delete' || op === 'restore' || op === 'purge' ? { action: op, thread: t.id } : { action: 'update', thread: t.id, changes },
      );
      // Bekleyen silme uygulanırken ekran hâlâ kilitlidir; silinen sohbet yine de kapanmalı.
      if (op === 'delete' && thread === t.id) {
        await open('', true);
        setPanel('history');
      }
      await refresh();
      if (op === 'restore') setNote(`“${t.title}” geri alındı.`);
    } catch (e) {
      error(e);
    }
  }
  const [downloading, setDownloading] = useState(false);
  async function downloadPdf() {
    if (downloading) return;
    setDownloading(true);
    try {
      const pdf = await fetchSavedPdf(url, thread, docId);
      const link = document.createElement('a');
      link.href = URL.createObjectURL(pdf);
      link.download = 'Belge.pdf';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    } catch { setNote('PDF indirilemedi. Lütfen tekrar deneyin.'); }
    finally { setDownloading(false); }
  }
  async function attach(f?: File, name = f?.name) {
    if (!f || !name || locked || unavailable || pending || picking) return;
    setReading(true);
    setNote('Metin bu cihazda okunuyor…');
    try {
      const selected = visitor ? f : await pdfUpload.prepare(f);
      if (!selected) { setNote(''); return; }
      const { extractRaw, unreadableReason } = await import('@/lib/hukuk-ai/files');
      try {
        const skipped: number[] = [];
        const raw = await extractRaw(f, setNote, skipped);
        setPending({
          name,
          masked: maskText(raw, vault),
          origin: { name },
          original: !visitor && selected.size <= MAX_PDF && /\.pdf$/i.test(f.name) ? selected : undefined,
        });
        setNote('');
      } catch (e) {
        setNote(unreadableReason(e));
      }
    } catch {
      setNote('Belge okuyucu yüklenemedi. Bağlantınızı kontrol edip tekrar deneyin.');
    } finally {
      setReading(false);
    }
  }
  // UDF editöründen gelen belge, dosya eklenmiş gibi okunur, maskelenir ve onaya sunulur. Soru gönderilmeden bir yere gitmez.
  const [incoming, setIncoming] = useState<DocumentTransfer | null>(null);
  useEffect(() => {
    const item = takeDocument();
    if (item) setIncoming(item);
    else if (item === null) setNote('Belge aktarılamadı. UDF Editörü’nden yeniden deneyin.');
  }, []);
  useEffect(() => {
    if (!incoming || !checked || locked || unavailable || pending || picking) return;
    setIncoming(null);
    void attach(new File([incoming.text], 'belge.txt', { type: 'text/plain' }), `${incoming.title}.udf`);
  });
  // Araç Sihirbazı'ndan gönderilen dosya, elle eklenmiş gibi ve bir kez okunur.
  const received = useRef(false);
  useEffect(() => {
    if (received.current || historyStatus === 'loading' || locked || unavailable || pending || picking) return;
    const incoming = takeNobleraiFile();
    received.current = !!incoming;
    void attach(incoming);
  });
  // Onay penceresini açan düğme seçici penceresiyle birlikte kalkar; odak burada sıradaki adıma verilir.
  const dock = useRef<HTMLDivElement>(null);
  /** Eksik bilgi sorusu kutuya yazılır, imleç yanıtın yerinde bekler. Kutudaki yazı silinmez. */
  function answerMissing(text: string) {
    setDraft((old) => (old.includes(text.trim()) ? old : old.trim() ? old.trimEnd() + '\n' + text : text));
    setTimeout(() => {
      const box = input.current;
      box?.focus();
      box?.setSelectionRange(box.value.length, box.value.length);
    });
  }
  function focusNext(selector: string) {
    setTimeout(() => dock.current?.querySelector<HTMLElement>(selector)?.focus(), 60);
  }
  function approve({ text, vault: next }: Masked) {
    if (!pending) return;
    setFile({ name: pending.name, origin: pending.origin, content: text, original: pending.original, keep: pending.keep });
    setVault(next);
    setDocId('');
    setPending(null);
    setNote('');
    if (mode === modes[0]) setMode(modes[5]);
    focusNext('.hai-tasks button');
  }
  // Dosya detayındaki "Noblerai'de aç": adreste yalnız kimlikler vardır, belge burada okunup onaya sunulur.
  const linked = useRef(false);
  useEffect(() => {
    if (linked.current || !checked || locked || unavailable) return;
    const params = new URLSearchParams(location.search);
    const caseId = params.get('dosya'),
      documentId = params.get('belge');
    if (!caseId || !documentId) return;
    linked.current = true;
    params.delete('dosya');
    params.delete('belge');
    history.replaceState(history.state, '', location.pathname + (params.size ? '?' + params : ''));
    setReading(true);
    setNote('Belge bu cihazda okunuyor…');
    loadCaseDocument(guest, caseId, documentId)
      .then(({ origin, text }) => {
        setPending({ name: origin.name, origin, masked: maskText(text, vault) });
        setNote('');
      })
      .catch((e) => setNote(e instanceof Error ? e.message : 'Belge okunamadı.'))
      .finally(() => setReading(false));
  }, [checked, locked, unavailable, guest, vault]);
  async function save(text: string, format: string) {
    if (format === 'pdf') {
      setPdfText(text);
      return;
    }
    try {
      await (await import('@/lib/hukuk-ai/files')).download(text, format);
      setNote('İndirme başlatıldı.');
    } catch {
      setNote('Dosya hazırlanamadı.');
    }
  }
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setNote('Kopyalandı.');
    } catch {
      setNote('Kopyalama izni verilmedi.');
    }
  }
  async function feedback(t: Turn, value: number,reason?:string) {
    const v = t.feedback === value ? 0 : value;
    try {
      await request({ action: 'feedback', turn: t.id, value: v, reason });
      setNegative('');
      setTurns((old) => old.map((a) => (a.id === t.id ? { ...a, feedback: v } : a)));
    } catch (e) {
      error(e);
    }
  }
  const sourceOf = (t: Turn) => turns.find((item) => item.id === explained[t.id] && item.answer);
  const reviewFile = (f: ChosenDocument) => setPending({ name: f.name, origin: f.origin, original: f.original, keep: f.keep, masked: { text: f.content, vault, suspects: maskText(f.content, vault).suspects } });
  /** approved: önizlemede onaylanan veya daha önce gönderilen soru; sunucunun reddedeceği içerik yine geçmez. */
  async function send(raw = draft, work = mode, approved = false, explain?: Turn) {
    if (locked || active.current || joined) return;
    const q = raw.trim() || (file || docId ? work : '');
    if (!q) return;
    if (unavailable && (explain || !lawOnly(q))) {
      if (exhausted) setNote('Soru hakkınız doldu. Yalnız madde metnini soran soruları gönderebilirsiniz (örnek: TBK 347).');
      return;
    }
    if(!thread && !file && !docId && !turns.length && /^(selam|merhaba|özetle)[.! ]*$/iu.test(q)){
      setNote('Merhaba. Bir hukuk sorusu yazın veya özetlemek için bir belge ekleyin.');return;
    }
    if (!checked) {
      if (!initialized.current && !visitor) {
        setNote('Tercihleriniz yükleniyor. Lütfen tekrar deneyin.');
        void refresh().catch(error);
        return;
      }
      setPermissions(true);
      return;
    }
    // Kişisel bilgi içeren soru gönderilmez; maskelenmiş hâli önce gösterilir.
    const masked = maskText(q, vault);
    const added = !approved && [...tagsIn(masked.text)].some((tag) => !q.includes(tag));
    // Yalnız "Ödeme Emri" gibi büyük harfli genel ifadeler küçültüldüyse gizlenecek bilgi yoktur.
    const plain = !approved && masked.text.toLocaleLowerCase('tr-TR') === q.toLocaleLowerCase('tr-TR') && !privacyRanges(masked.text).length;
    const question = plain ? masked.text : q;
    // Ad olabilecek sözcük veya zıt sıfatla geçen kişi varsa da soru önce gösterilir.
    if (added || privacyRanges(question).length || (!approved && (masked.suspects?.length || roleConflicts(masked.text, masked.vault).length))) {
      setDraft(q);
      setMode(work);
      setMasking(masked);
      return;
    }
    if (!explain && file && sanitize(file.content) !== file.content) {
      reviewFile({ ...file, content: sanitize(file.content) });
      setNote('Belgedeki tanımlayıcılar maskelendi. Yeniden kontrol edin.');
      return;
    }
    if (!explain && file && sensitive(file.content)) {
      reviewFile(file);
      setNote('Belgede hassas bilgi olabilir. Kişisel bilgileri kaldırıp yeniden onaylayın.');
      return;
    }
    if (needsCheck && challenge && !proof) {
      setNote('Soru göndermek için güvenlik kutusunu işaretleyin.');
      return;
    }
    const id = crypto.randomUUID(),
      ctrl = new AbortController();
    active.current = ctrl;
    const item: Turn = { id, question, answer: '', mode: work, state: 'pending', sources: [] };
    const origin = explain ? origins[explain.id] : file ? file.origin : origins[docId];
    if (explain) setExplained((old) => ({ ...old, [id]: explain.id }));
    if (origin) setOrigins((old) => ({ ...old, [id]: origin }));
    const read = explain ? facts[explain.id] : file ? deadlineFacts(file.content) : facts[docId];
    if (read) setFacts((old) => ({ ...old, [id]: read }));
    let final = false;
    let partial = '';
    let until: number | undefined;
    const patch = (values: Partial<Turn>) =>
      setTurns((old) => old.map((a) => (a.id === id ? { ...a, ...values } : a)));
    follow.current = false;
    moved.current = false;
    setAsked(id);
    setRevealing('');
    setStage('');
    setAway(false);
    setBusy(true);
    setNote('');
    select('');
    if (!explain) setDraft('');
    // Gönderirken kutu kapanır; tarayıcı kapatılan alanın odaktan çıktığını bildirmez.
    setWriting(false);
    setTurns((old) => [...(old.at(-1)?.state==='failed' && old.at(-1)?.question===question ? old.slice(0,-1) : old), item]);
    try {
      setProof('');
      const r = await fetch(endpoint, {
        method: 'POST',
        signal: ctrl.signal,
        headers: { 'content-type': 'application/json', 'x-turnstile-token': proof },
        body: JSON.stringify({
          action: 'ask',confirmNames: false,
          prior: visitor
            ? turns
                .filter((t) => t.state === 'done')
                .slice(-3)
                .map((t) => ({ question: t.question, answer: t.answer.slice(0, 12000) }))
            : undefined,
          thread: thread || undefined,
          request: id,
          question,
          mode: work,
          branch,
          anonymous: checked,
          backup,
          explain: explain && (visitor ? { answer: explain.answer, seal: explain.seal } : explain.id),
          document: file && !explain ? { name: anonymousName(file.name), content: file.content,
            originalPdfBytes: !visitor && file.keep ? file.original?.size : undefined } : undefined,
          docId: (!file && !explain && docId) || undefined,
        }),
      });
      if(r.status===403 && needsCheck)setChallenge(true);
      if(r.ok)setChallenge(false);
      if(visitor && r.status===429)void refresh().catch(error);
      if (!r.ok || !r.body || !r.headers.get('content-type')?.includes('text/event-stream'))
      {
        const refused = await r.json().catch(() => null);
        if (refused?.retryAfter > 0) until = Date.now() + refused.retryAfter * 1000;
        throw Error(refused?.error || 'Oturumunuzu kontrol edin.');
      }
      const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
      let rest = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const frames = (rest + value).split('\n\n');
        rest = frames.pop() || '';
        for (const frame of frames) {
          if (!frame.startsWith('data: ')) continue;
          const d = JSON.parse(frame.slice(6));
          if (d.error) throw Error(d.error);
          if (d.stage) setStage(stageText(d.stage));
          if (d.token) {
            partial += d.token;
            patch({ answer: partial });
            setArrived(id);
            if (stillMotion()) setSpoken(exportText(partial));
            else setRevealing(id);
          }
          if (d.thread) {
            final = true;
            setThread(d.thread);
            patch({ state: d.state, sources: d.sources, seal: d.seal, backup: d.backup });
            if (file && !visitor && !explain && d.attachmentFailed) {
              setNote('Yanıt kaydedildi ancak PDF ve metni kaydedilemedi. Belgeyi tekrar ekleyebilirsiniz.');
              setFile(undefined);
            } else if (file && !visitor && !explain) {
              let pdf = false;
              if (file.keep && file.original) {
                setNote('Seçilen PDF kaydediliyor…');
                try {
                  const original = file.original;
                  for (let offset = 0; offset < original.size; offset += PART_BYTES) {
                    const query = new URLSearchParams({ thread: d.thread, docId: id, part: String(offset / PART_BYTES) });
                    const response = await fetch(url + '?' + query, {
                      method: 'PUT', headers: { 'x-document-owner': owner }, signal: ctrl.signal,
                      body: original.slice(offset, offset + PART_BYTES, 'application/octet-stream'),
                    });
                    if (!response.ok) throw Error();
                    pdf = (await response.json()).complete === true;
                  }
                  if (!pdf) throw Error();
                  setNote('Seçilen PDF sohbetinize kaydedildi.');
                } catch {
                  setNote('Yanıt ve belge metni kaydedildi. Seçilen PDF kaydı doğrulanamadı.');
                }
              }
              setDocs((old) => [{ id, name: anonymousName(file.name), pdf, removable: /\.pdf$/i.test(file.name) }, ...old]);
              setDocId(id);
              setFile(undefined);
            }
          }
        }
      }
      if (!final) throw Error('Yanıt akışı yarıda kesildi.');
    } catch (e) {
      setRevealing('');
      if (partial) patch({ state: 'unsaved' });
      else {
        // Neden yalnız sorunun altında yazar; aşağıda ikinci bir uyarı çıkmaz.
        patch({ state: 'failed', until, failure: ctrl.signal.aborted ? 'Yanıt durduruldu.' : e instanceof TypeError ? 'Bağlantı kurulamadı. İnternetinizi kontrol edip tekrar deneyin.' : e instanceof Error ? e.message : undefined });
      }
      if (partial && ctrl.signal.aborted) setNote('Yanıt durduruldu.');
      else if (partial) error(e);
    } finally {
      active.current = null;
      setBusy(false);
      refresh().catch(error);
    }
  }
  const today = Date.parse(dayFormat.format(new Date()));
  const buckets = useMemo(() => {
    const result = groups.map(() => [] as Thread[]);
    const needle = search.trim().toLocaleLowerCase('tr');
    for (const t of threads) {
      const labels=historyLabels(t.title);
      if ((!tag || labels.includes(tag)) && (!caseCode || labels.includes(caseCode)) && t.archived === archive && t.title.toLocaleLowerCase('tr').includes(needle))
        result[group(t, today)].push(t);
    }
    return result;
  }, [archive, search, threads, today,tag,caseCode]);
  const labels=useMemo(()=>Array.from(new Set(threads.flatMap(t=>historyLabels(t.title)))).sort(),[threads]);
  const toggle = (s: string) => setPanel((p) => (p === s ? '' : s));
  const answered = turns.filter(t=>t.answer);
  const chatText = (real: boolean | null) => answered.map((t) => {
    const text = 'Siz\n' + t.question + '\n\nNoblerai\n' + exportText(t.answer);
    return real ? restoreText(text, vault) : text;
  }).join('\n\n');
  const all = answered.length > 0;
  const saveChat = (format: string) => withChoice(answered, (real) => void save(chatText(real), format));
  const title = current?.title || (turns.length ? threadTitle(turns[0].question, turns[0].answer, turns[0].mode) : '');
  const Brand = compact ? 'strong' : 'h1';
  const card = ([Glyph, at, name, desc, example]: (typeof choices)[number]) => (
    <button
      key={name}
      type="button"
      disabled={unavailable}
      aria-pressed={mode === modes[at]}
      onClick={() => {
        setMode(modes[at]);
        // Kullanıcının yazdığı metin korunur; örnek yalnız boş alana yazılır.
        setDraft((old) => (old.trim() ? old : example));
        input.current?.focus();
      }}
    >
      <Glyph />
      <span>
        {name}
        <small>{desc}</small>
      </span>
    </button>
  );
  if(privacy)return <section className="mx-auto h-full max-w-2xl space-y-5 overflow-auto p-5">
    <h2 className="text-xl font-semibold">Gizlilik ve veri</h2>
    <h3 className="font-semibold">Saklama</h3>
    <ul className="list-disc pl-5">
      <li>{visitor?'Misafir sohbeti sayfadan ayrıldığınızda temizlenir. Deneme sayacı ayrıca tutulur.':'Sorular, yanıtlar ve çıkarılan belge metinleri hesabınıza kaydedilir. Geçmişten çöp kutusuna taşıyabilir, oradan kalıcı olarak silebilirsiniz.'}{!visitor && <> Saklama süreleri için <a className="underline" href="/bilgi#kvkk" target="_blank" rel="noreferrer">kişisel veriler sayfasına</a> bakın.</>}</li>
      <li>{visitor?'Yedek tercihleri bu tarayıcıda saklanır.':'Yedek tercihi hesabınızda saklanır.'}</li>
    </ul>
    <h3 className="font-semibold">Dış hizmette inceleme</h3>
    <ul className="list-disc pl-5"><li>Soru, sohbet bağlamı ve seçilen belgenin onayladığınız metni veya kesitleri Google’ın yapay zekâ hizmetine (Gemini, yanıt vermezse Gemma) iletilir.</li>
      <li><strong>İçerik incelenebilir ve model geliştirmek için saklanabilir.</strong> Bunu kapatan bir hesap seçeneği yoktur. Yalnız anonim içerik paylaşın.</li></ul>
    <h3 className="font-semibold">Yedek model</h3>
    <label className="flex gap-2"><input type="checkbox" checked={nextBackup} onChange={e=>setNextBackup(e.target.checked)}/>
    {backupChoice}</label>
    <a href="/bilgi#kvkk" target="_blank" rel="noreferrer" className="underline">Veri işleme bilgileri</a>
    {choiceError&&<p role="alert">{choiceError}</p>}
    <div className="flex gap-4"><button disabled={savingChoice} onClick={()=>setPrivacy(false)}>Geri dön</button>
    <button className="rounded-lg border p-2" disabled={savingChoice} onClick={()=>void acceptChoice(nextBackup)}>Tercihi kaydet</button></div>
  </section>;
  return (
    <LawSource.Provider value={visitor ? '/api/visitor/noblerai' : '/api/hukuk-ai/workspace'}>
    {pdfUpload.dialog}
    <section
      data-large={prefs.large}
      className={compact ? 'hai hai-compact' : fullscreen ? 'hai hai-full' : 'hai'}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          if (!panel) setFullscreen(false);
          setPanel('');
        }
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        void attach(e.dataTransfer.files[0]);
      }}
    >
      {leaving && <WorkspaceDialog label="Sohbetiniz silinecek" close={()=>{leave('');setLeaveNote('')}}>
        <div className="hai-leave rounded-xl bg-[var(--surface)] p-5">
          <h2 className="hai-h">Sohbetiniz silinecek. Devam edilsin mi?</h2>
          <p className="my-4">Misafir sohbetleri kaydedilmez; bu sohbeti daha sonra geri getiremezsiniz.</p>
          {leaveNote && <p role="status" className="mb-4">{leaveNote}</p>}
          <div className="hai-leave-actions">
            <button type="button" onClick={()=>{leave('');setLeaveNote('')}}>İptal</button>
            {all && <button type="button" onClick={()=>withChoice(answered,async(real)=>{
              setLeaveNote('PDF hazırlanıyor…');
              try{await (await import('@/lib/hukuk-ai/files')).download(chatText(real),'pdf');setLeaveNote('PDF indirildi. Şimdi devam edebilirsiniz.')}
              catch{setLeaveNote('PDF hazırlanamadı. Sohbetiniz korunuyor.')}
            })}>Önce PDF olarak indir</button>}
            <button type="button" className="hai-main" onClick={()=>{
              const target=leaving;leave('');setLeaveNote('');
              if(target==='new')void open();
              else {setTurns([]);setFile(undefined);setDraft('');setTimeout(()=>location.assign(target),50)}
            }}>Devam et</button>
          </div>
        </div>
      </WorkspaceDialog>}
      {permissions && (
        <Permission
          visitor={!!visitor}
          initial={backup}
          onAccept={acceptChoice}
          pending={savingChoice}
          error={choiceError}
          onCancel={() => {
            if (savingChoice) return;
            setChoiceError('');
            // Yüzen pencerede vazgeçmek açık sayfadan çıkarmaz; soru gönderilirken izin yeniden istenir.
            if (checked || compact) setPermissions(false);
            else location.assign('/dashboard');
          }}
        />
      )}
      {picking && (
        <DocumentPicker
          guest={guest}
          mask={(text) => maskText(text, vault)}
          close={() => setPicking(false)}
          onPick={(document) => {
            setPicking(false);
            setPending(document);
          }}
        />
      )}
      {pending && (
        <MaskReview
          title="Belgeyi kontrol edin"
          intro={
            <p className="hai-origin">
              <b>{pending.name}</b>
              {pending.masked.text.startsWith('Okunamayan PDF sayfaları:') &&
                <strong role="alert" className="block">{pending.masked.text.split('\n')[0]} Yalnızca okunan sayfalar incelenecek.</strong>}
              {pending.origin.caseTitle && <> · {[pending.origin.caseCode, pending.origin.caseTitle].filter(Boolean).join(' · ')}</>}
            </p>
          }
          label="Gönderilecek metin"
          note="Onayladıktan sonra yapılacak işlemi seçersiniz. Bu pencerede hiçbir şey gönderilmez."
          action="Kontrol ettim, devam et"
          initial={pending.masked}
          close={() => {setPending(null);focusNext('.hai-from-case')}}
          approve={approve}
        />
      )}
      {masking && (
        <MaskReview
          title="Soruyu kontrol edin"
          label="Gönderilecek soru"
          note="Soru, aşağıdaki düğmeye bastığınızda bu hâliyle gönderilir."
          action="Maskeli soruyu gönder"
          rows={4}
          limit={4000}
          initial={masking}
          close={() => {setMasking(null);focusNext('form textarea')}}
          approve={(result) => {
            setMasking(null);
            setVault(result.vault);
            // Güvenlik kutusu gibi bir nedenle gönderilemezse kutuda maskeli metin kalır.
            setDraft(result.text);
            void send(result.text, mode, true);
          }}
        />
      )}
      {exporting && (
        <ExportChoice
          text={exporting.text}
          vault={vault}
          close={() => setExporting(null)}
          choose={(real) => {
            setExporting(null);
            exporting.run(real);
          }}
        />
      )}
      {drafts.dialog}
      {readingAnswer && <RealValues.Provider value={revealed.has(readingAnswer.id) ? vault : null}><ReadAnswer answer={readingAnswer.answer} close={() => setReadingAnswer(null)} /></RealValues.Provider>}
      {pdfText !== null && <PdfEditor initial={pdfText} close={() => setPdfText(null)} />}
      {removingPdf && <ConfirmDialog title="PDF ekini sil" action="Kalıcı olarak sil" destructive
        cancel={() => setRemovingPdf(false)} confirm={async () => {
          setRemovingPdf(false);
          setLoading(true);
          try {
            await request({action:'removePdf', thread, docId});
            setDocs(old => old.filter(d => d.id !== docId));
            setDocId('');
            setNote('PDF eki silindi. Sohbetiniz korundu.');
          } catch (e) { error(e); } finally { setLoading(false); }
        }}>
        <p>Seçili PDF’nin sohbet kopyası ve çıkarılan metni kalıcı olarak silinsin mi? Mesajlar ve ayrıca kaydettiğiniz belgeler korunur.</p>
      </ConfirmDialog>}
      {asking && <ConfirmDialog title={asking.op==='delete'?'Sohbet çöp kutusuna taşınsın mı?':asking.op==='purge'?'Sohbet kalıcı olarak silinsin mi?':asking.t.archived?'Arşivden çıkar':'Sohbeti arşivle'}
        action={asking.op==='delete'?'Çöp kutusuna taşı':asking.op==='purge'?'Kalıcı sil':asking.t.archived?'Arşivden çıkar':'Arşivle'} destructive={asking.op!=='archive'}
        cancel={()=>setAsking(null)} confirm={()=>{setPendingChange(asking);setAsking(null)}}>
        <p className="break-words font-medium">{asking.t.title}</p>
        <p>{asking.op==='delete'?'Siz kalıcı silene kadar çöp kutusunda kalır, istediğiniz zaman geri alabilirsiniz.':asking.op==='purge'?'Sorular, yanıtlar ve ekler silinir. Ayrıca kaydettiğiniz belgeler kalır. Bu işlem geri alınamaz.':asking.t.archived?'Arşivden çıkarılsın mı?':'Sohbet arşivlensin mi?'}</p>
      </ConfirmDialog>}
      {pendingChange && <div role="status" className="flex justify-between p-3">İşlem 6 saniye sonra uygulanacak.<button type="button" onClick={()=>setPendingChange(null)}>Geri al</button></div>}
      <header className="hai-bar">
        {!visitor && (
          <Icon name="Sohbet geçmişi" run={() => toggle('history')}>
            <PanelLeft />
          </Icon>
        )}
        <Brand className="hai-brand"><PenTool aria-hidden="true" /><span className={title ? 'hai-brand-name' : undefined}>Noblerai</span>{title && <span className="hai-topic" title={title}>{title}</span>}</Brand>
        {compact ? <small className="hai-beta">Beta</small> : <a href="/bilgi#beta" className="hai-beta" title="Beta sürümü hakkında">Beta</a>}
        {!compact && <CommandPaletteTrigger className="hai-search" />}
        <Icon name="Yeni sohbet" disabled={locked} run={() => hasGuestWork?leave('new'):open()}>
          <Plus />
        </Icon>
        <Menu label="Sohbet işlemleri">
          {all && <>
            <button type="button" onClick={() => saveChat('pdf')}><Download />PDF olarak indir</button>
            <button type="button" onClick={() => saveChat('docx')}><Download />Word olarak indir</button>
            <button type="button" onClick={() => saveChat('txt')}><Download />Metin olarak indir</button>
          </>}
          {!compact && <button type="button" onClick={() => { setFullscreen(!fullscreen); setPanel(''); }}>
            {fullscreen ? <Minimize2 /> : <Maximize2 />}{fullscreen ? 'Tam ekrandan çık' : 'Tam ekran'}
          </button>}
          <button type="button" aria-pressed={panel === 'review'} onClick={() => { select(''); toggle('review'); }}><FileSearch />İnceleme</button>
          {admin && <button type="button" onClick={() => toggle('admin')}><Settings2 />Yönetim</button>}
        </Menu>
        {!compact && guest && !guest.signedIn && <a className="login-action" href="/login?switch=1">Giriş Yap</a>}
      </header>
      <div className="hai-body">
        {panel && <button className="hai-shade" aria-label="Paneli kapat" onClick={() => setPanel('')} />}
        {panel === 'history' && (
          <aside className="hai-side">
            <div className="hai-row">
              <b>Sohbetler</b>
              <Icon name="Geçmişi kapat" run={() => setPanel('')}>
                <X />
              </Icon>
            </div>
            <button className="hai-main" disabled={locked} onClick={() => hasGuestWork?leave('new'):open()}>
              <Plus />
              Yeni sohbet
            </button>
            {!bin && <><label className="hai-row">
              <Search />
              <input
                type="search"
                aria-label="Sohbet ara"
                placeholder="Sohbet ara"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            <details>
              <summary>Etiket ve dosya {tag} {caseCode}</summary>
              <small>Adını değiştir ile #etiket ve +dosyakodu ekleyin. Yalnız anonim kod kullanın.</small>
              <select aria-label="Etiket" value={tag} onChange={e=>setTag(e.target.value)}>
                <option value="">Tüm etiketler</option>
                {labels.filter(s=>s.startsWith('#')).map(s=><option key={s}>{s}</option>)}
              </select>
              <select aria-label="Dosya kodu" value={caseCode} onChange={e=>setCaseCode(e.target.value)}>
                <option value="">Tüm dosya kodları</option>
                {labels.filter(s=>s.startsWith('+')).map(s=><option key={s}>{s}</option>)}
              </select>
            </details>
            <button onClick={() => setArchive(!archive)}>
              <Archive />
              {archive ? 'Tüm sohbetlere dön' : 'Arşiv'}
            </button></>}
            <button onClick={() => setBin(!bin)}>
              {bin ? <ArrowLeft /> : <Trash2 />}
              {bin ? 'Sohbetlere dön' : 'Çöp Kutusu' + (trash.length ? ` (${trash.length})` : '')}
            </button>
            {bin && historyStatus === 'ready' && (
              <>
                <p>{trash.length ? 'Sohbetler siz kalıcı silene kadar burada kalır.' : 'Çöp kutusu boş.'}</p>
                {trash.map((t) => (
                  <div key={t.id} className="hai-thread">
                    <p className="break-words font-medium">
                      {t.title}
                      <small className="block font-normal">{new Date(t.deletedAt).toLocaleString('tr-TR',{timeZone:'Europe/Istanbul',dateStyle:'short',timeStyle:'short'})} tarihinde silindi</small>
                    </p>
                    <div className="flex flex-wrap gap-1">
                      <button disabled={locked} onClick={() => change(t, 'restore')}>
                        <RotateCcw />Geri al<span className="sr-only">: {t.title}</span>
                      </button>
                      <button disabled={locked} onClick={() => change(t, 'purge')}>
                        <Trash2 />Kalıcı sil<span className="sr-only">: {t.title}</span>
                      </button>
                    </div>
                  </div>
                ))}
              </>
            )}
            {historyStatus === 'loading' && (
              <div className="hai-wait" role="status">
                Sohbetler yükleniyor…
                <i />
                <i />
                <i />
              </div>
            )}
            {historyStatus === 'error' && (
              <button
                onClick={() => {
                  setHistoryStatus('loading');
                  setNote('');
                  void refresh().catch(error);
                }}
              >
                Geçmişi yeniden yükle
              </button>
            )}
            {!bin && historyStatus === 'ready' && !buckets.some((b) => b.length) && (
              <p>
                {search
                  ? 'Eşleşen başlık yok.'
                  : archive
                    ? 'Arşiv boş.'
                    : 'İlk yanıtınızdan sonra sohbetiniz burada görünecek.'}
              </p>
            )}
            {!bin && groups.map((label, i) => {
              const items = buckets[i];
              return items.length ? (
                <div key={label}>
                  <h2 className="hai-h">{label}</h2>
                  {items.map((t) => (
                    <div key={t.id} className={'hai-thread ' + (t.id === thread ? 'is-active' : '')}>
                      <button disabled={locked} title={t.title} onClick={() => open(t.id)}>
                        <span>{t.title}</span>
                      </button>
                      <time dateTime={t.updated_at} title={new Date(t.updated_at).toLocaleString('tr-TR',{timeZone:'Europe/Istanbul',dateStyle:'long',timeStyle:'short'})}>{threadDate(t.updated_at)}</time>
                      <div className="hai-thread-icons">
                        {threadActions(t).map(([name, op, Glyph]) => (
                          <Icon key={op} disabled={locked} name={name} run={() => change(t, op)}><Glyph /></Icon>
                        ))}
                      </div>
                      <Menu label={'Sohbet işlemleri: ' + t.title} className="hai-thread-menu" disabled={locked}>
                        {threadActions(t).map(([name, op, Glyph]) => (
                          <button key={op} type="button" onClick={() => change(t, op)}><Glyph />{name}</button>
                        ))}
                      </Menu>
                    </div>
                  ))}
                </div>
              ) : null;
            })}
            <small>
              {(visitor ? 'Kalan deneme hakkı ' : 'Bugün kalan ') + quota}
            </small>
          </aside>
        )}
        <div className="hai-center" data-empty={blankChat || undefined}>
          <div
            className="hai-feed"
            ref={feed}
            onScroll={(e) => {
              const el = e.currentTarget;
              setAway(el.scrollHeight - el.scrollTop - el.clientHeight >= 55 && turns.length > 0);
            }}
            onWheel={() => { moved.current = true; }}
            onTouchMove={() => { moved.current = true; }}
            onKeyDown={() => { moved.current = true; }}
            onPointerDown={() => { moved.current = true; }}
          >
            {blankChat ? (
              <div className="hai-intro">
                <h2>Bugün neyi inceleyelim?</h2>
                <p>Hukuki bir soru sorabilir, bir belgeyi inceleyebilir veya dilekçe taslağı hazırlayabilirsiniz.</p>
              </div>
            ) : (
              turns.map((t) => (
                <article key={t.id} className={t.id === asked ? 'hai-asked' : undefined}>
                  <div className="hai-question">{t.question}</div>
                  <div className="hai-tools end">
                    <Icon name="Soruyu kopyala" run={() => copy(t.question)}>
                      <Copy />
                    </Icon>
                    <Icon
                      disabled={locked}
                      name="Soruyu düzenleyip yeniden gönder"
                      run={() => {
                        setDraft(t.question);
                        setMode(t.mode);
                        input.current?.focus();
                        setNote('Düzenleyip gönderdiğiniz soru yeni bir mesaj olarak eklenir.');
                      }}
                    >
                      <PenLine />
                    </Icon>
                  </div>
                  <div className="hai-by" role={t.state === 'pending' ? 'status' : undefined}>
                    {t.state === 'pending' || t.id === revealing ? <WritingPen /> : <PenLine aria-hidden="true" />}
                    Noblerai{t.state === 'pending' && !t.answer ? ' · ' + (stage || 'Yanıt hazırlanıyor…') : ''}
                  </div>
                  {t.answer && <><RealValues.Provider value={revealed.has(t.id) ? vault : null}><AskMissing.Provider value={{ ask: answerMissing, disabled: locked || joined }}><RevealingAnswer text={t.answer} running={t.id === revealing} onStep={watchEnd} onDone={() => finishReveal(t)} /></AskMissing.Provider></RealValues.Provider>
                    {t.id !== revealing && <TagNote text={t.answer} vault={vault} shown={revealed.has(t.id)} />}
                    {t.state!=='pending'&&t.id!==revealing&&needsCases(t)&&<a className={guidanceOnly(t.answer)?'hai-cases':'underline'} href={caseSearchUrl(t.question,t.answer)}>Kaynak / İçtihat Arama →</a>}
                  </>}
                  {t.backup && t.answer && t.state !== 'pending' && t.id !== revealing && <p className="hai-backup">Yedek modelle yanıtlandı</p>}
                  {t.state==='failed' && <FailedTurn message={t.failure} until={t.until} disabled={locked}
                    retry={!isPlain(t.question) || sourceOf(t) ? () => void send(t.question, t.mode, true, sourceOf(t)) : undefined} />}
                  {['partial', 'unsaved'].includes(t.state) && (
                    <p>
                      {t.state === 'partial'
                        ? 'Yanıt yarım kaldı.'
                        : 'Yanıt tamamlanmadan kesildi. Görünen metni kopyalayabilirsiniz.'}
                    </p>
                  )}
                  {t.answer && t.state !== 'pending' && t.id !== revealing && (
                    <div className="hai-tools">
                      {!guidanceOnly(t.answer) && <>
                        <button type="button" onClick={() => copy(revealed.has(t.id) ? restoreText(t.answer, vault) : t.answer)}><Copy aria-hidden="true" />Kopyala<span className="sr-only">: yanıt</span></button>
                        <button type="button" disabled={!!drafts.busy} onClick={() => withChoice([t], (real) => drafts.save(t, origins[t.id], real === null ? undefined : { vault, real }))}>Dosyaya kaydet</button>
                      </>}
                      {canExplain(t) && !guidanceOnly(t.answer) && (!visitor || t.seal) && (
                        <button type="button" title={plainCost} disabled={locked || unavailable || joined} onClick={() => void send(plainQuestion, modes[0], true, t)}>{plainLabel}</button>
                      )}
                      <Menu label="Yanıt için diğer işlemler">
                        {!guidanceOnly(t.answer) && <>
                          <button type="button" disabled={!!drafts.busy} onClick={() => withChoice([t], (real) => void drafts.petition(t, origins[t.id], real === null ? undefined : { vault, real }))}>Dilekçe olarak hazırla ↗</button>
                          <button type="button" disabled={!!drafts.busy} onClick={() => withChoice([t], (real) => void drafts.edit(t, origins[t.id], real === null ? undefined : { vault, real }))}>UDF Editörü’nde düzenle ↗</button>
                          <button type="button" onClick={() => setReadingAnswer(t)}>Okuma görünümü</button>
                        </>}
                        {restoreReport(t.answer, vault).restorable && (
                          <button
                            type="button"
                            aria-pressed={revealed.has(t.id)}
                            onClick={() => setRevealed((old) => {
                              const next = new Set(old);
                              if (!next.delete(t.id)) next.add(t.id);
                              return next;
                            })}
                          >
                            Gerçek bilgileri yerleştir
                          </button>
                        )}
                        {(!isPlain(t.question) || sourceOf(t)) && <button type="button" disabled={locked} onClick={() => void send(t.question, t.mode, true, sourceOf(t))}><RotateCcw />Yeniden oluştur</button>}
                        {/\d+\s*(gün|ay|hafta)|süre/i.test(t.answer) && <a target="_blank" rel="noopener noreferrer" href={calculatorUrl(deadlineHint([deadlineFacts(t.question), facts[t.id]], todayKey()))}>Görev ve takvim tarihi seç ↗</a>}
                        <button
                          type="button"
                          aria-pressed={panel==='review' && review?.id===t.id}
                          onClick={() => {
                            select(t.id);
                            setPanel(panel==='review' && review?.id===t.id ? '' : 'review');
                          }}
                        >
                          İnceleme
                        </button>
                        {!visitor && t.state === 'done' && (
                          <>
                            <button type="button" aria-pressed={t.feedback === 1} onClick={() => feedback(t, 1)}><ThumbsUp />Faydalı</button>
                            <button
                              type="button"
                              aria-pressed={t.feedback === -1}
                              data-keep-open=""
                              aria-expanded={t.feedback === -1 ? undefined : negative === t.id}
                              onClick={() => t.feedback===-1?void feedback(t,-1):setNegative(negative===t.id?"":t.id)}
                            >
                              <ThumbsDown />Faydalı değil
                            </button>
                            {negative===t.id&&<div role="group" aria-label="Geri bildirim nedeni">
                              {['Yanlış bilgi','Kaynak yok','Yazım','Yanlış karar numarası','Diğer'].map(reason=><button key={reason} type="button" onClick={()=>void feedback(t,-1,reason)}>{reason}</button>)}
                            </div>}
                          </>
                        )}
                      </Menu>
                    </div>
                  )}
                  {drafts.message(t.id)}
                </article>
              ))
            )}
          </div>
          <p className="sr-only" role="status">{spoken}</p>
          {away && turns.length > 0 && (
            <button
              className="hai-down"
              aria-label="Son mesaja dön"
              onClick={() => {
                if (feed.current) feed.current.scrollTop = feed.current.scrollHeight;
              }}
            >
              <ArrowDown />
            </button>
          )}
          <div className="hai-bottom" ref={dock}>
            {visitor && exhausted && !joined && (
              <div className="hai-limit" role="status">
                <h2>Üç deneme hakkınızı kullandınız.</h2>
                <p>Ücretsiz üye olun, günde 10 soru sorun. Kanun maddesi metnini (örnek: TBK 347) hak kullanmadan sorabilirsiniz.</p>
                <a className="hai-limit-cta" href="/signup?switch=1&next=/tools/hukuk-ai" target="_blank" rel="noopener noreferrer">
                  Ücretsiz üye ol<span className="sr-only"> (yeni sekmede açılır; bu sohbet korunur)</span>
                </a>
              </div>
            )}
            {visitor && (!exhausted || joined) && (
              <div className={'hai-upgrade' + (quotaError || exhausted || joined ? '' : ' is-info')}>
                <span>
                  {quotaError?'Deneme hakkınız kontrol edilemedi.':quota==='—'?'Deneme hakkınız kontrol ediliyor…':exhausted?'Deneme hakkınız bitti. Devam etmek için ücretsiz üye olun.':quota.split(' /')[0]+' deneme hakkınız kaldı.'}
                  {quotaError && <button onClick={()=>void refresh().catch(error)}>Tekrar dene</button>} Sohbet sayfadan
                  ayrıldığınızda silinir.
                </span>
                {joined ? (
                  <>
                    <a href="/tools/hukuk-ai">Hesabı aç</a>
                    {turns.some((t) => t.state === 'done') && (
                      <button disabled={locked} onClick={keep}>
                        Sohbeti hesabıma kaydet
                      </button>
                    )}
                  </>
                ) : (
                  <a href="/signup?switch=1&next=/tools/hukuk-ai" target="_blank" rel="noopener noreferrer">
                    Ücretsiz üye ol ↗
                  </a>
                )}
              </div>
            )}
            {exhausted && visitor !== 'guest' && (
              <div className="hai-upgrade" role="status">
                <span>Bugünkü hakkınız doldu. Türkiye saatiyle 00.00’da yenilenir. Kanun maddesi metnini (örnek: TBK 347) yine sorabilirsiniz.</span>
                <a href="/dashboard/pro" target="_blank" rel="noreferrer">
                  Pro’ya yükselt ↗
                </a>
              </div>
            )}
            {note && (
              <div role="status" className="hai-row">
                {note}
                <Icon name="Bildirimi kapat" run={() => setNote('')}>
                  <X />
                </Icon>
              </div>
            )}
            {(file || docId) && (
              <div className="hai-document" role="group" aria-label="Seçili belge">
                <div className="hai-strip">
                  <FileSearch aria-hidden="true" />
                  <span>
                    <b>{source?.name || docs.find((d) => d.id === docId)?.name || 'Sohbet belgesi'}</b>
                    {source?.caseTitle && <> · {[source.caseCode, source.caseTitle].filter(Boolean).join(' · ')}</>}
                  </span>
                  {!file && !visitor && docs.some(d => d.id === docId && d.removable) && (
                    <button type="button" disabled={locked} onClick={() => setRemovingPdf(true)}>PDF ekini sil</button>
                  )}
                  {file && <button type="button" disabled={locked} onClick={() => reviewFile(file)}>Metni gör</button>}
                  {!file && !visitor && docs.some((d) => d.id === docId && d.pdf) && (
                    <button type="button" disabled={locked || downloading} onClick={() => void downloadPdf()}>{downloading ? 'PDF indiriliyor…' : 'Kaydedilen PDF’yi indir'}</button>
                  )}
                  <button
                    type="button"
                    disabled={locked}
                    onClick={() => {
                      setFile(undefined);
                      setDocId('');
                      setMode(prefs.mode);
                    }}
                  >
                    Kaldır<span className="sr-only">: seçili belge</span>
                  </button>
                </div>
                {file?.original && (
                  <label className="flex items-start gap-2 text-xs leading-5">
                    <input type="checkbox" className="mt-1" checked={!!file.keep} disabled={locked}
                      onChange={(e) => setFile({ ...file, keep: e.target.checked })} />
                    Seçilen PDF’yi de Appwrite’ta (Frankfurt) sakla. Maskeleme yalnızca metne uygulanır.
                  </label>
                )}
                <div className="hai-tasks" role="group" aria-label="Belgeyle yapılacak işlemler">
                  {documentTasks.map((task) => (
                    <button key={task.id} type="button" disabled={locked || unavailable || joined} onClick={() => void send(task.question, task.mode)}>
                      {task.label}
                    </button>
                  ))}
                </div>
                <small>Her işlem 1 soru hakkı kullanır.{lowQuota && ' ' + lowQuota + '.'}</small>
              </div>
            )}
            {!file && (docs.length > 1 || (!!docs.length && !docId)) && (
              <select
                aria-label="Sohbet belgesi"
                value={docId}
                disabled={locked}
                onChange={(e) => setDocId(e.target.value)}
              >
                <option value="">Belgesiz devam et</option>
                {docs.map((d, i) => (
                  <option key={d.id} value={d.id}>
                    {docs.length - i}. {d.name}
                  </option>
                ))}
              </select>
            )}
            {hits.length>0 && <div id="noblerai-soru-uyari" role="alert" className="max-h-32 overflow-auto rounded-lg border p-2 text-sm">
              {hits.some(h=>h.high)?'Soruda kişisel veya gizli bilgi olabilir.':'Soruda kişi adı olabilir.'} Bu hâliyle gönderilmez.
              {hits.map(h=><button type="button" key={h.start} onClick={()=>{input.current?.focus();input.current?.setSelectionRange(h.start,h.end);}}>
                <mark>{h.high?'Bölümü seç ('+(h.start+1)+'–'+h.end+')':draft.slice(h.start,h.end)}</mark>
              </button>)}
              <button type="button" onClick={()=>void send()}>Maskele ve gönder</button>
            </div>}
            {/* Yeri baştan ayrılır; kutu sonradan gelince soru alanı ve sayfa kaymaz. */}
            {needsCheck && challenge && !busy && (!exhausted || freeDraft) && <div className="hai-check flex min-h-[92px] flex-col justify-end gap-1 pb-1">
              <BotCheck action="noblerai" cycle={0} onToken={setProof} />
              <small role="status">{proof ? 'Güvenlik doğrulaması tamamlandı.' : 'Güvenlik doğrulaması bekleniyor. Kutu görünürse işaretleyin.'}</small>
            </div>}
            <form
              data-rest={(!blankChat && !writing && !draft && !busy) || undefined}
              onBlur={(e) => {
                const form = e.currentTarget;
                // Düğmeye dokunulurken satır yer değiştirmesin diye kısa süre beklenir.
                setTimeout(() => { if (!form.contains(document.activeElement)) setWriting(false); }, 250);
              }}
              onSubmit={(e) => {
                e.preventDefault();
                void send();
              }}
            >
              <textarea
                rows={blankChat ? 2 : 1}
                value={draft}
                ref={input}
                disabled={locked||joined}
                maxLength={4000}
                aria-label="Hukuki soru"
                aria-invalid={hits.length > 0 || undefined}
                aria-describedby={hits.length > 0 ? 'noblerai-soru-uyari' : undefined}
                placeholder={blankChat ? 'Sorunuzu yazın veya bir belge ekleyin…' : 'Sorunuzu yazın…'}
                onFocus={() => setWriting(true)}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (
                    e.key === 'Enter' &&
                    (prefs.enter || e.ctrlKey || e.metaKey) &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing
                  ) {
                    e.preventDefault();
                    void send();
                  }
                }}
              />
              <div className="hai-row">
                <input
                  hidden
                  ref={picker}
                  type="file"
                  accept=".pdf,.docx,.udf,.zip,.txt,.jpg,.jpeg,.png"
                  onChange={(e) => {
                    void attach(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <button type="button" title={attachHint} aria-label="Belge ekle" disabled={locked||unavailable} onClick={() => picker.current?.click()}>
                  <Paperclip />
                </button>
                <button type="button" className="hai-from-case" disabled={locked||unavailable} onClick={() => setPicking(true)}>
                  <FolderOpen aria-hidden="true" />
                  Dosyadan seç
                </button>
                <label className="hai-branch" data-auto={branch === 'Otomatik' || undefined} title="Yargı kolu">
                  <Scale aria-hidden="true" />
                  <span aria-hidden="true"><i>Yargı kolu: </i>{branch}</span>
                  <select aria-label="Yargı kolu" value={branch} disabled={locked||joined} onChange={(e) => setBranch(e.target.value as Branch)}>
                    {branches.map((name) => <option key={name}>{name}</option>)}
                  </select>
                </label>
                {lowQuota && <small className="hai-left" title={visitor ? 'Kalan deneme hakkı' : 'Günlük kalan soru hakkı'}>{lowQuota}</small>}
                {busy ? (
                  <button type="button" className="hai-submit" title="Yanıtı durdur" aria-label="Yanıtı durdur" onClick={() => active.current?.abort()}>
                    <Square aria-hidden="true" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    className="hai-submit"
                    title="Gönder"
                    aria-label="Gönder"
                    disabled={(challenge && !proof) || locked || joined || (unavailable && !freeDraft) || (!draft.trim() && !file && !docId)}
                  >
                    <ArrowUp aria-hidden="true" />
                  </button>
                )}
              </div>
            </form>
            <div className="hai-consent">
              <button type="button" className="underline" onClick={() => {setChoiceError("");setNextBackup(backup);setPrivacy(true);}}>
                Veri tercihleri
              </button>{' '}
              <span className="hai-note-long">Noblerai hukuki danışmanlık vermez. Yapay zekâ hata yapabilir. Mevzuat ve karar atıflarını resmî kaynaktan doğrulayın.</span>
              <span className="hai-note-short">Hukuki danışmanlık vermez, hata yapabilir. Atıfları resmî kaynaktan doğrulayın.</span>
            </div>
          </div>
          {blankChat && (
            <div className="hai-start">
              {hideSuggestions ? (
                <button type="button" className="hai-quiet" onClick={() => toggleSuggestions(false)}><Plus />Önerileri göster</button>
              ) : (
                <>
                  <div className="hai-grid">{choices.slice(0, 4).map(card)}</div>
                  <details open={choices.slice(4).some(([, at]) => mode === modes[at]) || undefined}>
                    <summary>Diğer işlemler<ChevronDown aria-hidden="true" /></summary>
                    <div className="hai-grid">{choices.slice(4).map(card)}</div>
                    <button type="button" className="hai-quiet" onClick={() => toggleSuggestions(true)}><X />Önerileri gizle</button>
                  </details>
                </>
              )}
            </div>
          )}
        </div>
        {panel && panel !== 'history' && (
          <aside className="hai-side right">
            <div className="hai-row">
              <b>{panel === 'admin' ? 'Yönetim' : 'İnceleme'}</b>
              <Icon name="Kapat" run={() => setPanel('')}>
                <X />
              </Icon>
            </div>
            {panel === 'admin' && admin ? (
              <Admin request={request} />
            ) : (
              <>
                {review ? <Review key={review.id} text={review.answer} items={review.sources||[]} documents={docs.map(d=>d.name)}/> : <p>İncelemek için önce bir yanıt oluşturun.</p>}
              </>
            )}
          </aside>
        )}
      </div>
    </section>
    </LawSource.Provider>
  );
}

/** Yerleştirilemeyen etiketler ve emin olunamayan ekler. */
function TagNote({ text, vault, shown }: { text: string; vault: Vault; shown: boolean }) {
  const { unknown, unsure, restorable } = useMemo(() => restoreReport(text, vault), [text, vault]);
  if (restorable && !shown) return null;
  if (!restorable && !new RegExp(tagPattern).test(text)) return null;
  return (
    <div role="status" className="hai-tag-note">
      {restorable ? (
        <p>Gerçek bilgiler yalnızca bu ekranda gösteriliyor. Kayıtlı sohbet etiketli kalır.</p>
      ) : (
        <p>Etiketlerin karşılıkları bu sekmede yok. Sayfa yenilendiğinde veya başka oturumda silinir.</p>
      )}
      {unknown.length > 0 && restorable && <p>Karşılığı bilinmediği için doldurulmadı: {unknown.join(', ')}</p>}
      {shown && unsure > 0 && <p>{unsure} yerde ekin uyumundan emin olunamadı; ⚑ ile işaretlendi.</p>}
    </div>
  );
}

/** Telefonda klavye açılınca çalışma alanı görünen bölüme sığar; yazma alanı ve Gönder klavyenin üstünde kalır. */
function useKeyboardFit(enabled: boolean) {
  useEffect(() => {
    const view = window.visualViewport;
    if (!enabled || !view) return;
    const root = document.documentElement;
    let full = view.height, width = view.width;
    const fit = () => {
      if (Math.abs(view.width - width) > 40) {
        full = view.height;
        width = view.width;
      }
      const typing = document.activeElement?.matches('.hai textarea,.hai input') && view.scale < 1.05;
      if (!typing) full = Math.max(full, view.height);
      if (typing && full - view.height > 120) {
        root.style.setProperty('--hai-visible', view.height + 'px');
        root.dataset.keyboard = view.height < 320 ? 'narrow' : 'open';
        if (window.scrollY || view.offsetTop) window.scrollTo(0, 0);
      } else {
        delete root.dataset.keyboard;
      }
    };
    view.addEventListener('resize', fit);
    view.addEventListener('scroll', fit);
    return () => {
      view.removeEventListener('resize', fit);
      view.removeEventListener('scroll', fit);
      delete root.dataset.keyboard;
      root.style.removeProperty('--hai-visible');
    };
  }, [enabled]);
}

function WritingPen() {
  return (
    <svg
      className="hai-pen"
      viewBox="0 0 54 38"
      fill="none"
      aria-hidden="true"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path
        className="hai-stroke"
        pathLength="1"
        d="M3 30 Q6 24 9 29 T15 28 Q18 22 21 28 T27 27 Q30 23 33 29 L38 28"
      />
      <g className="hai-nib">
        <path fill="var(--surface)" d="M0 0 1 -7 15 -25Q17 -27 20 -24L22 -22Q23 -21 21 -18L7 -2Z" />
        <path d="M1 -7 7 -2 M13 -22 19 -16 M0 0 4 -5" />
        <path strokeWidth="3" d="M16 -22 19 -19" />
      </g>
    </svg>
  );
}
