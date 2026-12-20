'use client';
import Link from 'next/link';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import {
  BrainCircuit,  
  Paperclip,
  Copy,
  PenLine,
  ThumbsUp,
  ThumbsDown,
  BookOpen,
  Menu,
  Plus,
  AlertTriangle,
  Info,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  Scale,
  CalendarDays,
  Gavel,
  Upload,
  X,
  FileText,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { SeneceaMemoryPanel } from '@/components/tools/senecea-memory-panel';
import { SourceSplitViewer } from '@/components/tools/source-split-viewer';
import {
  AiTier,
  ClientAction,
  ChatMode,
  JurisdictionCode,
  LegalDomainCode,
  RagFeatureFlagsV1,
  RagQueryRequestV3,
  RagResponseV3,
  ResponseLanguage,
  RagSaveRequestV3,
  RagSaveResponseV3,
  ResponseDepth,
  ResponseType,
  SaveMode,
  SaveTarget,
  TemporalFields,
  UserProfileMode,
} from '@/types';

// --- Types (mirror backend RAGResponse) ------------------------------------

interface Source {
  id?: string;
  doc_id?: string;
  title?: string;
  citation?: string;
  source_type?: string;
  source_origin?: string;
  content: string;
  court_level?: string;
  court?: string;
  madde_no?: string;
  article_no?: string;
  source_anchor?: string;
  page_no?: number;
  char_start?: number;
  char_end?: number;
  source_url?: string;
  citation_date?: string;
  issuing_authority?: string;
  decision_no?: string;
  reference_no?: string;
  authority_score?: number;
  final_score?: number;
  recency_score?: number;
  support_span?: number;
  citation_confidence?: number;
  quality_source_class?: string;
  version_type?: string;
  aym_warning?: string;
  collected_at?: string;
}

interface AnswerSentence {
  sentence_id: number;
  text: string;
  source_refs: number[];
  is_grounded: boolean;
}

interface LegalDisclaimer {
  disclaimer_text: string;
  severity: 'info' | 'warning' | 'critical';
  requires_expert: boolean;
  disclaimer_types: string[];
}

interface LeheNotice {
  is_applicable: boolean;
  law_domain: string;
  event_date?: string;
  decision_date?: string;
  event_doc_count?: number;
  decision_doc_count?: number;
  reason?: string;
  legal_basis?: string;
}

interface CostEstimate {
  model_id: string;
  tier: number;
  input_tokens: number;
  output_tokens: number;
  total_cost_usd: number;
  cached: boolean;
  rate_per_1m_in: number;
  rate_per_1m_out: number;
}

interface RagResponse extends RagResponseV3 {
  sources: Source[];
  answer_sentences: AnswerSentence[];
  tier?: number;
  legal_disclaimer?: LegalDisclaimer;
  temporal_fields?: TemporalFields;
  lehe_kanun_notice?: LeheNotice;
  cost_estimate?: CostEstimate;
  aym_warnings?: { doc_id: string; warning_text: string }[];
}

interface RagUiError {
  message: string;
  code?: string;
  suggestions?: string[];
  intentClass?: string;
  strictGrounding?: boolean;
}

interface UploadedDocumentItem {
  doc_id: string;
  file_name: string;
  selected: boolean;
  warnings: string[];
}

interface ThreadBootstrapResponse {
  thread_id: string;
  user_message_id: string;
  case_id?: string | null;
}

interface ThreadAssistantResponse {
  thread_id: string;
  assistant_message_id: string;
}

interface UploadDocumentResponse {
  doc_id: string;
  file_name: string;
  warnings?: string[];
}

interface ThreadMessageItem {
  id: string;
  role: 'user' | 'assistant' | string;
  content: string;
  created_at?: string;
  model_used?: string | null;
}

interface ThreadListItem {
  id: string;
  title: string;
  case_id?: string | null;
  chat_mode?: string | null;
  last_message_at?: string;
  latest_user_message?: string;
  latest_assistant_message?: string;
  message_count?: number;
}

interface SavedOutputItem {
  id: string;
  title?: string | null;
  content?: string | null;
  output_type?: string | null;
  output_kind?: string | null;
  case_id?: string | null;
  version_no?: number | null;
  parent_output_id?: string | null;
  is_final?: boolean | null;
  created_at?: string | null;
}

interface ClientDraftItem {
  id: string;
  status: 'draft' | 'approved' | 'archived' | string;
  title?: string | null;
  contentPreview?: string | null;
  updatedAt?: string | null;
}

type AssistantFeedbackReaction = 'like' | 'dislike';

// --- Tier badge ------------------------------------------------------------

const TIER_LABELS: Record<number, { label: string; color: string }> = {
  1: { label: 'Hazır Cevap', color: 'bg-emerald-100 text-emerald-800' },
  2: { label: 'Düşünceli', color: 'bg-blue-100 text-blue-800' },
  3: { label: 'Uzman', color: 'bg-indigo-100 text-indigo-800' },
  4: { label: 'Muazzam', color: 'bg-amber-100 text-amber-800' },
};

const TIER_OPTIONS: Array<{
  value: AiTier;
  tier: number;
  label: string;
  description: string;
  modelHint: string;
  badgeColor: string;
}> = [
  {
    value: AiTier.HAZIR_CEVAP,
    tier: 1,
    label: 'Hazır Cevap',
    description: 'Anlik hizli taslak',
    modelHint: 'Gemini 2.5 Flash Lite',
    badgeColor: 'bg-emerald-100 text-emerald-800',
  },
  {
    value: AiTier.DUSUNCELI,
    tier: 2,
    label: 'Düşünceli',
    description: 'Hiz-dogruluk dengesi',
    modelHint: 'Gemini 2.5 Flash',
    badgeColor: 'bg-blue-100 text-blue-800',
  },
  {
    value: AiTier.UZMAN,
    tier: 3,
    label: 'Uzman',
    description: 'Derin analiz',
    modelHint: 'Gemini 3 Flash Preview',
    badgeColor: 'bg-indigo-100 text-indigo-800',
  },
  {
    value: AiTier.MUAZZAM,
    tier: 4,
    label: 'Muazzam',
    description: 'Maksimum muhakeme',
    modelHint: 'Gemini 2.5 Pro',
    badgeColor: 'bg-amber-100 text-amber-800',
  },
];

type LeftPaneTab = 'files' | 'history' | 'search' | 'templates';
type InspectorTab = 'sources' | 'documents' | 'research' | 'settings';

const TEMPLATE_PROMPTS = [
  'Tahliye taahhutnamesi gecerlilik sartlarini ve Yargıtay kriterlerini acikla.',
  'Rekabet yasagi sozlesmesi için hukuka uygunluk checklisti hazirla.',
  'Ihtarname taslagi için zorunlu maddeleri adim adim sirala.',
  'Is sozlesmesi feshi oncesi risk analizi sorulari uret.',
];

type UploadStage = 'idle' | 'yukleniyor' | 'metin_cikariliyor' | 'indeksleniyor' | 'hazir' | 'iptal_edildi';
type ResearchStage = 'arastiriliyor' | 'emsal_araniyor' | 'derleniyor' | 'kaynaklar_hazirlaniyor';

const RESEARCH_STAGE_ORDER: ResearchStage[] = [
  'arastiriliyor',
  'emsal_araniyor',
  'derleniyor',
  'kaynaklar_hazirlaniyor',
];

const RESEARCH_STAGE_LABEL: Record<ResearchStage, string> = {
  arastiriliyor: 'Araştırılıyor',
  emsal_araniyor: 'Emsal aranıyor',
  derleniyor: 'Derleniyor',
  kaynaklar_hazirlaniyor: 'Kaynaklar hazırlanıyor',
};

const UPLOAD_STAGE_LABEL: Record<UploadStage, string> = {
  idle: 'Hazir',
  yukleniyor: 'Yükleniyor',
  metin_cikariliyor: 'Metin cikariliyor',
  indeksleniyor: 'Indeksleniyor',
  hazir: 'Hazir',
  iptal_edildi: 'İptal edildi',
};

const UPLOAD_STAGE_ORDER: UploadStage[] = ['yukleniyor', 'metin_cikariliyor', 'indeksleniyor', 'hazir'];

// --- Component -------------------------------------------------------------

const CHAT_MODE_LABELS: Record<ChatMode, string> = {
  [ChatMode.GENERAL_CHAT]: 'Genel Mod',
  [ChatMode.DOCUMENT_ANALYSIS]: 'Belgeli Mod',
};

const RESPONSE_TYPE_LABELS: Record<ResponseType, { label: string; color: string }> = {
  [ResponseType.LEGAL_GROUNDED]: {
    label: 'Kaynaklı Hukuki Yanıt',
    color: 'bg-emerald-100 text-emerald-800',
  },
  [ResponseType.SOCIAL_UNGROUNDED]: {
    label: 'Sosyal / Kaynaksız Yanıt',
    color: 'bg-slate-100 text-slate-600',
  },
};

const CITATION_STRENGTH_COLOR: Record<string, string> = {
  Yuksek: 'text-green-700',
  Orta: 'text-amber-700',
  Dusuk: 'text-red-700',
};

const SOURCE_CLASS_LABEL: Record<string, string> = {
  kanun: 'Kanun',
  ictihat: 'Ictihat',
  ikincil_kaynak: 'Ikincil',
  kullanici_notu: 'Kullanici',
};

const DEFAULT_FEATURE_FLAGS: RagFeatureFlagsV1 = {
  strict_grounding_v2: true,
  tier_selector_ui: true,
  router_hybrid_v3: true,
  save_targets_v2: true,
  client_translator_draft: true,
  memory_dashboard_v1: false,
};

const COMPOSER_MIN_VISIBLE_LINES = 3;
const COMPOSER_MAX_VISIBLE_LINES = 6;

const DISLIKE_REASON_OPTIONS = [
  { value: 'alakasiz', label: 'Alakasiz' },
  { value: 'yanlis', label: 'Yanlis' },
  { value: 'eksik', label: 'Eksik' },
  { value: 'belirsiz', label: 'Belirsiz' },
  { value: 'diger', label: 'Diger' },
] as const;

const JURISDICTION_OPTIONS: Array<{ value: JurisdictionCode; label: string }> = [
  { value: 'TR', label: 'Turkiye' },
  { value: 'DE', label: 'Almanya' },
  { value: 'EU', label: 'AB' },
  { value: 'US', label: 'ABD' },
  { value: 'OTHER', label: 'Diger' },
];

const LEGAL_DOMAIN_OPTIONS: Array<{ value: LegalDomainCode; label: string }> = [
  { value: 'genel', label: 'Genel' },
  { value: 'ceza', label: 'Ceza' },
  { value: 'is', label: 'Is Hukuku' },
  { value: 'kira', label: 'Kira' },
  { value: 'aile', label: 'Aile' },
  { value: 'ticaret', label: 'Ticaret' },
  { value: 'tuketici', label: 'Tuketici' },
  { value: 'vergi', label: 'Vergi' },
  { value: 'kvkk_gdpr', label: 'KVKK/GDPR' },
];

const USER_PROFILE_OPTIONS: Array<{ value: UserProfileMode; label: string }> = [
  { value: 'vatandas', label: 'Vatandas' },
  { value: 'kobi', label: 'KOBI' },
  { value: 'ik_uzmani', label: 'IK Uzmani' },
  { value: 'sozlesme_yoneticisi', label: 'Sözleşme Yoneticisi' },
  { value: 'avukat', label: 'Avukat' },
];

const RESPONSE_LANGUAGE_OPTIONS: Array<{ value: ResponseLanguage; label: string }> = [
  { value: 'tr', label: 'TR' },
  { value: 'en', label: 'EN' },
];

const SENECEA_ACTIVE_THREAD_STORAGE_KEY = 'senecea:active-thread-id';
const SENECEA_SAVE_HISTORY_KEY = 'senecea:save-history';
const SENECEA_PRIVACY_TRAINING_KEY = 'senecea:privacy:allow-training';
const SENECEA_PRIVACY_EXTERNAL_KEY = 'senecea:privacy:allow-external';
const SENECEA_PRIVACY_MASK_KEY = 'senecea:privacy:auto-mask';
const EDITOR_LOCAL_DOCUMENT_INDEX_KEY = 'editor-unified:document-index';
const MAX_EDITOR_LOCAL_INDEX_SIZE = 60;

export function SeneceaChat() {
  const router = useRouter();
  const currentUiPhase = 1;
  const [chatMode, setChatMode] = useState<ChatMode>(ChatMode.GENERAL_CHAT);
  const [selectedTier, setSelectedTier] = useState<AiTier>(AiTier.HAZIR_CEVAP);
  const [query, setQuery] = useState('');
  const [jurisdiction, setJurisdiction] = useState<JurisdictionCode>('TR');
  const [legalDomain, setLegalDomain] = useState<LegalDomainCode>('genel');
  const [userProfileMode, setUserProfileMode] = useState<UserProfileMode>('vatandas');
  const [responseLanguage, setResponseLanguage] = useState<ResponseLanguage>('tr');
  const [saveHistoryEnabled, setSaveHistoryEnabled] = useState(true);
  const [legalDisclaimerAccepted, setLegalDisclaimerAccepted] = useState(true);
  const [lastSubmittedQuery, setLastSubmittedQuery] = useState('');
  const [queryCaseId, setQueryCaseId] = useState('');
  const [asOfDate, setAsOfDate] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [decisionDate, setDecisionDate] = useState('');
  const [showDateFields, setShowDateFields] = useState(false);
  const [leftPaneTab, setLeftPaneTab] = useState<LeftPaneTab>('files');
  const [leftSearchTerm, setLeftSearchTerm] = useState('');
  const [leftPaneOpen, setLeftPaneOpen] = useState(currentUiPhase === 1 ? false : true);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('sources');
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [hasSentFirstQuery, setHasSentFirstQuery] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState<RagResponse | null>(null);
  const [error, setError] = useState<RagUiError | null>(null);
  const [expandedSources, setExpandedSources] = useState(false);
  const [splitViewOpen, setSplitViewOpen] = useState(false);
  const [activeSourceIndex, setActiveSourceIndex] = useState<number | null>(null);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [sourceUserMessageId, setSourceUserMessageId] = useState<string | null>(null);
  const [sourceAssistantMessageId, setSourceAssistantMessageId] = useState<string | null>(null);
  const [lastUserMessageId, setLastUserMessageId] = useState<string | null>(null);
  const [lastAssistantMessageId, setLastAssistantMessageId] = useState<string | null>(null);
  const [threadMessages, setThreadMessages] = useState<ThreadMessageItem[]>([]);
  const [threadList, setThreadList] = useState<ThreadListItem[]>([]);
  const [threadsLoading, setThreadsLoading] = useState(false);
  const [threadsError, setThreadsError] = useState<string | null>(null);
  const [savedOutputs, setSavedOutputs] = useState<SavedOutputItem[]>([]);
  const [clientDrafts, setClientDrafts] = useState<ClientDraftItem[]>([]);
  const [lastSavedOutputId, setLastSavedOutputId] = useState<string | null>(null);
  const [uploadedDocuments, setUploadedDocuments] = useState<UploadedDocumentItem[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadStage, setUploadStage] = useState<UploadStage>('idle');
  const [uploadProgressPct, setUploadProgressPct] = useState(0);
  const [showUploadProgress, setShowUploadProgress] = useState(false);
  const [researchStage, setResearchStage] = useState<ResearchStage | null>(null);
  const [showResearchProgress, setShowResearchProgress] = useState(false);
  const [saveCaseId, setSaveCaseId] = useState('');
  const [newCaseTitle, setNewCaseTitle] = useState('');
  const [clientDraftTitle, setClientDraftTitle] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [introHeadline, setIntroHeadline] = useState('');
  const [showIntroGavelHit, setShowIntroGavelHit] = useState(false);
  const [sendButtonAnimation, setSendButtonAnimation] = useState(0);
  const [isModeMenuOpen, setIsModeMenuOpen] = useState(false);
  const [copyState, setCopyState] = useState<'user' | 'assistant' | null>(null);
  const [assistantFeedback, setAssistantFeedback] = useState<AssistantFeedbackReaction | null>(null);
  const [showDislikeReasons, setShowDislikeReasons] = useState(false);
  const [selectedDislikeReason, setSelectedDislikeReason] = useState<string | null>(null);
  const [showComplaintForm, setShowComplaintForm] = useState(false);
  const [complaintText, setComplaintText] = useState('');
  const [feedbackPending, setFeedbackPending] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [privacyAllowTrainingUse, setPrivacyAllowTrainingUse] = useState(false);
  const [privacyAllowExternalTransfer, setPrivacyAllowExternalTransfer] = useState(false);
  const [privacyAutoMaskSensitiveData, setPrivacyAutoMaskSensitiveData] = useState(true);
  const [isComposerScrollable, setIsComposerScrollable] = useState(false);
  const [isEditingUserMessage, setIsEditingUserMessage] = useState(false);
  const [editingUserQuery, setEditingUserQuery] = useState('');
  const [featureFlags, setFeatureFlags] = useState<RagFeatureFlagsV1>(DEFAULT_FEATURE_FLAGS);
  const [flagsLoading, setFlagsLoading] = useState(true);
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const composerTextareaRef = useRef<HTMLTextAreaElement>(null);
  const inlineEditTextareaRef = useRef<HTMLTextAreaElement>(null);
  const uploadProgressDelayRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const uploadProgressTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const uploadAbortControllerRef = useRef<AbortController | null>(null);
  const researchProgressDelayRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const researchStageIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const copyStateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const modeMenuRef = useRef<HTMLDivElement>(null);

  function convertPlainTextToEditorDoc(content: string) {
    const normalized = content.replace(/\r\n/g, '\n').trim();
    if (!normalized) {
      return {
        type: 'doc',
        content: [{ type: 'paragraph' }],
      };
    }

    const lines = normalized.split('\n');
    return {
      type: 'doc',
      content: lines.map((line) => {
        const safeLine = line.trimEnd().slice(0, 6000);
        if (!safeLine) {
          return { type: 'paragraph' };
        }
        return {
          type: 'paragraph',
          content: [{ type: 'text', text: safeLine }],
        };
      }),
    };
  }

  function extractTitleFromText(content: string): string {
    const firstLine = content
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((line) => line.trim())
      .find((line) => line.length > 0);
    if (!firstLine) return 'Senecea Cevabi';
    return firstLine.slice(0, 80);
  }

  function maskSensitiveData(content: string): string {
    let next = content;
    next = next.replace(/\b\d{11}\b/g, '[MASKED_TCKN]');
    next = next.replace(/\bTR\d{2}[0-9A-Z]{20,30}\b/gi, '[MASKED_IBAN]');
    next = next.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[MASKED_EMAIL]');
    next = next.replace(/\b(?:\+?90|0)?\s*\(?5\d{2}\)?[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}\b/g, '[MASKED_PHONE]');
    next = next.replace(/\b\d{1,2}\.\d{1,2}\.\d{4}\b/g, '[MASKED_DATE]');
    next = next.replace(/\b\d{1,2}\/\d{1,2}\/\d{4}\b/g, '[MASKED_DATE]');
    return next;
  }

  function maybeMaskSensitiveData(content: string): string {
    if (!privacyAutoMaskSensitiveData) return content;
    return maskSensitiveData(content);
  }

  function formatShortDateTime(value?: string): string {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('tr-TR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  }

  function readEditorLocalIndex() {
    if (typeof window === 'undefined') return [] as Array<Record<string, unknown>>;
    try {
      const raw = window.localStorage.getItem(EDITOR_LOCAL_DOCUMENT_INDEX_KEY);
      if (!raw) return [] as Array<Record<string, unknown>>;
      const parsed = JSON.parse(raw) as Array<Record<string, unknown>>;
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [] as Array<Record<string, unknown>>;
    }
  }

  function transferMessageToEditor(rawContent: string) {
    const content = rawContent.trim();
    if (!content || typeof window === 'undefined') return;

    const nowIso = new Date().toISOString();
    const localId = `local-${Date.now().toString(36)}`;
    const titleSeed = lastSubmittedQuery.trim() || extractTitleFromText(content);
    const title = `Senecea - ${titleSeed}`.slice(0, 120);
    const draftKey = `editor-unified:draft:${localId}`;

    const canonicalContent = convertPlainTextToEditorDoc(content);
    window.localStorage.setItem(
      draftKey,
      JSON.stringify({
        canonical: {
          type: 'tiptap_doc',
          schemaVersion: 1,
          content: canonicalContent,
        },
        updatedAt: nowIso,
      }),
    );

    const existingIndex = readEditorLocalIndex();
    const nextIndex = [
      {
        id: localId,
        title,
        status: 'DRAFT',
        type: 'PETITION',
        updatedAt: nowIso,
        createdAt: nowIso,
      },
      ...existingIndex.filter((item) => String(item?.id ?? '') !== localId),
    ].slice(0, MAX_EDITOR_LOCAL_INDEX_SIZE);
    window.localStorage.setItem(EDITOR_LOCAL_DOCUMENT_INDEX_KEY, JSON.stringify(nextIndex));
    router.push(`/editor/${localId}`);
  }

  useEffect(() => {
    let isMounted = true;

    async function loadFeatureFlags() {
      setFlagsLoading(true);
      try {
        const response = await fetch('/api/senecea/feature-flags', { method: 'GET' });
        const payload = (await response.json()) as {
          flags?: Partial<RagFeatureFlagsV1>;
        };

        if (!isMounted) return;

        if (response.ok && payload.flags) {
          setFeatureFlags({
            ...DEFAULT_FEATURE_FLAGS,
            ...payload.flags,
          });
        } else {
          setFeatureFlags(DEFAULT_FEATURE_FLAGS);
        }
      } catch {
        if (!isMounted) return;
        setFeatureFlags(DEFAULT_FEATURE_FLAGS);
      } finally {
        if (isMounted) setFlagsLoading(false);
      }
    }

    void loadFeatureFlags();
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    function handlePointerDown(event: MouseEvent) {
      if (modeMenuRef.current && !modeMenuRef.current.contains(event.target as Node)) {
        setIsModeMenuOpen(false);
      }
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsModeMenuOpen(false);
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleEscape);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  useEffect(() => {
    if (currentUiPhase !== 1) return;

    const introText = 'Bugün Ne Araştırıyoruz?';
    let index = 0;
    let gavelTimer: ReturnType<typeof setTimeout> | null = null;

    setIntroHeadline('');
    setShowIntroGavelHit(false);

    const writer = setInterval(() => {
      index += 1;
      setIntroHeadline(introText.slice(0, index));

      if (index >= introText.length) {
        clearInterval(writer);
        gavelTimer = setTimeout(() => setShowIntroGavelHit(true), 220);
      }
    }, 56);

    return () => {
      clearInterval(writer);
      if (gavelTimer) clearTimeout(gavelTimer);
    };
  }, [currentUiPhase]);

  useEffect(() => {
    void loadSavedOutputs();
    void loadClientDrafts();
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const raw = window.localStorage.getItem(SENECEA_SAVE_HISTORY_KEY);
    if (raw === '0') {
      setSaveHistoryEnabled(false);
    }
    setPrivacyAllowTrainingUse(window.localStorage.getItem(SENECEA_PRIVACY_TRAINING_KEY) === '1');
    setPrivacyAllowExternalTransfer(window.localStorage.getItem(SENECEA_PRIVACY_EXTERNAL_KEY) === '1');
    const maskPref = window.localStorage.getItem(SENECEA_PRIVACY_MASK_KEY);
    if (maskPref === '0') {
      setPrivacyAutoMaskSensitiveData(false);
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(SENECEA_SAVE_HISTORY_KEY, saveHistoryEnabled ? '1' : '0');
  }, [saveHistoryEnabled]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(SENECEA_PRIVACY_TRAINING_KEY, privacyAllowTrainingUse ? '1' : '0');
  }, [privacyAllowTrainingUse]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(SENECEA_PRIVACY_EXTERNAL_KEY, privacyAllowExternalTransfer ? '1' : '0');
  }, [privacyAllowExternalTransfer]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(SENECEA_PRIVACY_MASK_KEY, privacyAutoMaskSensitiveData ? '1' : '0');
  }, [privacyAutoMaskSensitiveData]);

  useEffect(() => {
    if (!threadId) {
      setThreadMessages([]);
      return;
    }

    if (typeof window !== 'undefined') {
      window.localStorage.setItem(SENECEA_ACTIVE_THREAD_STORAGE_KEY, threadId);
    }
    void loadThreadMessages(threadId);
  }, [threadId]);

  useEffect(() => {
    if (saveHistoryEnabled) return;
    setThreadId(null);
    setSourceUserMessageId(null);
    setSourceAssistantMessageId(null);
    setLastUserMessageId(null);
    setLastAssistantMessageId(null);
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(SENECEA_ACTIVE_THREAD_STORAGE_KEY);
    }
  }, [saveHistoryEnabled]);

  useEffect(() => {
    if (typeof window === 'undefined' || threadId) return;
    const persistedThreadId = window.localStorage.getItem(SENECEA_ACTIVE_THREAD_STORAGE_KEY)?.trim() ?? '';
    if (!persistedThreadId) return;
    if (!isUuid(persistedThreadId)) {
      window.localStorage.removeItem(SENECEA_ACTIVE_THREAD_STORAGE_KEY);
      return;
    }
    setThreadId(persistedThreadId);
  }, [threadId]);

  useEffect(() => {
    if (!saveHistoryEnabled) {
      setThreadList([]);
      setThreadsError(null);
      return;
    }
    void loadThreadList();
  }, [saveHistoryEnabled]);

  useEffect(() => {
    return () => {
      if (uploadProgressDelayRef.current) {
        clearTimeout(uploadProgressDelayRef.current);
      }
      if (researchProgressDelayRef.current) {
        clearTimeout(researchProgressDelayRef.current);
      }
      if (researchStageIntervalRef.current) {
        clearInterval(researchStageIntervalRef.current);
      }
      if (copyStateTimerRef.current) {
        clearTimeout(copyStateTimerRef.current);
      }
      if (uploadProgressTimeoutRef.current) {
        clearTimeout(uploadProgressTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    syncComposerHeight();
  }, [query, currentUiPhase]);

  useEffect(() => {
    if (!isEditingUserMessage) return;    
    const timeoutId = setTimeout(() => {
      const textarea = inlineEditTextareaRef.current;
      if (!textarea) return;
      textarea.focus();
      textarea.setSelectionRange(textarea.value.length, textarea.value.length);
    }, 0);

    return () => clearTimeout(timeoutId);
  }, [isEditingUserMessage]);

  async function readJsonSafe(response: Response): Promise<unknown> {
    try {
      return await response.json();
    } catch {
      return null;
    }
  }

  function normalizeError(payload: unknown): RagUiError {
    if (!payload || typeof payload !== 'object') {
      return { message: 'Bir hata oluştu.' };
    }

    const body = payload as Record<string, unknown>;
    const code = typeof body.error_code === 'string' ? body.error_code : undefined;
    const message =
      typeof body.message === 'string'
        ? body.message
        : typeof body.error === 'string'
          ? body.error
          : typeof body.detail === 'string'
            ? body.detail
            : 'Bir hata oluştu.';

    if (code === 'NO_SOURCE_HARD_FAIL') {
      const suggestions = Array.isArray(body.suggestions)
        ? body.suggestions.filter((value): value is string => typeof value === 'string')
        : [];

      return {
        message,
        code,
        suggestions,
        intentClass: typeof body.intent_class === 'string' ? body.intent_class : undefined,
        strictGrounding: typeof body.strict_grounding === 'boolean' ? body.strict_grounding : true,
      };
    }

    if (code === 'REQUESTED_TIER_UNAVAILABLE_NO_DOWNGRADE') {
      const requestedTier = typeof body.requested_tier === 'number' ? body.requested_tier : null;
      if (requestedTier !== null && requestedTier >= 1 && requestedTier <= 4) {
        return {
          code,
          message:
            'Bu tier için Gemini baglantisi gerekli. GOOGLE_GENERATIVE_AI_API_KEY veya GEMINI_API_KEY kontrol edilmeli.',
        };
      }
    }

    const messageToken = message.toLowerCase();
    if (
      messageToken.includes('insufficient_quota')
      || messageToken.includes('embedding_retries_exhausted')
      || messageToken.includes('quota')
      || messageToken.includes('rate limit')
    ) {
      return {
        code,
        message: 'AI kota limiti asildi. Gemini kota/faturalama durumunu kontrol edin.',
      };
    }

    return { message, code };
  }

  function isTextLikeUpload(file: File): boolean {
    if (file.type.startsWith('text/')) return true;
    const name = file.name.toLowerCase();
    return ['.txt', '.md', '.json', '.xml', '.csv', '.log', '.html', '.htm', '.rtf', '.pdf', '.doc', '.docx'].some((ext) =>
      name.endsWith(ext),
    );
  }

  function activeDocumentIds(): string[] {
    return uploadedDocuments.filter((doc) => doc.selected).map((doc) => doc.doc_id);
  }

  function scheduleUploadProgressReveal() {
    if (uploadProgressDelayRef.current) {
      clearTimeout(uploadProgressDelayRef.current);
    }
    setShowUploadProgress(false);
    uploadProgressDelayRef.current = setTimeout(() => {
      setShowUploadProgress(true);
    }, 260);
  }

  function startResearchProgressFlow() {
    if (researchProgressDelayRef.current) {
      clearTimeout(researchProgressDelayRef.current);
    }
    if (researchStageIntervalRef.current) {
      clearInterval(researchStageIntervalRef.current);
    }

    setShowResearchProgress(false);
    setResearchStage(null);

    researchProgressDelayRef.current = setTimeout(() => {
      setShowResearchProgress(true);
      setResearchStage('arastiriliyor');
      researchStageIntervalRef.current = setInterval(() => {
        setResearchStage((prev) => {
          if (!prev) return RESEARCH_STAGE_ORDER[0];
          const currentIndex = RESEARCH_STAGE_ORDER.indexOf(prev);
          if (currentIndex === -1 || currentIndex >= RESEARCH_STAGE_ORDER.length - 1) {
            return RESEARCH_STAGE_ORDER[RESEARCH_STAGE_ORDER.length - 1];
          }
          return RESEARCH_STAGE_ORDER[currentIndex + 1];
        });
      }, 1200);
    }, 300);
  }

  function stopResearchProgressFlow() {
    if (researchProgressDelayRef.current) {
      clearTimeout(researchProgressDelayRef.current);
      researchProgressDelayRef.current = null;
    }
    if (researchStageIntervalRef.current) {
      clearInterval(researchStageIntervalRef.current);
      researchStageIntervalRef.current = null;
    }
    setShowResearchProgress(false);
    setResearchStage(null);
  }

  function handleCancelUpload() {
    if (uploadAbortControllerRef.current) {
      uploadAbortControllerRef.current.abort();
    }
    setUploadStage('iptal_edildi');
    setUploadError('Belge yükleme islemi kullanici tarafindan durduruldu.');
    setIsUploading(false);
    setShowUploadProgress(true);
  }

  function triggerSendAnimation() {
    setSendButtonAnimation((value) => value + 1);
  }

  function preferredScrollBehavior(): ScrollBehavior {
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return 'auto';
    }
    return 'smooth';
  }

  function syncComposerHeight() {
    const textarea = composerTextareaRef.current;
    if (!textarea || typeof window === 'undefined') return;

    textarea.style.height = 'auto';
    const computed = window.getComputedStyle(textarea);
    const lineHeight = Number.parseFloat(computed.lineHeight || '') || 22;
    const verticalPadding =
      (Number.parseFloat(computed.paddingTop || '') || 0) + (Number.parseFloat(computed.paddingBottom || '') || 0);
    const borderWidth =
      (Number.parseFloat(computed.borderTopWidth || '') || 0) + (Number.parseFloat(computed.borderBottomWidth || '') || 0);
    const minHeight = lineHeight * COMPOSER_MIN_VISIBLE_LINES + verticalPadding + borderWidth;
    const maxHeight = lineHeight * COMPOSER_MAX_VISIBLE_LINES + verticalPadding + borderWidth;
    const nextHeight = Math.min(maxHeight, Math.max(minHeight, textarea.scrollHeight));
    const shouldScroll = textarea.scrollHeight > maxHeight + 1;

    textarea.style.height = `${nextHeight}px`;
    textarea.style.overflowY = shouldScroll ? 'auto' : 'hidden';
    setIsComposerScrollable(shouldScroll);
  }

  function scrollComposerContent(direction: 'up' | 'down') {
    const textarea = composerTextareaRef.current;
    if (!textarea) return;
    const top = direction === 'up' ? -96 : 96;
    textarea.scrollBy({ top, behavior: preferredScrollBehavior() });
    textarea.focus();
  }

  async function copyMessageContent(target: 'user' | 'assistant', text: string) {
    const normalizedText = text.trim();
    if (!normalizedText) return;

    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(normalizedText);
      } else if (typeof document !== 'undefined') {
        const fallback = document.createElement('textarea');
        fallback.value = normalizedText;
        fallback.style.position = 'fixed';
        fallback.style.left = '-9999px';
        document.body.appendChild(fallback);
        fallback.focus();
        fallback.select();
        document.execCommand('copy');
        document.body.removeChild(fallback);
      }

      setCopyState(target);
      if (copyStateTimerRef.current) clearTimeout(copyStateTimerRef.current);
      copyStateTimerRef.current = setTimeout(() => setCopyState(null), 1400);
    } catch {
      setFeedbackError('Metin panoya kopyalanamadi.');
    }
  }

  async function submitAssistantFeedback(
    reaction: AssistantFeedbackReaction,
    reasonCode?: string,
    complaintTextInput?: string,
  ): Promise<boolean> {
    if (!threadId || !lastAssistantMessageId) {
      setFeedbackError('Geri bildirim için mesaj kimliği bulunamadı.');
      return false;
    }

    setFeedbackPending(true);
    setFeedbackError(null);

    try {
      const normalizedComplaintText = complaintTextInput?.trim() || undefined;
      const response = await fetch('/api/senecea/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          thread_id: threadId,
          message_id: lastAssistantMessageId,
          reaction,
          reason_code: reasonCode,
          complaint_text: normalizedComplaintText,
          metadata: {
            source_page: 'senecea',
            selected_tier: selectedTier,
            model_used: result?.model_used ?? null,
            query_text: maybeMaskSensitiveData(lastSubmittedQuery.trim()) || null,
            response_type: result?.response_type ?? null,
            privacy_allow_training_use: privacyAllowTrainingUse,
            privacy_allow_external_transfer: privacyAllowExternalTransfer,
            privacy_auto_mask_sensitive_data: privacyAutoMaskSensitiveData,
          },
        }),
      });

      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        setFeedbackError(data.error ?? 'Geri bildirim kaydı başarısız oldu.');
        return false;
      }

      setAssistantFeedback(reaction);
      if (reaction === 'dislike') {
        setSelectedDislikeReason(reasonCode ?? null);
        if (normalizedComplaintText) {
          setComplaintText('');
          setShowComplaintForm(false);
        } else if (reasonCode && reasonCode !== 'diger') {
          setComplaintText('');
          setShowComplaintForm(false);
        }
      } else {
        setSelectedDislikeReason(null);
        setShowDislikeReasons(false);
        setShowComplaintForm(false);
        setComplaintText('');
      }
      return true;
    } catch {
      setFeedbackError('Geri bildirim servisine ulasilamadi.');
      return false;
    } finally {
      setFeedbackPending(false);
    }
  }

  async function submitComplaint() {
    const normalized = complaintText.trim();
    if (normalized.length < 10) {
      setFeedbackError('Sikayet metni en az 10 karakter olmali.');
      return;
    }
    setSelectedDislikeReason('diger');
    await submitAssistantFeedback('dislike', 'diger', normalized);
  }

  async function bootstrapThread(userMessage: string, normalizedCaseId?: string): Promise<ThreadBootstrapResponse | null> {
    try {
      const response = await fetch('/api/senecea/thread', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'bootstrap',
          thread_id: threadId ?? undefined,
          chat_mode: chatMode,
          case_id: normalizedCaseId || undefined,
          user_message: userMessage,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        return null;
      }
      return data as ThreadBootstrapResponse;
    } catch {
      return null;
    }
  }

  async function loadThreadMessages(targetThreadId: string): Promise<boolean> {
    try {
      const response = await fetch(`/api/senecea/thread?thread_id=${encodeURIComponent(targetThreadId)}`, {
        method: 'GET',
      });
      const payload = (await response.json()) as { messages?: ThreadMessageItem[] };
      if (!response.ok) {
        if (typeof window !== 'undefined' && response.status === 404) {
          window.localStorage.removeItem(SENECEA_ACTIVE_THREAD_STORAGE_KEY);
        }
        return false;
      }
      const normalizedMessages = Array.isArray(payload.messages) ? payload.messages : [];
      setThreadMessages(normalizedMessages);
      const userMessages = normalizedMessages.filter((item) => item.role === 'user');
      const assistantMessages = normalizedMessages.filter((item) => item.role === 'assistant');
      const latestUser = userMessages[userMessages.length - 1];
      const latestAssistant = assistantMessages[assistantMessages.length - 1];
      setLastUserMessageId(latestUser?.id ?? null);
      setLastAssistantMessageId(latestAssistant?.id ?? null);
      setLastSubmittedQuery(latestUser?.content?.trim() ?? '');
      return true;
    } catch {
      return false;
    }
  }

  async function loadThreadList(): Promise<void> {
    if (!saveHistoryEnabled) {
      setThreadList([]);
      return;
    }
    setThreadsLoading(true);
    setThreadsError(null);
    try {
      const response = await fetch('/api/senecea/threads?limit=30', { method: 'GET' });
      const payload = (await response.json()) as { items?: ThreadListItem[]; error?: string };
      if (!response.ok) {
        setThreadsError(payload.error ?? 'Sohbet listesi yuklenemedi.');
        return;
      }
      setThreadList(Array.isArray(payload.items) ? payload.items : []);
    } catch {
      setThreadsError('Sohbet listesi servisine ulasilamadi.');
    } finally {
      setThreadsLoading(false);
    }
  }

  async function selectThreadFromList(nextThreadId: string) {
    if (!saveHistoryEnabled) {
      setThreadsError('Sohbet kaydı kapalı oldugu için gecmis acilamiyor.');
      return;
    }
    setThreadId(nextThreadId);
    setResult(null);
    setError(null);
    setFeedbackError(null);
    setAssistantFeedback(null);
    setShowDislikeReasons(false);
    setSelectedDislikeReason(null);
    setShowComplaintForm(false);
    setComplaintText('');
    const selected = threadList.find((item) => item.id === nextThreadId);
    if (selected?.chat_mode === ChatMode.DOCUMENT_ANALYSIS || selected?.chat_mode === ChatMode.GENERAL_CHAT) {
      setChatMode(selected.chat_mode);
    }
    if (selected?.case_id) {
      setQueryCaseId(selected.case_id);
    }
    await loadThreadMessages(nextThreadId);
  }

  async function loadSavedOutputs() {
    try {
      const response = await fetch('/api/senecea/saved?limit=50', { method: 'GET' });
      const payload = (await response.json()) as { items?: SavedOutputItem[] };
      if (!response.ok) return;
      setSavedOutputs(Array.isArray(payload.items) ? payload.items : []);
    } catch {
      // non-fatal
    }
  }

  async function loadClientDrafts() {
    try {
      const response = await fetch('/api/dashboard/clients/drafts?limit=20', { method: 'GET' });
      const payload = (await response.json()) as { drafts?: ClientDraftItem[] };
      if (!response.ok) return;
      setClientDrafts(Array.isArray(payload.drafts) ? payload.drafts : []);
    } catch {
      // non-fatal
    }
  }

  async function persistAssistantMessage(
    targetThreadId: string | null,
    assistantAnswer: string,
    responseType: ResponseType,
    modelUsed?: string,
    sourceCount?: number,
    auditTrailId?: string,
  ): Promise<ThreadAssistantResponse | null> {
    if (!targetThreadId) return null;
    try {
      const response = await fetch('/api/senecea/thread', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'append_assistant',
          thread_id: targetThreadId,
          assistant_message: assistantAnswer,
          response_type: responseType,
          model_used: modelUsed,
          source_count: sourceCount ?? 0,
          metadata: {
            audit_trail_id: auditTrailId,
          },
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        return null;
      }
      return data as ThreadAssistantResponse;
    } catch {
      return null;
    }
  }

  async function handleDocumentUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length === 0) return;

    const normalizedCaseId = queryCaseId.trim();
    if (normalizedCaseId && !isUuid(normalizedCaseId)) {
      setUploadError('Belge yuklemek için önce gecerli bir Case UUID girin veya alani boş birakin.');
      return;
    }

    setIsUploading(true);
    setUploadError(null);

    const abortController = new AbortController();
    uploadAbortControllerRef.current = abortController;

    setUploadStage('yukleniyor');
    setUploadProgressPct(8);
    scheduleUploadProgressReveal();
    const softErrors: string[] = [];
    const totalFiles = files.length;

    for (const [index, file] of files.entries()) {      
      if (abortController.signal.aborted) break;

      const baseProgress = Math.round((index / totalFiles) * 100);
      setUploadStage('yukleniyor');
      setUploadProgressPct(Math.max(8, baseProgress));

      if (!isTextLikeUpload(file)) {        
        softErrors.push(`${file.name}: metin tabanli dosya degil.`);
        continue;
      }

      try {        
        if (abortController.signal.aborted) break;
        setUploadStage('metin_cikariliyor');
        setUploadProgressPct(Math.min(94, baseProgress + 25));

        if (abortController.signal.aborted) break;
        setUploadStage('indeksleniyor');
        setUploadProgressPct(Math.min(96, baseProgress + 70));

        const formData = new FormData();
        formData.append('file', file);
        formData.append('file_name', file.name);
        if (normalizedCaseId) formData.append('case_id', normalizedCaseId);
        formData.append('citation', `Yüklenen belge: ${file.name}`);

        const response = await fetch('/api/senecea/upload', {
          method: 'POST',
          body: formData,
          signal: abortController.signal,
        });
        const data = await response.json();

        if (!response.ok || typeof data?.doc_id !== 'string') {
          const message =
            typeof data?.error === 'string'
              ? data.error
              : 'Belge ingest başarısız oldu.';
          softErrors.push(`${file.name}: ${message}`);
          continue;
        }

        const payload = data as UploadDocumentResponse;
        const warnings = Array.isArray(payload.warnings)
          ? payload.warnings.filter((value): value is string => typeof value === 'string')
          : [];

        setUploadedDocuments((prev) => {
          const deduped = prev.filter((item) => item.doc_id !== payload.doc_id);
          return [
            {
              doc_id: payload.doc_id,
              file_name: payload.file_name || file.name,
              selected: true,
              warnings,
            },
            ...deduped,
          ];
        });
        const completedProgress = Math.round(((index + 1) / totalFiles) * 100);
        setUploadProgressPct(Math.min(99, completedProgress));
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          softErrors.push(`${file.name}: Yükleme iptal edildi.`);
        } else {
          softErrors.push(`${file.name}: upload sırasında ag hatasi oluştu.`);
        }
      }
    }

    if (abortController.signal.aborted) {
      setUploadStage('iptal_edildi');
    } else {      
      setUploadStage('hazir');
      setUploadProgressPct(100);
    }

    if (softErrors.length > 0) {
      setUploadError(softErrors.join(' | '));
    }

    if (!abortController.signal.aborted) {
      if (uploadProgressTimeoutRef.current) clearTimeout(uploadProgressTimeoutRef.current);
      uploadProgressTimeoutRef.current = setTimeout(() => {
        setShowUploadProgress(false);
      }, 1200);
    }
    setIsUploading(false);
  }

  async function submitQuery(rawQuery: string) {
    const normalizedQuery = rawQuery.trim();
    if (!normalizedQuery) return;
    const modelQuery = maybeMaskSensitiveData(normalizedQuery);
    if (!legalDisclaimerAccepted) {
      setError({
        message:
          'Devam etmek için hukuki sorumlulugun insanda kaldigini kabul etmeniz gerekir.',
      });
      return;
    }

    const normalizedCaseId = queryCaseId.trim();
    if (normalizedCaseId && !isUuid(normalizedCaseId)) {
      setError({ message: 'Case UUID formati geçersiz.' });
      return;
    }

    if (currentUiPhase === 1) {
      triggerSendAnimation();
    }

    setLastSubmittedQuery(normalizedQuery);
    setQuery('');
    setIsEditingUserMessage(false);
    setEditingUserQuery('');
    setHasSentFirstQuery(true);
    setIsLoading(true);
    setError(null);
    setSaveError(null);
    setSaveSuccess(null);
    setUploadError(null);
    setFeedbackError(null);
    setAssistantFeedback(null);
    setShowDislikeReasons(false);
    setSelectedDislikeReason(null);
    setShowComplaintForm(false);
    setComplaintText('');
    setSourceUserMessageId(null);
    setSourceAssistantMessageId(null);
    setLastUserMessageId(null);
    setLastAssistantMessageId(null);
    setSplitViewOpen(false);
    setActiveSourceIndex(null);
    startResearchProgressFlow();

    try {
      let effectiveThreadId = threadId;
      let loadedFromThreadApi = false;
      if (saveHistoryEnabled) {
        const bootstrap = await bootstrapThread(normalizedQuery, normalizedCaseId || undefined);
        if (bootstrap) {
          effectiveThreadId = bootstrap.thread_id;
          setThreadId(bootstrap.thread_id);
          setSourceUserMessageId(bootstrap.user_message_id);
          setLastUserMessageId(bootstrap.user_message_id);
          loadedFromThreadApi = await loadThreadMessages(bootstrap.thread_id);
          void loadThreadList();
        }
      } else {
        effectiveThreadId = null;
      }
      if (!loadedFromThreadApi) {
        setThreadMessages((prev) => [
          ...prev,
          {
            id: `local-user-${Date.now()}`,
            role: 'user',
            content: normalizedQuery,
            created_at: new Date().toISOString(),
          },
        ]);
      }
      if (!saveCaseId.trim() && normalizedCaseId) {
        setSaveCaseId(normalizedCaseId);
      }

      const payload: RagQueryRequestV3 = {
        query: modelQuery,
        chat_mode: chatMode,
        ai_tier: selectedTier,
        response_depth:
          selectedTier === AiTier.HAZIR_CEVAP
            ? ResponseDepth.SHORT
            : selectedTier === AiTier.MUAZZAM
              ? ResponseDepth.DETAILED
              : ResponseDepth.STANDARD,
        strict_grounding: featureFlags.strict_grounding_v2,
        legal_disclaimer_ack: legalDisclaimerAccepted,
        human_responsibility_ack: legalDisclaimerAccepted,
        jurisdiction,
        legal_domain: legalDomain,
        user_profile_mode: userProfileMode,
        response_language: responseLanguage,
        privacy_allow_training_use: privacyAllowTrainingUse,
        privacy_allow_external_transfer: privacyAllowExternalTransfer,
        privacy_auto_mask_sensitive_data: privacyAutoMaskSensitiveData,
        selected_mode:
          selectedTier === AiTier.HAZIR_CEVAP
            ? 'tier_1_hazir_cevap'
            : selectedTier === AiTier.MUAZZAM
              ? 'tier_4_muazzam'
            : selectedTier === AiTier.UZMAN
              ? 'tier_3_uzman'
              : 'tier_2_dusunceli',
      };
      const recentHistory = threadMessages
        .filter((message) => (message.role === 'user' || message.role === 'assistant') && Boolean(message.content?.trim()))
        .slice(-10)
        .map((message) => ({
          role: message.role as 'user' | 'assistant',
          content: maybeMaskSensitiveData(message.content.trim()).slice(0, 1200),
        }));
      if (recentHistory.length > 0) payload.history = recentHistory;
      if (effectiveThreadId) payload.thread_id = effectiveThreadId;
      if (normalizedCaseId) payload.case_id = normalizedCaseId;
      if (chatMode === ChatMode.DOCUMENT_ANALYSIS) {
        const activeDocs = activeDocumentIds();
        if (activeDocs.length > 0) payload.active_document_ids = activeDocs;
      }
      if (asOfDate) payload.as_of_date = asOfDate;
      if (eventDate) payload.event_date = eventDate;
      if (decisionDate) payload.decision_date = decisionDate;

      const res = await fetch('/api/senecea/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await readJsonSafe(res);

      if (!res.ok) {
        const parsedError = normalizeError(data);
        if (
          parsedError.message === 'Bir hata oluştu.'
          && !data
        ) {
          setError({ message: `senecea istegi basarisiz oldu (HTTP ${res.status}).` });
        } else {
          setError(parsedError);
        }
      } else {
        if (!data || typeof data !== 'object') {
          setError({ message: 'senecea yanıtı okunamadi. Lütfen tekrar deneyin.' });
          return;
        }
        const nextResult = data as RagResponse;
        setResult(nextResult);

        const assistantPersist = saveHistoryEnabled
          ? await persistAssistantMessage(
              effectiveThreadId,
              nextResult.answer,
              nextResult.response_type,
              nextResult.model_used,
              nextResult.sources?.length ?? 0,
              nextResult.audit_trail_id,
            )
          : null;
        if (assistantPersist?.assistant_message_id) {
          setSourceAssistantMessageId(assistantPersist.assistant_message_id);
          setLastAssistantMessageId(assistantPersist.assistant_message_id);
          void loadThreadList();
          if (effectiveThreadId) {
            const loaded = await loadThreadMessages(effectiveThreadId);
            if (!loaded) {
              setThreadMessages((prev) => [
                ...prev,
                {
                  id: `local-assistant-${Date.now()}`,
                  role: 'assistant',
                  content: nextResult.answer,
                  created_at: new Date().toISOString(),
                  model_used: nextResult.model_used ?? null,
                },
              ]);
            }
          }
        } else {
          setSourceAssistantMessageId(null);
          setLastAssistantMessageId(null);
          setThreadMessages((prev) => [
            ...prev,
            {
              id: `local-assistant-${Date.now()}`,
              role: 'assistant',
              content: nextResult.answer,
              created_at: new Date().toISOString(),
              model_used: nextResult.model_used ?? null,
            },
          ]);
        }

        if (nextResult.sources && nextResult.sources.length > 0 && chatMode === ChatMode.DOCUMENT_ANALYSIS) {
          setExpandedSources(true);
          setActiveSourceIndex(1);
          setSplitViewOpen(true);
        }
        setTimeout(() => resultRef.current?.scrollIntoView({ behavior: preferredScrollBehavior() }), 100);
      }
    } catch {
      setError({ message: 'Sunucu baglanti hatasi. Backend çalışıyor mu?' });
    } finally {
      stopResearchProgressFlow();
      setIsLoading(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    void submitQuery(query);
  }

  function handleStartEditUserMessage() {
    const targetQuery = lastSubmittedQuery.trim();
    if (!targetQuery || isLoading) return;
    setIsEditingUserMessage(true);
    setEditingUserQuery(targetQuery);
  }

  function handleCancelEditUserMessage() {
    setIsEditingUserMessage(false);
    setEditingUserQuery('');
  }

  function handleUpdateUserMessage() {
    const normalized = editingUserQuery.trim();
    if (isLoading || !normalized) return;
    void submitQuery(normalized);
  }

  function mapSourceType(source: Source): string {
    const raw = (source.source_type ?? source.quality_source_class ?? '').toLowerCase();
    if (raw === 'kanun' || raw === 'ictihat' || raw === 'user_document') {
      return raw;
    }
    return 'other';
  }

  function buildCitationSnapshot() {
    if (!result?.sources || result.sources.length === 0) return [];

    return result.sources.map((source, index) => ({
      source_id: source.id ?? source.doc_id ?? `source-${index + 1}`,
      source_type: mapSourceType(source),
      source_anchor: source.source_anchor,
      page_no: source.page_no,
      char_start: source.char_start,
      char_end: source.char_end,
      doc_version: source.version_type,
      citation_text: source.citation ?? source.title ?? `Kaynak ${index + 1}`,
      citation_date: source.citation_date,
      issuing_authority: source.issuing_authority,
      decision_no: source.decision_no,
      reference_no: source.reference_no,
      metadata: {
        source_origin: source.source_origin ?? 'unknown',
        authority_score: source.authority_score,
        final_score: source.final_score,
      },
    }));
  }

  function isUuid(value: string): boolean {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
  }

  async function handleSaveAction(
    saveTarget: SaveTarget,
    clientAction: ClientAction = ClientAction.NONE,
    options?: { asVersion?: boolean },
  ) {
    if (!result) return;
    if (!featureFlags.save_targets_v2) {
      setSaveError('Kaydetme akisi su an feature flag ile kapalı.');
      setSaveSuccess(null);
      return;
    }
    if (clientAction !== ClientAction.NONE && !featureFlags.client_translator_draft) {
      setSaveError('Müvekkile taslak olusturma su an kapalı.');
      setSaveSuccess(null);
      return;
    }

    const normalizedCaseId = saveCaseId.trim() || queryCaseId.trim();
    if (saveTarget === SaveTarget.EXISTING_CASE && !normalizedCaseId) {
      setSaveError("Mevcut Case'e kaydetmek için Case UUID girin.");
      setSaveSuccess(null);
      return;
    }
    if (saveTarget === SaveTarget.EXISTING_CASE && normalizedCaseId && !isUuid(normalizedCaseId)) {
      setSaveError('Case UUID formati geçersiz.');
      setSaveSuccess(null);
      return;
    }

    setIsSaving(true);
    setSaveError(null);
    setSaveSuccess(null);

    try {
      const payload: RagSaveRequestV3 = {
        answer: result.answer,
        response_type: result.response_type,
        title: lastSubmittedQuery.trim().slice(0, 140) || 'AI Work Product',
        output_type: 'analysis_note',
        output_kind: 'analysis_note',
        save_mode: SaveMode.OUTPUT_WITH_THREAD_AND_SOURCES,
        save_target: saveTarget,
        parent_output_id: options?.asVersion ? (lastSavedOutputId ?? undefined) : undefined,
        is_final: options?.asVersion ? false : undefined,
        thread_id: threadId ?? undefined,
        source_message_id: sourceUserMessageId ?? undefined,
        saved_from_message_id: sourceAssistantMessageId ?? undefined,
        case_id: saveTarget === SaveTarget.EXISTING_CASE ? normalizedCaseId : undefined,
        new_case_title:
          saveTarget === SaveTarget.NEW_CASE
            ? newCaseTitle.trim() || `Yeni Case ${new Date().toISOString().slice(0, 10)}`
            : undefined,
        citations: buildCitationSnapshot(),
        client_action: clientAction,
        client_draft_title:
          clientAction !== ClientAction.NONE
            ? clientDraftTitle.trim() || 'Müvekkil Bilgilendirme Taslagi'
            : undefined,
        metadata: {
          chat_mode: chatMode,
          ai_tier: selectedTier,
          model_used: result.model_used,
          audit_trail_id: result.audit_trail_id,
          response_type: result.response_type,
        },
      };

      const response = await fetch('/api/senecea/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await response.json();
      if (!response.ok) {
        setSaveError(
          typeof data?.error === 'string'
            ? data.error
            : 'Kaydetme islemi başarısız oldu.',
        );
        return;
      }

      const saveResult = data as RagSaveResponseV3;
      setLastSavedOutputId(saveResult.saved_output_id);
      void loadSavedOutputs();
      const summary = [
        `Kaydedildi: ${saveResult.saved_output_id.slice(0, 8)}`,
        saveResult.case_created ? 'yeni case oluşturuldu' : saveResult.case_id ? 'case baglandi' : 'kisisel kayıt',
        saveResult.client_message_id ? 'müvekkil taslagi hazirlandi' : null,
      ]
        .filter(Boolean)
        .join(' | ');
      setSaveSuccess(summary);
    } catch {
      setSaveError('Kaydetme servisine ulasilamadi.');
    } finally {
      setIsSaving(false);
    }
  }

  const effectiveSelectedTier = selectedTier;
  const selectedTierMeta = TIER_OPTIONS.find((option) => option.value === effectiveSelectedTier) ?? TIER_OPTIONS[0];
  const tierValue = result ? result.tier_used ?? result.tier ?? selectedTierMeta.tier : selectedTierMeta.tier;
  const tier = TIER_LABELS[tierValue] ?? TIER_LABELS[1];
  const groundingPct = result ? Math.round(result.grounding_ratio * 100) : 0;
  const estimatedCost =
    result?.estimated_cost ?? result?.cost_estimate?.total_cost_usd ?? 0;
  const chatModeLabel = CHAT_MODE_LABELS[chatMode];
  const temporalFields: TemporalFields = result?.temporal_fields ?? {
    as_of_date: asOfDate || undefined,
    event_date: eventDate || undefined,
    decision_date: decisionDate || undefined,
  };
  const citationQuality = result?.citation_quality;
  const citationStrength = citationQuality?.source_strength;
  const citationDist = citationQuality?.source_type_distribution
    ? Object.entries(citationQuality.source_type_distribution)
        .filter(([, value]) => typeof value === 'number' && value > 0)
        .map(([key, value]) => `${SOURCE_CLASS_LABEL[key] ?? key}:${value}`)
        .join(', ')
    : '';
  const summaryText = result
    ? (result.answer_sentences?.slice(0, 2).map((sentence) => sentence.text).join(' ') || result.answer)
        .replace(/\s+/g, ' ')
        .trim()
    : '';
  const normalizedLeftSearch = leftSearchTerm.trim().toLowerCase();
  const historyEntries = [
    threadId ? `Thread: ${threadId.slice(0, 8)}` : null,
    lastUserMessageId ? `Kullanici: ${lastUserMessageId.slice(0, 8)}` : null,
    sourceUserMessageId ? `KullaniciMesaj: ${sourceUserMessageId.slice(0, 8)}` : null,
    sourceAssistantMessageId ? `AsistanMesaj: ${sourceAssistantMessageId.slice(0, 8)}` : null,
    lastSubmittedQuery.trim() ? `Son sorgu: ${lastSubmittedQuery.trim().slice(0, 56)}` : null,
  ].filter((item): item is string => Boolean(item));
  const filteredTemplates = TEMPLATE_PROMPTS.filter((template) =>
    normalizedLeftSearch ? template.toLowerCase().includes(normalizedLeftSearch) : true,
  );
  const filteredDocuments = uploadedDocuments.filter((doc) =>
    normalizedLeftSearch ? doc.file_name.toLowerCase().includes(normalizedLeftSearch) : true,
  );
  const filteredSavedOutputs = savedOutputs.filter((item) => {
    const haystack = `${item.title ?? ''} ${item.content ?? ''}`.toLowerCase();
    return normalizedLeftSearch ? haystack.includes(normalizedLeftSearch) : true;
  });
  const uploadStageLabel = UPLOAD_STAGE_LABEL[uploadStage];
  const activeResearchIndex = researchStage ? RESEARCH_STAGE_ORDER.indexOf(researchStage) : -1;
  const researchProgressPct =
    activeResearchIndex >= 0
      ? Math.round(((activeResearchIndex + 1) / RESEARCH_STAGE_ORDER.length) * 100)
      : 0;
  const hasConversation = Boolean(lastSubmittedQuery || result || isLoading || error);
  const isUiBusy = isLoading;
  const filteredThreadList = threadList.filter((item) => {
    if (!normalizedLeftSearch) return true;
    const haystack = `${item.title ?? ''} ${item.latest_user_message ?? ''} ${item.latest_assistant_message ?? ''}`.toLowerCase();
    return haystack.includes(normalizedLeftSearch);
  });
  const activeUploadIndex = UPLOAD_STAGE_ORDER.indexOf(uploadStage);
  const jurisdictionLabel = JURISDICTION_OPTIONS.find((item) => item.value === (result?.jurisdiction ?? jurisdiction))?.label
    ?? (result?.jurisdiction ?? jurisdiction);
  const legalDomainLabel = LEGAL_DOMAIN_OPTIONS.find((item) => item.value === (result?.legal_domain ?? legalDomain))?.label
    ?? (result?.legal_domain ?? legalDomain);
  const recommendationTypeLabel =
    result?.recommendation_type === 'somut_tavsiye_gerektirir'
      ? 'Somut tavsiye için uzman gerekir'
      : result?.recommendation_type === 'olasilik_degerlendirmesi'
        ? 'Olasilik degerlendirmesi'
        : 'Genel bilgi';
  const riskLabel =
    result?.risk_level === 'yuksek'
      ? 'Yuksek Risk'
      : result?.risk_level === 'orta'
        ? 'Orta Risk'
        : 'Dusuk Risk';
  const riskBadgeClass =
    result?.risk_level === 'yuksek'
      ? 'text-red-700'
      : result?.risk_level === 'orta'
        ? 'text-amber-700'
        : 'text-emerald-700';

  function openInspector(nextTab: InspectorTab) {
    setInspectorTab(nextTab);
    setInspectorOpen(true);
  }

  function openSourceFromCitation(sourceRef: number) {
    openInspector('sources');
    setExpandedSources(true);
    setSplitViewOpen(true);
    setActiveSourceIndex(sourceRef);
    setTimeout(() => {
      document
        .getElementById(`source-${sourceRef}`)
        ?.scrollIntoView({ behavior: preferredScrollBehavior(), block: 'center' });
    }, 80);
  }

  function resetConversation() {
    setQuery('');
    setLastSubmittedQuery('');
    setResult(null);
    setError(null);
    setHasSentFirstQuery(false);
    setThreadId(null);
    setSourceUserMessageId(null);
    setSourceAssistantMessageId(null);
    setThreadMessages([]);
    setLastUserMessageId(null);
    setLastAssistantMessageId(null);
    setCopyState(null);
    setAssistantFeedback(null);
    setEditingUserQuery('');
    setIsEditingUserMessage(false);
    setShowDislikeReasons(false);
    setSelectedDislikeReason(null);
    setFeedbackError(null);
    setIsEditingUserMessage(false);
    setSplitViewOpen(false);
    setActiveSourceIndex(null);
    setInspectorOpen(false);
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(SENECEA_ACTIVE_THREAD_STORAGE_KEY);
    }
  }

  function renderStepOneSidebar() {
    return (
      <>
        <div className="border-b border-slate-200 p-3">
          <Button
            type="button"
            onClick={resetConversation}
            className="h-9 w-full justify-start gap-2 bg-slate-900 text-xs text-white hover:bg-slate-700"
          >
            <Plus className="h-3.5 w-3.5" /> Yeni Sohbet
          </Button>
        </div>
        <div className="space-y-1 p-2">
          {threadsLoading && <p className="px-2 py-1 text-xs text-slate-500">Sohbetler yükleniyor...</p>}
          {threadsError && <p className="px-2 py-1 text-xs text-red-600">{threadsError}</p>}
          {filteredThreadList.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                void selectThreadFromList(item.id);
                setLeftPaneOpen(false);
              }}
              className={cn(
                'flex w-full items-start gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-slate-100',
                threadId === item.id ? 'bg-slate-100 text-slate-900' : 'text-slate-700',
              )}
            >
              <BookOpen className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12px] font-medium">{item.title || 'Yeni Sohbet'}</span>
                <span className="block truncate text-[11px] text-slate-500">
                  {item.latest_user_message || item.latest_assistant_message || 'Mesaj yok'}
                </span>
                {item.last_message_at && (
                  <span className="block text-[10px] text-slate-400">{formatShortDateTime(item.last_message_at)}</span>
                )}
              </span>
            </button>
          ))}
        </div>
        {filteredThreadList.length === 0 && !threadsLoading && (
          <p className="px-3 pt-2 text-xs text-slate-500">Henüz sohbet yok.</p>
        )}
      </>
    );
  }

  if (currentUiPhase === 1) {
    return (
      <div className="hukuk-chat-shell h-[100svh] min-h-[100svh] w-full overflow-hidden bg-[var(--bg)] text-[var(--text)] md:h-[100dvh] md:min-h-[100dvh]">
        <input
          ref={uploadInputRef}
          type="file"
          multiple
          accept=".pdf,.doc,.docx,.txt,.md,.rtf,.csv,.json,.xml,.html,.htm,.log"
          className="hidden"
          onChange={handleDocumentUpload}
        />

        <div className="hukuk-chat-frame h-full min-h-0 w-full overflow-hidden rounded-none">
          <div className="grid h-full min-h-0 md:grid-cols-[240px_1fr]">
            <aside className="hidden border-r border-slate-200 bg-white/95 md:block">{renderStepOneSidebar()}</aside>

            {leftPaneOpen && (
              <aside className="fixed inset-0 z-50 md:hidden">
                <button
                  type="button"
                  className="absolute inset-0 bg-slate-900/40"
                  aria-label="Sohbet panelini kapat"
                  onClick={() => setLeftPaneOpen(false)}
                />
                <div className="relative h-full w-[82%] max-w-[300px] border-r border-slate-200 bg-white">
                  <div className="flex h-12 items-center justify-between border-b border-slate-200 px-3">
                    <p className="text-sm font-semibold text-slate-800">Sohbetler</p>
                    <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={() => setLeftPaneOpen(false)}>
                      <X className="h-4 w-4 text-slate-600" />
                    </Button>
                  </div>
                  {renderStepOneSidebar()}
                </div>
              </aside>
            )}

            <main className="relative flex min-h-0 flex-col bg-white/80">
              <div className="fixed left-3 top-3 z-[65] flex items-center gap-2 md:hidden">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-8 w-8 border-slate-200 bg-white"
                  onClick={() => setLeftPaneOpen(true)}
                >
                  <Menu className="h-4 w-4 text-slate-600" />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 border-slate-200 bg-white px-3 text-xs"
                  onClick={resetConversation}
                >
                  <Plus className="mr-1 h-3.5 w-3.5" /> Yeni
                </Button>
              </div>

              <div className="absolute right-3 top-3 z-10 flex items-center gap-2">
                {showResearchProgress && (
                  <Badge variant="muted" className="border-blue-200 bg-blue-50 text-[11px] text-blue-700">
                    {researchStage ? RESEARCH_STAGE_LABEL[researchStage] : 'Arastirma'}
                  </Badge>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 border-slate-200 bg-white px-3 text-xs"
                  onClick={() => openInspector((result?.sources?.length ?? 0) > 0 ? 'sources' : 'research')}
                >
                  İnceleme Paneli
                </Button>
              </div>

              <div
                className={cn(
                  'min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 pt-14 md:p-8 md:pt-8',
                  'pb-6 md:pb-8',
                )}
              >
                {!hasConversation ? (
                  <div className="flex h-full min-h-[360px] flex-col items-center justify-center pb-6 pt-14 text-center md:pb-8 md:pt-20">
                    <p className="min-h-[1.9rem] text-lg font-semibold text-blue-700">
                      {introHeadline}
                      {introHeadline.length < 'Bugün ne araştırıyoruz?'.length && (
                        <span className="hukuk-intro-caret ml-1 inline-block h-5 w-[2px] rounded-full bg-blue-600 align-[-2px]" />
                      )}
                    </p>

                    <div className="relative mb-4 mt-5">
                      <div className={cn('rounded-full border border-orange-200 bg-orange-50 p-3', showIntroGavelHit && 'hukuk-gavel-hit')}>
                        <Scale className="h-7 w-7 text-orange-500" />
                      </div>
                      {showIntroGavelHit && (
                        <span className="hukuk-impact-ping absolute -bottom-1 left-1/2 h-2 w-12 -translate-x-1/2 rounded-full bg-orange-300/80" />
                      )}
                    </div>
                    <p className="text-2xl font-semibold text-slate-800">Hukuki sorunu yaz, birlikte inceleyelim.</p>
                    <p className="mt-2 max-w-md text-sm text-slate-500">Sohbet odaklı çalış: sor, netleştir, devam et.</p>
                    <form onSubmit={handleSubmit} className="mt-6 w-full max-w-[780px] px-2 text-left">
                      <div className="hukuk-floating-composer mx-auto w-full rounded-[24px] p-3">
                        <div className="flex items-end gap-2">
                          <textarea
                            ref={composerTextareaRef}
                            placeholder="Sorunuzu yazın"
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            rows={3}
                            className="hukuk-composer-textarea min-h-[88px] w-full resize-none rounded-[18px] border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-200"
                            disabled={isUiBusy}
                          />
                          <Button
                            type="submit"
                            disabled={isUiBusy || !query.trim()}
                            className="h-11 w-11 shrink-0 rounded-2xl bg-gradient-to-br from-slate-900 via-slate-800 to-slate-700 p-0 text-white shadow-[0_12px_28px_-16px_rgba(15,23,42,0.95)] transition-all hover:-translate-y-0.5 hover:from-slate-800 hover:to-blue-700 hover:shadow-[0_20px_34px_-18px_rgba(29,78,216,0.55)]"
                            aria-label="Mesajı gönder"
                            title="Gönder"
                          >
                            {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Gavel className="h-4 w-4" />}
                          </Button>
                        </div>
                      </div>
                    </form>
                  </div>
                ) : (
                  <div className="mx-auto w-full max-w-[820px] space-y-4">
                    {threadMessages.map((message) => {
                      if (message.role === 'user') {
                        const isLastUserMsg = message.id === lastUserMessageId;
                        if (isLastUserMsg && isEditingUserMessage) {
                          return (
                            <div key={message.id} className="space-y-2">
                              <div className="flex justify-end">
                                <div className="hukuk-message-pop w-full max-w-[85%] rounded-2xl bg-slate-200 px-3 py-2 text-slate-800">
                                  <textarea
                                    ref={inlineEditTextareaRef}
                                    value={editingUserQuery}
                                    onChange={(e) => setEditingUserQuery(e.target.value)}
                                    rows={3}
                                    className="w-full resize-none bg-transparent text-sm text-slate-800 placeholder:text-slate-500 focus:outline-none"
                                    placeholder="Sorunuzu düzenleyin"
                                    disabled={isLoading}
                                  />
                                </div>
                              </div>
                              <div className="flex justify-end">
                                <div className="flex items-center gap-1">
                                  <Button type="button" variant="ghost" size="sm" className="h-8 text-xs" onClick={handleCancelEditUserMessage} disabled={isLoading}>İptal</Button>
                                  <Button type="button" size="sm" className="h-8 text-xs" onClick={handleUpdateUserMessage} disabled={isUiBusy || !editingUserQuery.trim()}>Güncelle</Button>
                                </div>
                              </div>
                            </div>
                          );
                        }
                        return (
                          <div key={message.id} className="space-y-2">
                            <div className="flex justify-end">
                              <div className="hukuk-message-pop max-w-[85%] rounded-2xl bg-slate-200 px-4 py-2.5 text-sm text-slate-800">
                                <p className="whitespace-pre-wrap">{message.content}</p>
                              </div>
                            </div>
                            {!isEditingUserMessage && (
                              <div className="flex justify-end">
                                <div className="flex items-center gap-1">
                                  <button type="button" className={cn('hukuk-icon-action', copyState === 'user' && 'text-emerald-600')} onClick={() => void copyMessageContent('user', message.content)} aria-label="Mesajı kopyala" title="Kopyala">
                                    {copyState === 'user' ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                                  </button>
                                  {isLastUserMsg && (
                                    <button type="button" className="hukuk-icon-action disabled:opacity-60" onClick={handleStartEditUserMessage} disabled={isLoading || !lastSubmittedQuery.trim()} aria-label="Mesajı düzenle" title="Düzenle">
                                      <PenLine className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      }

                      if (message.role === 'assistant') {
                        const isLastAssistantMsg = message.id === lastAssistantMessageId;
                        // Render rich content for the last message if `result` is available
                        if (isLastAssistantMsg && result) {
                          return (
                            <div key={message.id} className="space-y-2">
                              <div className="flex justify-start">
                                <div className="hukuk-message-pop max-w-[90%] rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm leading-relaxed shadow-sm">
                                  {result.answer_sentences && result.answer_sentences.length > 0 ? (
                                    <p className="space-y-0.5 leading-relaxed">
                                      {result.answer_sentences.map((sentence) => (
                                        <span key={sentence.sentence_id}>
                                          <span className={cn(sentence.is_grounded ? 'text-slate-800' : 'italic text-orange-600')}>{sentence.text}</span>
                                          {sentence.source_refs.map((ref) => (
                                            <button key={ref} type="button" onClick={() => openSourceFromCitation(ref)} className="ml-1 rounded bg-slate-100 px-1 py-0.5 text-xs text-slate-600 hover:bg-slate-200 hover:text-slate-800">
                                              <sup>({ref})</sup>
                                            </button>
                                          ))}{' '}
                                        </span>
                                      ))}
                                    </p>
                                  ) : (
                                    <p className="whitespace-pre-wrap">{summaryText || result.answer}</p>
                                  )}
                                  {(result.sources ?? []).length > 0 && (
                                    <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2">
                                      <span className="text-[11px] text-slate-500">Kaynak:</span>
                                      {(result.sources ?? []).map((_, index) => (
                                        <button key={`inline-citation-${index + 1}`} type="button" onClick={() => openSourceFromCitation(index + 1)} className="rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600 hover:bg-slate-200">
                                          ({index + 1})
                                        </button>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              </div>
                              <div className="flex justify-start pl-1">
                                <div className="max-w-[90%] space-y-2">
                                  <div className="flex flex-wrap items-center gap-1">
                                    <button type="button" className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-600 hover:border-slate-300 hover:text-slate-800" onClick={() => void copyMessageContent('assistant', result.answer)}>
                                      <Copy className="mr-1 inline h-3 w-3" />
                                      {copyState === 'assistant' ? 'Kopyalandi' : 'Kopyala'}
                                    </button>
                                    <button
                                      type="button"
                                      className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-600 hover:border-blue-300 hover:text-blue-700"
                                      onClick={() => transferMessageToEditor(result.answer)}
                                    >
                                      <FileText className="mr-1 inline h-3 w-3" />
                                      Editore Aktar
                                    </button>
                                    <button type="button" className={cn('rounded-full border px-2.5 py-1 text-[11px] disabled:opacity-60', assistantFeedback === 'like' ? 'border-emerald-300 bg-emerald-50 text-emerald-700' : 'border-slate-200 bg-white text-slate-600 hover:border-emerald-300 hover:text-emerald-700')} disabled={feedbackPending || !lastAssistantMessageId} onClick={() => void submitAssistantFeedback('like')}>
                                      <ThumbsUp className="mr-1 inline h-3 w-3" />
                                      Begendim
                                    </button>
                                    <button type="button" className={cn('rounded-full border px-2.5 py-1 text-[11px] disabled:opacity-60', assistantFeedback === 'dislike' ? 'border-red-300 bg-red-50 text-red-700' : 'border-slate-200 bg-white text-slate-600 hover:border-red-300 hover:text-red-700')} disabled={feedbackPending || !lastAssistantMessageId} onClick={() => setShowDislikeReasons((value) => !value)}>
                                      <ThumbsDown className="mr-1 inline h-3 w-3" />
                                      Begenmedim
                                    </button>
                                    <button
                                      type="button"
                                      className={cn(
                                        'rounded-full border px-2.5 py-1 text-[11px] disabled:opacity-60',
                                        showComplaintForm
                                          ? 'border-orange-300 bg-orange-50 text-orange-700'
                                          : 'border-slate-200 bg-white text-slate-600 hover:border-orange-300 hover:text-orange-700',
                                      )}
                                      disabled={feedbackPending || !lastAssistantMessageId}
                                      onClick={() => setShowComplaintForm((value) => !value)}
                                    >
                                      Sikayet Et
                                    </button>
                                  </div>
                                  {showDislikeReasons && (
                                    <div className="rounded-xl border border-red-100 bg-red-50/70 p-2">
                                      <p className="mb-2 text-[11px] font-medium text-red-700">Neden?</p>
                                      <div className="flex flex-wrap gap-1.5">
                                        {DISLIKE_REASON_OPTIONS.map((option) => (
                                          <button
                                            key={option.value}
                                            type="button"
                                            className={cn('rounded-full border px-2.5 py-1 text-[11px]', selectedDislikeReason === option.value ? 'border-red-300 bg-red-100 text-red-700' : 'border-red-200 bg-white text-red-600 hover:bg-red-100')}
                                            disabled={feedbackPending || !lastAssistantMessageId}
                                            onClick={() => {
                                              if (option.value === 'diger') {
                                                setSelectedDislikeReason('diger');
                                                setShowComplaintForm(true);
                                                return;
                                              }
                                              void submitAssistantFeedback('dislike', option.value);
                                            }}
                                          >
                                            {option.label}
                                          </button>
                                        ))}
                                      </div>
                                    </div>
                                  )}
                                  {showComplaintForm && (
                                    <div className="rounded-xl border border-orange-100 bg-orange-50/70 p-2">
                                      <p className="mb-1 text-[11px] font-medium text-orange-700">Sikayet detayı</p>
                                      <textarea
                                        rows={3}
                                        value={complaintText}
                                        onChange={(event) => setComplaintText(event.target.value)}
                                        placeholder="Neden şikayet ettiğinizi yazın..."
                                        className="w-full resize-y rounded-md border border-orange-200 bg-white px-2 py-1 text-xs text-slate-700 outline-none focus:ring-2 focus:ring-orange-200"
                                        disabled={feedbackPending}
                                      />
                                      <div className="mt-2 flex justify-end">
                                        <Button
                                          type="button"
                                          size="sm"
                                          className="h-7 px-2 text-xs"
                                          disabled={feedbackPending || !lastAssistantMessageId}
                                          onClick={() => void submitComplaint()}
                                        >
                                          Sikayeti Gönder
                                        </Button>
                                      </div>
                                    </div>
                                  )}
                                  {feedbackError && <p className="text-[11px] text-red-600">{feedbackError}</p>}
                                </div>
                              </div>
                              <div className="flex justify-start pl-1">
                                <p className="max-w-[90%] text-xs text-slate-500">
                                  {result.legal_disclaimer?.disclaimer_text || 'Nihai hukuki gorus yerine gecmez. Kritik adimlardan önce birincil kaynak dogrulamasi yapin.'}
                                </p>
                              </div>
                              <div className="flex justify-start pl-1">
                                <div className="max-w-[90%] rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700">
                                  <p className="font-medium text-slate-800">
                                    Alan: {legalDomainLabel} | Yargi: {jurisdictionLabel} | Guven: {result.confidence_level ?? 'Bilinmiyor'} | {riskLabel}
                                  </p>
                                  {result.ai_identity_notice && (
                                    <p className="mt-1 text-slate-600">{result.ai_identity_notice}</p>
                                  )}
                                  {(result.action_plan?.length ?? 0) > 0 && (
                                    <details className="mt-2">
                                      <summary className="cursor-pointer text-[11px] font-semibold text-slate-700">Adım adım rehber</summary>
                                      <div className="mt-1 space-y-1">
                                        {(result.action_plan ?? []).slice(0, 5).map((item, idx) => (
                                          <p key={`step-one-action-${idx}`}>{idx + 1}. {item}</p>
                                        ))}
                                      </div>
                                    </details>
                                  )}
                                  {result.human_handoff_recommended && (
                                    <div className="mt-2 rounded-md border border-red-100 bg-red-50 p-2 text-red-800">
                                      <p className="font-medium">Yuksek risk: uzman avukat incelemesi onerilir.</p>
                                      {result.human_handoff_reason && <p className="mt-1 text-[11px]">Gerekce: {result.human_handoff_reason}</p>}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        }
                        // Render simple bubble for older assistant messages
                        return (
                          <div key={message.id} className="space-y-2">
                            <div className="flex justify-start">
                              <div className="hukuk-message-pop max-w-[85%] rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-800 shadow-sm">
                                <p className="whitespace-pre-wrap">{message.content}</p>
                              </div>
                            </div>
                            <div className="flex justify-start pl-1">
                              <div className="flex flex-wrap items-center gap-1">
                                <button
                                  type="button"
                                  className={cn(
                                    'rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-600 hover:border-slate-300 hover:text-slate-800',
                                    copyState === 'assistant' && 'text-emerald-600',
                                  )}
                                  onClick={() => void copyMessageContent('assistant', message.content)}
                                >
                                  <Copy className="mr-1 inline h-3 w-3" />
                                  {copyState === 'assistant' ? 'Kopyalandi' : 'Kopyala'}
                                </button>
                                <button
                                  type="button"
                                  className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-600 hover:border-blue-300 hover:text-blue-700"
                                  onClick={() => transferMessageToEditor(message.content)}
                                >
                                  <FileText className="mr-1 inline h-3 w-3" />
                                  Editore Aktar
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      }
                      return null;
                    })}

                    {isLoading && (
                      <div className="flex justify-start">
                        <div className="hukuk-message-pop inline-flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-600">
                          <Loader2 className="h-4 w-4 animate-spin text-slate-500" />
                          Yanit hazirlaniyor...
                        </div>
                      </div>
                    )}

                    {error && !isLoading && (
                      <div className="flex justify-start">
                        <div className="hukuk-message-pop max-w-[85%] rounded-2xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
                          {error.message}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {hasConversation && (
                <form
                  onSubmit={handleSubmit}
                  className="sticky bottom-0 z-50 shrink-0 border-t border-slate-200/80 bg-white/90 px-4 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 backdrop-blur md:px-8 md:pb-4 md:pt-3"
                >
                  <div className="hukuk-floating-composer mx-auto w-full max-w-[980px] rounded-[28px] p-3">
                  <div className="relative mb-2">
                    <textarea
                      ref={composerTextareaRef}
                      placeholder="Sorunuzu yazın"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      rows={3}
                      className="hukuk-composer-textarea w-full resize-none rounded-[22px] border-0 bg-transparent px-3 py-2 pr-10 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-0"
                      disabled={isUiBusy}
                    />
                    {isComposerScrollable && (
                      <div className="absolute bottom-2 right-2 flex flex-col gap-1">
                        <button
                          type="button"
                          onClick={() => scrollComposerContent('up')}
                          className="rounded border border-slate-200 bg-white p-1 text-slate-500 hover:text-slate-700"
                          aria-label="Yukari kaydir"
                        >
                          <ChevronUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => scrollComposerContent('down')}
                          className="rounded border border-slate-200 bg-white p-1 text-slate-500 hover:text-slate-700"
                          aria-label="Asagi kaydir"
                        >
                          <ChevronDown className="h-3 w-3" />
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 px-1">
                    <label className="mr-2 inline-flex items-center gap-2 text-[11px] text-slate-600">
                      <input
                        type="checkbox"
                        className="h-3.5 w-3.5 rounded border-slate-300"
                        checked={legalDisclaimerAccepted}
                        onChange={(event) => setLegalDisclaimerAccepted(event.target.checked)}
                        disabled={isUiBusy}
                      />
                      Nihai hukuki sorumluluk insandadir
                    </label>
                    <label className="inline-flex items-center gap-1 text-[11px] text-slate-600">
                      <input
                        type="checkbox"
                        className="h-3.5 w-3.5 rounded border-slate-300"
                        checked={saveHistoryEnabled}
                        onChange={(event) => setSaveHistoryEnabled(event.target.checked)}
                        disabled={isUiBusy}
                      />
                      Sohbet kaydedilsin
                    </label>
                    <label className="inline-flex items-center gap-1 text-[11px] text-slate-600">
                      <input
                        type="checkbox"
                        className="h-3.5 w-3.5 rounded border-slate-300"
                        checked={privacyAutoMaskSensitiveData}
                        onChange={(event) => setPrivacyAutoMaskSensitiveData(event.target.checked)}
                        disabled={isUiBusy}
                      />
                      Hassas veriyi maskele
                    </label>
                    <label className="inline-flex items-center gap-1 text-[11px] text-slate-600">
                      <input
                        type="checkbox"
                        className="h-3.5 w-3.5 rounded border-slate-300"
                        checked={privacyAllowTrainingUse}
                        onChange={(event) => setPrivacyAllowTrainingUse(event.target.checked)}
                        disabled={isUiBusy}
                      />
                      Egitimde kullanima izin ver
                    </label>
                    <label className="inline-flex items-center gap-1 text-[11px] text-slate-600">
                      <input
                        type="checkbox"
                        className="h-3.5 w-3.5 rounded border-slate-300"
                        checked={privacyAllowExternalTransfer}
                        onChange={(event) => setPrivacyAllowExternalTransfer(event.target.checked)}
                        disabled={isUiBusy}
                      />
                      Dis sisteme aktarima izin ver
                    </label>
                    <select
                      value={jurisdiction}
                      onChange={(event) => setJurisdiction(event.target.value as JurisdictionCode)}
                      className="h-8 rounded-md border border-slate-200 bg-white px-2 text-[11px] text-slate-700"
                      disabled={isUiBusy}
                    >
                      {JURISDICTION_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>{option.label}</option>
                      ))}
                    </select>
                    <select
                      value={legalDomain}
                      onChange={(event) => setLegalDomain(event.target.value as LegalDomainCode)}
                      className="h-8 rounded-md border border-slate-200 bg-white px-2 text-[11px] text-slate-700"
                      disabled={isUiBusy}
                    >
                      {LEGAL_DOMAIN_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>{option.label}</option>
                      ))}
                    </select>
                    <select
                      value={userProfileMode}
                      onChange={(event) => setUserProfileMode(event.target.value as UserProfileMode)}
                      className="h-8 rounded-md border border-slate-200 bg-white px-2 text-[11px] text-slate-700"
                      disabled={isUiBusy}
                    >
                      {USER_PROFILE_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>{option.label}</option>
                      ))}
                    </select>
                    <select
                      value={responseLanguage}
                      onChange={(event) => setResponseLanguage(event.target.value as ResponseLanguage)}
                      className="h-8 rounded-md border border-slate-200 bg-white px-2 text-[11px] text-slate-700"
                      disabled={isUiBusy}
                    >
                      {RESPONSE_LANGUAGE_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>{option.label}</option>
                      ))}
                    </select>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="hukuk-plain-action h-8 w-8 p-0 text-xs"
                      onClick={() => {
                        uploadInputRef.current?.click();
                      }}
                      disabled={isUiBusy || isUploading}
                      title="Belge ekle"
                    >
                      <Paperclip className="h-3.5 w-3.5" />
                    </Button>
                    <div ref={modeMenuRef} className="relative">
                      <button
                        type="button"
                        disabled={isUiBusy}
                        onClick={() => setIsModeMenuOpen((value) => !value)}
                        className="hukuk-mode-flat flex h-8 min-w-[104px] max-w-[140px] items-center justify-between gap-1.5 rounded-lg px-2 text-[11px]"
                        aria-haspopup="menu"
                        aria-expanded={isModeMenuOpen}
                      >
                        <span className="truncate">{selectedTierMeta.label}</span>
                        <ChevronDown className={cn('h-3 w-3 transition-transform', isModeMenuOpen && 'rotate-180')} />
                      </button>

                      {isModeMenuOpen && (
                        <div className="absolute bottom-[calc(100%+0.45rem)] right-0 z-[90] w-56 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_22px_35px_-24px_rgba(15,23,42,0.45)] md:bottom-auto md:right-auto md:left-[calc(100%+0.45rem)] md:top-1/2 md:-translate-y-1/2">
                          {TIER_OPTIONS.map((option) => {
                            const isActive = option.value === effectiveSelectedTier;
                            return (
                              <button
                                key={option.value}
                                type="button"
                                role="menuitem"
                                disabled={isUiBusy}
                                onClick={() => {
                                  setSelectedTier(option.value);
                                  setIsModeMenuOpen(false);
                                }}
                                className={cn(
                                  'flex w-full flex-col px-3 py-2 text-left text-xs transition-colors',
                                  isActive
                                    ? 'bg-slate-100 text-slate-900'
                                    : 'text-slate-700 hover:bg-slate-50',
                                )}
                              >
                                <span className="font-semibold leading-tight">{option.label}</span>
                                <span className="mt-0.5 text-[10px] leading-tight opacity-80">{option.description}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <Button
                      type="submit"
                      disabled={isUiBusy || !query.trim()}
                      className={cn(
                        'ml-auto h-10 w-10 rounded-2xl bg-gradient-to-br from-slate-900 via-slate-800 to-slate-700 p-0 text-white shadow-[0_12px_28px_-16px_rgba(15,23,42,0.95)] transition-all hover:-translate-y-0.5 hover:from-slate-800 hover:to-blue-700 hover:shadow-[0_20px_34px_-18px_rgba(29,78,216,0.55)]',
                        sendButtonAnimation > 0 && 'is-strike',
                      )}
                      aria-label="Mesajı gönder"
                      title="Gönder"
                    >
                      {isLoading ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Gavel
                          key={`send-icon-${sendButtonAnimation}`}
                          className={cn('h-5 w-5', sendButtonAnimation > 0 && 'hukuk-send-animation')}
                        />
                      )}
                    </Button>                    
                  </div>

                  </div>
                </form>
              )}
            </main>

            {inspectorOpen && (
              <aside className="fixed inset-0 z-[70]">
                <button
                  type="button"
                  className="absolute inset-0 bg-slate-900/35"
                  aria-label="İnceleme Paneli kapat"
                  onClick={() => setInspectorOpen(false)}
                />
                <div className="hukuk-inspector-panel absolute right-0 top-0 h-full w-full max-w-[420px] overflow-y-auto p-3">
                  <div className="mb-3 grid grid-cols-3 gap-2">
                    <Button type="button" size="sm" variant={inspectorTab === 'sources' ? 'default' : 'outline'} className="text-xs" onClick={() => setInspectorTab('sources')}>
                      Kaynaklar
                    </Button>
                    <Button type="button" size="sm" variant={inspectorTab === 'documents' ? 'default' : 'outline'} className="text-xs" onClick={() => setInspectorTab('documents')}>
                      Belgeler
                    </Button>
                    <Button type="button" size="sm" variant={inspectorTab === 'research' ? 'default' : 'outline'} className="text-xs" onClick={() => setInspectorTab('research')}>
                      Arastirma
                    </Button>
                  </div>

                  {inspectorTab === 'sources' && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Kaynak Listesi</p>
                        <Badge variant="muted" className="text-xs">
                          {(result?.sources ?? []).length}
                        </Badge>
                      </div>

                      {(result?.sources ?? []).length === 0 && <p className="text-xs text-slate-500">Henüz kaynak yok.</p>}

                      {(result?.sources ?? []).map((src, idx) => (
                        <div
                          id={`source-${idx + 1}`}
                          key={src.id ?? src.doc_id ?? `source-${idx + 1}`}
                          className={cn(
                            'rounded-md border border-slate-200 p-2 text-xs text-slate-700',
                            activeSourceIndex === idx + 1 && splitViewOpen && 'border-blue-300 bg-blue-50/50',
                          )}
                        >
                          <div className="mb-1 flex items-start justify-between gap-2">
                            <p className="font-semibold">[{idx + 1}] {src.title ?? src.citation ?? `Kaynak ${idx + 1}`}</p>
                            <Badge variant="muted" className="text-[11px]">
                              {SOURCE_CLASS_LABEL[src.quality_source_class ?? ''] ?? src.source_type ?? 'Kaynak'}
                            </Badge>
                          </div>
                          <p className="line-clamp-3 text-slate-600">{src.content}</p>
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            {src.citation_date && (
                              <Badge variant="muted" className="text-[11px]">
                                Tarih {src.citation_date}
                              </Badge>
                            )}
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 text-[11px]"
                              onClick={() => {
                                setActiveSourceIndex(idx + 1);
                                setSplitViewOpen(true);
                              }}
                            >
                              Snippeti ac
                            </Button>
                            {src.source_url && (
                              <a
                                href={src.source_url}
                                target="_blank"
                                rel="noreferrer"
                                className="rounded-md border border-slate-200 px-2 py-1 text-[11px] text-blue-700 hover:bg-blue-50"
                              >
                                Kaynagi ac
                              </a>
                            )}
                          </div>
                        </div>
                      ))}

                      <SourceSplitViewer
                        sources={result?.sources ?? []}
                        selectedIndex={activeSourceIndex}
                        isOpen={splitViewOpen}
                        onSelect={(index) => setActiveSourceIndex(index)}
                        onClose={() => setSplitViewOpen(false)}
                      />
                    </div>
                  )}

                  {inspectorTab === 'documents' && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Belge Akisi</p>
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 text-xs"
                            disabled={isLoading || isUploading}
                            onClick={() => uploadInputRef.current?.click()}
                          >
                            <Upload className="mr-1 h-3.5 w-3.5" /> Belge Yükle
                          </Button>
                          {isUploading && (
                            <Button type="button" size="sm" variant="outline" className="h-8 text-xs" onClick={handleCancelUpload}>
                              Durdur
                            </Button>
                          )}
                        </div>
                      </div>

                      {showUploadProgress && (
                        <div className="rounded-md border border-slate-200 bg-slate-50 p-2">
                          <div className="mb-1 flex items-center justify-between text-[11px] text-slate-600">
                            <span>Durum: {uploadStageLabel}</span>
                            <span>%{uploadProgressPct}</span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                            <div className="h-full rounded-full bg-blue-500 transition-all" style={{ width: `${uploadProgressPct}%` }} />
                          </div>
                        </div>
                      )}

                      <div className="rounded-md border border-slate-200 bg-white p-2 text-[11px] text-slate-600">
                        <p className="mb-1 font-medium text-slate-700">Yükleme adımları</p>
                        <div className="grid gap-1">
                          {UPLOAD_STAGE_ORDER.map((stage, index) => (
                            <div key={stage} className="flex items-center justify-between">
                              <span>{UPLOAD_STAGE_LABEL[stage]}</span>
                              <span
                                className={cn(
                                  'text-[10px]',
                                  uploadStage === stage
                                    ? 'text-blue-700'
                                    : index < activeUploadIndex
                                      ? 'text-emerald-700'
                                      : 'text-slate-400',
                                )}
                              >
                                {uploadStage === stage ? 'Aktif' : index < activeUploadIndex ? 'Tamamlandi' : 'Bekliyor'}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      {isUploading && <p className="text-xs text-blue-700">Belge yükleme adımı çalışıyor.</p>}
                      {uploadError && <p className="text-xs text-red-600">{uploadError}</p>}

                      {uploadedDocuments.length === 0 ? (
                        <p className="text-xs text-slate-500">Yuklu belge bulunmuyor.</p>
                      ) : (
                        uploadedDocuments.map((doc) => (
                          <div key={doc.doc_id} className="rounded-md border border-slate-200 p-2 text-xs">
                            <div className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={doc.selected}
                                onChange={() =>
                                  setUploadedDocuments((prev) =>
                                    prev.map((item) =>
                                      item.doc_id === doc.doc_id ? { ...item, selected: !item.selected } : item,
                                    ),
                                  )
                                }
                                className="h-3.5 w-3.5"
                              />
                              <span className="flex-1 truncate text-slate-700">{doc.file_name}</span>
                              <button
                                type="button"
                                onClick={() => setUploadedDocuments((prev) => prev.filter((item) => item.doc_id !== doc.doc_id))}
                                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                                aria-label="Belgeyi kaldir"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {inspectorTab === 'research' && (
                    <div className="space-y-2 text-xs text-slate-600">
                      <p className="font-semibold uppercase tracking-wide text-slate-500">Arastirma Durumu</p>
                      <div className="rounded-md border border-slate-200 p-2">Kapsam: {chatModeLabel} | Mod: {selectedTierMeta.label}</div>
                      <div className="rounded-md border border-blue-100 bg-blue-50/60 p-2">
                        <div className="mb-1 flex items-center justify-between">
                          <span className="font-medium text-blue-900">Anlik durum</span>
                          <span className="text-[11px] text-blue-700">%{researchProgressPct}</span>
                        </div>
                        <p className="text-[11px] text-blue-800">{researchStage ? RESEARCH_STAGE_LABEL[researchStage] : 'Hazırlanıyor'}</p>
                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-blue-100">
                          <div className="h-full rounded-full bg-blue-600 transition-all" style={{ width: `${researchProgressPct}%` }} />
                        </div>
                      </div>
                      <div className="rounded-md border border-slate-200 p-2">
                        <p className="mb-2 font-medium text-slate-700">Adimlar</p>
                        <div className="space-y-1">
                          {RESEARCH_STAGE_ORDER.map((stage, index) => {
                            const status =
                              index < activeResearchIndex ? 'Tamamlandi' : index === activeResearchIndex ? 'Aktif' : 'Bekliyor';
                            return (
                              <div key={stage} className="flex items-center justify-between gap-2 rounded border border-slate-100 px-2 py-1">
                                <span>{RESEARCH_STAGE_LABEL[stage]}</span>
                                <span className="text-[11px] text-slate-500">{status}</span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                      <div className="rounded-md border border-amber-200 bg-amber-50 p-2 text-amber-800">
                        Nihai hukuki gorus yerine gecmez. Kritik kararlar oncesi birincil kaynak dogrulamasi yapin.
                      </div>
                    </div>
                  )}
                </div>
              </aside>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="hukuk-neo flex min-h-[calc(100vh-12rem)] flex-col space-y-4">
      <div className="fixed left-4 top-3 z-[65] md:hidden">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 border-slate-200 bg-white px-3 text-xs shadow-sm"
          onClick={() => setLeftPaneOpen((value) => !value)}
        >
          <Menu className="mr-1 h-3.5 w-3.5" />
          {leftPaneOpen ? 'Paneli Kapat' : 'Sohbetler'}
        </Button>
      </div>

      <input
        ref={uploadInputRef}
        type="file"
        multiple
        accept=".pdf,.doc,.docx,.txt,.md,.rtf,.csv,.json,.xml,.html,.htm,.log"
        className="hidden"
        onChange={handleDocumentUpload}
      />

      <div className="grid min-h-0 flex-1 gap-4 xl:grid-cols-[260px_minmax(0,1fr)]">
        {leftPaneOpen && (
          <aside className="hukuk-panel rounded-xl border p-3">
          <div className="mb-3 grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant={leftPaneTab === 'files' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setLeftPaneTab('files')}
              className="text-xs"
            >
              Dosyalar
            </Button>
            <Button
              type="button"
              variant={leftPaneTab === 'history' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setLeftPaneTab('history')}
              className="text-xs"
            >
              Geçmiş
            </Button>
            <Button
              type="button"
              variant={leftPaneTab === 'search' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setLeftPaneTab('search')}
              className="text-xs"
            >
              Arama
            </Button>
            <Button
              type="button"
              variant={leftPaneTab === 'templates' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setLeftPaneTab('templates')}
              className="text-xs"
            >
              Şablonlar
            </Button>
          </div>

          <Input
            value={leftSearchTerm}
            onChange={(event) => setLeftSearchTerm(event.target.value)}
            placeholder="Dosya veya sablon ara"
            className="mb-3 h-8 text-xs"
          />

          {leftPaneTab === 'files' && (
            <div className="space-y-3">
              <div className="rounded-md border border-slate-200 bg-slate-50 p-2 text-xs text-slate-600">
                Matter: {queryCaseId.trim() || 'Genel Calisma Alani'}
              </div>
              {filteredDocuments.length === 0 ? (
                <p className="text-xs text-slate-500">Belge bulunamadı.</p>
              ) : (
                filteredDocuments.map((doc) => (
                  <div key={doc.doc_id} className="rounded-md border border-slate-200 p-2 text-xs text-slate-700">
                    <p className="truncate font-medium">{doc.file_name}</p>
                    <p className="mt-1 text-[11px] text-slate-500">ID: {doc.doc_id.slice(0, 8)}</p>
                  </div>
                ))
              )}
              <div className="border-t border-slate-200 pt-2">
                <p className="mb-2 text-[11px] font-medium text-slate-600">Kaydedilen Ciktilar</p>
                {filteredSavedOutputs.length === 0 ? (
                  <p className="text-xs text-slate-500">Kayıtlı çıktı bulunamadı.</p>
                ) : (
                  <div className="space-y-2">
                    {filteredSavedOutputs.slice(0, 12).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className="w-full rounded-md border border-slate-200 p-2 text-left text-xs hover:border-blue-200 hover:bg-blue-50"
                        onClick={() => {
                          const text = (item.content ?? '').trim();
                          if (!text) return;
                          setQuery(text.slice(0, 4000));
                          setLastSavedOutputId(item.id);
                        }}
                      >
                        <p className="truncate font-medium text-slate-700">{item.title ?? 'Kayıtlı Cikti'}</p>
                        <p className="mt-1 text-[11px] text-slate-500">
                          v{item.version_no ?? 1} · {(item.id ?? '').slice(0, 8)}
                        </p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="border-t border-slate-200 pt-2">
                <p className="mb-2 text-[11px] font-medium text-slate-600">Müvekkil Taslakları</p>
                {clientDrafts.length === 0 ? (
                  <p className="text-xs text-slate-500">Taslak bulunamadı.</p>
                ) : (
                  <div className="space-y-2">
                    {clientDrafts.slice(0, 8).map((draft) => (
                      <Link
                        key={draft.id}
                        href="/dashboard/clients"
                        className="block rounded-md border border-slate-200 p-2 text-xs hover:border-blue-200 hover:bg-blue-50"
                      >
                        <p className="truncate font-medium text-slate-700">{draft.title ?? 'Müvekkil Taslağı'}</p>
                        <p className="mt-1 text-[11px] text-slate-500">
                          {draft.status} · {(draft.id ?? '').slice(0, 8)}
                        </p>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {leftPaneTab === 'history' && (
            <div className="space-y-2">
              {threadsLoading && <p className="text-xs text-slate-500">Sohbet listesi yükleniyor...</p>}
              {threadsError && <p className="text-xs text-red-600">{threadsError}</p>}
              {filteredThreadList.length > 0 && (
                <div className="space-y-1">
                  {filteredThreadList.map((item) => (
                    <button
                      key={`history-thread-${item.id}`}
                      type="button"
                      onClick={() => void selectThreadFromList(item.id)}
                      className={cn(
                        'w-full rounded-md border p-2 text-left text-xs',
                        threadId === item.id
                          ? 'border-blue-200 bg-blue-50 text-blue-900'
                          : 'border-slate-200 text-slate-700 hover:border-blue-200 hover:bg-blue-50',
                      )}
                    >
                      <p className="truncate font-medium">{item.title || 'Yeni Sohbet'}</p>
                      <p className="mt-1 line-clamp-2 text-[11px] text-slate-500">
                        {item.latest_user_message || item.latest_assistant_message || 'Mesaj yok'}
                      </p>
                      {item.last_message_at && (
                        <p className="mt-1 text-[10px] text-slate-400">{formatShortDateTime(item.last_message_at)}</p>
                      )}
                    </button>
                  ))}
                </div>
              )}
              {threadMessages.length === 0 && historyEntries.length === 0 ? (
                <p className="text-xs text-slate-500">Heniz gecmis kaydı yok.</p>
              ) : (
                <>
                  {historyEntries.map((item) => (
                    <div key={item} className="rounded-md border border-slate-200 p-2 text-xs text-slate-700">
                      {item}
                    </div>
                  ))}
                  {threadMessages.slice(-20).map((message) => (
                    <div key={message.id} className="rounded-md border border-slate-200 p-2 text-xs text-slate-700">
                      <p className="mb-1 font-medium text-slate-600">
                        {message.role === 'assistant' ? 'Asistan' : 'Kullanici'} · {(message.id ?? '').slice(0, 8)}
                      </p>
                      <p className="line-clamp-4 whitespace-pre-wrap">{message.content}</p>
                    </div>
                  ))}
                </>
              )}
            </div>
          )}

          {leftPaneTab === 'search' && (
            <div className="space-y-2 text-xs text-slate-600">
              <p className="font-medium text-slate-700">Arama Sonuçları</p>
              {filteredTemplates.slice(0, 3).map((template) => (
                <div key={template} className="rounded-md border border-slate-200 p-2">
                  {template}
                </div>
              ))}
              {filteredDocuments.slice(0, 3).map((doc) => (
                <div key={doc.doc_id} className="rounded-md border border-slate-200 p-2">
                  {doc.file_name}
                </div>
              ))}
            </div>
          )}

          {leftPaneTab === 'templates' && (
            <div className="space-y-2">
              {filteredTemplates.map((template) => (
                <button
                  key={template}
                  type="button"
                  onClick={() => setQuery(template)}
                  className="w-full rounded-md border border-slate-200 p-2 text-left text-xs text-slate-700 hover:border-blue-200 hover:bg-blue-50"
                >
                  {template}
                </button>
              ))}
            </div>
          )}
          </aside>
        )}

        <section className="flex min-h-0 flex-col space-y-4">
          <div className="mx-auto flex w-full max-w-[860px] items-center justify-end gap-2">
            <div className="flex items-center gap-2">
              <Input
                value={queryCaseId}
                onChange={(event) => setQueryCaseId(event.target.value)}
                placeholder="Case UUID (opsiyonel)"
                className="hidden h-8 w-56 text-xs xl:block"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="hidden xl:inline-flex"
                onClick={() => setLeftPaneOpen((value) => !value)}
              >
                {leftPaneOpen ? 'Paneli Kapat' : 'Paneli Ac'}
              </Button>
              {!inspectorOpen && (result?.sources?.length ?? 0) > 0 && (
                <button
                  type="button"
                  onClick={() => openInspector('sources')}
                  className="hukuk-chip rounded-full px-3 py-1 text-xs font-medium"
                >
                  Kaynaklar ({result?.sources.length ?? 0})
                </button>
              )}
              <Button type="button" variant="outline" size="sm" onClick={() => setInspectorOpen((value) => !value)}>
                {inspectorOpen ? 'Kaynak Panelini Kapat' : 'Kaynak Panelini Ac'}
              </Button>
            </div>
          </div>

          <div className="mx-auto w-full max-w-[860px] flex-1 space-y-4 overflow-y-auto pb-6">
            {featureFlags.memory_dashboard_v1 && <SeneceaMemoryPanel />}

            {!hasConversation && (
              <div className="rounded-2xl border border-slate-200 bg-gradient-to-b from-white to-slate-50 p-6 text-center">
                <p className="text-sm font-semibold text-slate-900">Calismaya baslayin</p>
                <p className="mt-1 text-xs text-slate-500">
                  Sorunuzu yazın; sistem adım adım araştırıp kaynakları sağ panelde göstersin.
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  {TEMPLATE_PROMPTS.slice(0, 3).map((template) => (
                    <button
                      key={template}
                      type="button"
                      onClick={() => setQuery(template)}
                      className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-600 hover:border-blue-200 hover:text-blue-700"
                    >
                      {template.slice(0, 56)}{template.length > 56 ? '…' : ''}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {hasConversation && (
              <>
            {threadMessages.length > 0 && (
              <div className="space-y-2">
                {threadMessages.slice(-8).map((message) => (
                  <div
                    key={message.id}
                    className={cn(
                      'max-w-[82%] rounded-2xl px-4 py-2 text-sm shadow-sm',
                      message.role === 'assistant'
                        ? 'border border-slate-200 bg-white text-slate-800'
                        : 'ml-auto bg-slate-200 text-slate-800',
                    )}
                  >
                    <p className="whitespace-pre-wrap">{message.content}</p>
                  </div>
                ))}
              </div>
            )}
            {lastSubmittedQuery && (
              <div className="space-y-2">
                <div className="flex justify-end">
                  {isEditingUserMessage ? (
                    <div className="w-full max-w-[80%] rounded-2xl bg-slate-200 px-3 py-2 text-sm text-slate-800 shadow-sm">
                      <textarea
                        ref={inlineEditTextareaRef}
                        value={editingUserQuery}
                        onChange={(e) => setEditingUserQuery(e.target.value)}
                        rows={3}
                        className="w-full resize-none bg-transparent text-sm text-slate-800 placeholder:text-slate-500 focus:outline-none"
                        placeholder="Sorunuzu düzenleyin"
                        disabled={isLoading}
                      />
                    </div>
                  ) : (
                    <div className="max-w-[80%] rounded-2xl bg-slate-200 px-4 py-2 text-sm text-slate-800 shadow-sm">
                      {lastSubmittedQuery}
                    </div>
                  )}
                </div>
                <div className="flex justify-end">
                  <div className="flex items-center gap-1">
                    {isEditingUserMessage ? (
                      <>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-8 text-xs"
                          onClick={handleCancelEditUserMessage}
                          disabled={isLoading}
                        >
                          İptal
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          className="h-8 text-xs"
                          onClick={handleUpdateUserMessage}
                          disabled={isUiBusy || !editingUserQuery.trim()}
                        >
                          Güncelle
                        </Button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          className={cn(
                            'hukuk-icon-action',
                            copyState === 'user' && 'text-emerald-600',
                          )}
                          onClick={() => void copyMessageContent('user', lastSubmittedQuery)}
                          aria-label="Mesajı kopyala"
                          title="Kopyala"
                        >
                          {copyState === 'user' ? (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          className="hukuk-icon-action disabled:opacity-60"
                          onClick={handleStartEditUserMessage}
                          disabled={isLoading || !lastSubmittedQuery.trim()}
                          aria-label="Mesajı düzenle"
                          title="Düzenle"
                        >
                          <PenLine className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            )}

            {showResearchProgress && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="font-semibold text-slate-800">Sistem durumu: {researchStage ? RESEARCH_STAGE_LABEL[researchStage] : 'Hazırlanıyor'}</p>
                  <Badge variant="muted" className="text-xs">
                    %{researchProgressPct}
                  </Badge>
                </div>
                <div className="hukuk-progress-scan h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                  <div className="h-full rounded-full bg-blue-500 transition-all" style={{ width: `${researchProgressPct}%` }} />
                </div>
                <div className="mt-2 grid gap-1 sm:grid-cols-2">
                  {RESEARCH_STAGE_ORDER.map((stage, index) => {
                    const status =
                      index < activeResearchIndex
                        ? 'tamamlandi'
                        : index === activeResearchIndex
                          ? 'aktif'
                          : 'bekliyor';
                    return (
                      <div key={stage} className="flex items-center gap-2 text-[11px] text-slate-600">
                        <span
                          className={cn(
                            'hukuk-step-dot',
                            status === 'tamamlandi' && 'is-done',
                            status === 'aktif' && 'is-active',
                          )}
                          aria-hidden="true"
                        >
                          {status === 'tamamlandi' ? '✓' : status === 'aktif' ? '•' : '○'}
                        </span>
                        <span>{RESEARCH_STAGE_LABEL[stage]}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {error && (
              <div className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="space-y-1">
                  <p>{error.message}</p>
                  {error.code === 'NO_SOURCE_HARD_FAIL' && (
                    <p className="text-xs text-red-600">Kaynak bulunamadığı için hukuki cevap üretilmedi (HTTP 422).</p>
                  )}
                </div>
              </div>
            )}

            {result && (
              <div ref={resultRef} className="hukuk-response-stamp">
                <Card className="hukuk-panel">
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <BrainCircuit className="h-4 w-4 text-blue-600" />
                    AI Yanıt Kartı
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4 text-sm">
                  <section className="space-y-1">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Özet</p>
                    <p className="leading-relaxed text-slate-800">{summaryText || result.answer}</p>
                  </section>

                  <details className="rounded-md border border-slate-200 bg-slate-50 p-3">
                    <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Detay / Gerekce
                    </summary>
                    <div className="mt-3 space-y-2 text-sm text-slate-700">
                      {result.answer_sentences && result.answer_sentences.length > 0 ? (
                        <p className="space-y-0.5 leading-relaxed">
                          {result.answer_sentences.map((sentence) => (
                            <span key={sentence.sentence_id}>
                              <span className={cn(sentence.is_grounded ? 'text-slate-800' : 'italic text-orange-600')}>
                                {sentence.text}
                              </span>
                              {sentence.source_refs.map((ref) => (
                                <button
                                  key={ref}
                                  type="button"
                                  onClick={() => openSourceFromCitation(ref)}                                  
                                  className="ml-1 rounded bg-slate-100 px-1 py-0.5 text-xs text-slate-600 hover:bg-slate-200 hover:text-slate-800"
                                >
                                  <sup>[{ref}]</sup>
                                </button>
                              ))}{' '}
                            </span>
                          ))}
                        </p>
                      ) : (
                        <p className="whitespace-pre-wrap leading-relaxed text-slate-800">{result.answer}</p>
                      )}

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <Badge variant="muted" className={cn('text-xs', tier.color)}>
                          Mod: {tier.label}
                        </Badge>
                        <Badge variant="muted" className="text-xs">
                          {chatModeLabel}
                        </Badge>
                        <Badge variant="muted" className="text-xs">
                          Dogrulama: %{groundingPct}
                        </Badge>
                        {citationStrength && (
                          <Badge variant="muted" className={cn('text-xs', CITATION_STRENGTH_COLOR[citationStrength] ?? '')}>
                            Kaynak gucu: {citationStrength}
                          </Badge>
                        )}
                        {estimatedCost !== undefined && (
                          <Badge variant="muted" className="text-xs">
                            Maliyet: {result.cost_estimate?.cached ? '$0.0000 (cache)' : `~$${estimatedCost.toFixed(4)}`}
                          </Badge>
                        )}
                        {citationDist && (
                          <Badge variant="muted" className="text-xs">
                            Kaynak dağılımı: {citationDist}
                          </Badge>
                        )}
                        {temporalFields.as_of_date && (
                          <Badge variant="muted" className="text-xs">
                            Analiz tarihi: {temporalFields.as_of_date}
                          </Badge>
                        )}
                        {result.confidence_level && (
                          <Badge variant="muted" className="text-xs">
                            Guven: {result.confidence_level}
                          </Badge>
                        )}
                        {result.risk_level && (
                          <Badge variant="muted" className={cn('text-xs', riskBadgeClass)}>
                            {riskLabel}
                          </Badge>
                        )}
                        <Badge variant="muted" className="text-xs">
                          Alan: {legalDomainLabel}
                        </Badge>
                        <Badge variant="muted" className="text-xs">
                          Yargi: {jurisdictionLabel}
                        </Badge>
                        {result.recommendation_type && (
                          <Badge variant="muted" className="text-xs">
                            Tur: {recommendationTypeLabel}
                          </Badge>
                        )}
                        {result.low_confidence && (
                          <Badge variant="muted" className="text-xs text-amber-700">
                            Dusuk guven
                          </Badge>
                        )}
                        {result.review_required && (
                          <Badge variant="muted" className="text-xs text-red-700">
                            Uzman incelemesi gerekli
                          </Badge>
                        )}
                      </div>
                    </div>
                  </details>

                  <section className="hukuk-warning-callout rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                    <p className="text-xs font-semibold uppercase tracking-wide">Riskler / Dikkat</p>
                    <p className="mt-1">
                      {result.legal_disclaimer?.disclaimer_text ||
                        'Nihai hukuki gorus yerine gecmez. Kritik bilgiler resmi kaynaklarla dogrulanmalidir.'}
                    </p>
                    {result.legal_disclaimer_required && (
                      <p className="mt-1 text-[11px] font-medium text-amber-900">
                        Zorunlu Bildirim: Bu sistem kaynaklı araştırma asistanıdır; nihai hukuki sorumluluk kullanıcıdadır.
                      </p>
                    )}
                    {result.human_responsibility_notice && (
                      <p className="mt-1 text-[11px] text-amber-900">{result.human_responsibility_notice}</p>
                    )}
                    {result.review_required && result.review_reason_codes && result.review_reason_codes.length > 0 && (
                      <p className="mt-1 text-[11px] text-amber-900">
                        Review nedeni: {result.review_reason_codes.join(' | ')}
                      </p>
                    )}
                  </section>

                  {(result.warnings?.length ?? 0) > 0 && (
                    <section className="space-y-2 rounded-md border border-amber-100 bg-amber-50/60 p-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">Belirsizlik Beyani</p>
                      <div className="space-y-1">
                        {(result.warnings ?? []).map((item, idx) => (
                          <p key={`warning-${idx}`} className="text-sm text-amber-900">{idx + 1}. {item}</p>
                        ))}
                      </div>
                    </section>
                  )}

                  {result.audit_trail_id && (
                    <section className="rounded-md border border-slate-200 bg-slate-50 p-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">İşlem Kaydi (Audit Trail)</p>
                      <p className="mt-1 text-xs text-slate-700">{result.audit_trail_id}</p>
                    </section>
                  )}

                  {result.ai_identity_notice && (
                    <section className="rounded-md border border-blue-100 bg-blue-50/70 p-3 text-sm text-blue-900">
                      <p className="text-xs font-semibold uppercase tracking-wide">AI Kimlik Bildirimi</p>
                      <p className="mt-1">{result.ai_identity_notice}</p>
                    </section>
                  )}

                  {(result.fact_basis?.length ?? 0) > 0 && (
                    <section className="space-y-2 rounded-md border border-slate-200 bg-white p-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Dayanak Olgular</p>
                      <div className="space-y-1">
                        {(result.fact_basis ?? []).map((item, idx) => (
                          <p key={`fact-basis-${idx}`} className="text-sm text-slate-700">{idx + 1}. {item}</p>
                        ))}
                      </div>
                    </section>
                  )}

                  {result.reasoning_summary && (
                    <section className="space-y-1 rounded-md border border-slate-200 bg-white p-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Yanita Dayanak Aciklamasi</p>
                      <p className="text-sm text-slate-700">{result.reasoning_summary}</p>
                    </section>
                  )}

                  {(result.missing_facts?.length ?? 0) > 0 && (
                    <section className="space-y-2 rounded-md border border-rose-100 bg-rose-50/60 p-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-rose-700">Eksik Olgular</p>
                      <div className="space-y-1">
                        {(result.missing_facts ?? []).map((item, idx) => (
                          <p key={`missing-fact-${idx}`} className="text-sm text-rose-800">{idx + 1}. {item}</p>
                        ))}
                      </div>
                    </section>
                  )}

                  {(result.follow_up_questions?.length ?? 0) > 0 && (
                    <section className="space-y-2 rounded-md border border-violet-100 bg-violet-50/60 p-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-violet-700">Sorulmasi Gereken Sorular</p>
                      <div className="space-y-1">
                        {(result.follow_up_questions ?? []).map((item, idx) => (
                          <p key={`follow-up-q-${idx}`} className="text-sm text-violet-900">{idx + 1}. {item}</p>
                        ))}
                      </div>
                    </section>
                  )}

                  {(result.timeline_events?.length ?? 0) > 0 && (
                    <section className="space-y-2 rounded-md border border-slate-200 bg-slate-50 p-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Zaman Çizelgesi</p>
                      <div className="space-y-1">
                        {(result.timeline_events ?? []).map((item, idx) => (
                          <p key={`timeline-event-${idx}`} className="text-sm text-slate-700">
                            <span className="font-medium">{item.date}</span> - {item.event}
                          </p>
                        ))}
                      </div>
                    </section>
                  )}

                  {(result.deadline_warnings?.length ?? 0) > 0 && (
                    <section className="space-y-2 rounded-md border border-red-200 bg-red-50/70 p-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-red-700">Süre / Deadline Uyarilari</p>
                      <div className="space-y-1">
                        {(result.deadline_warnings ?? []).map((item, idx) => (
                          <p key={`deadline-warning-${idx}`} className="text-sm text-red-800">{idx + 1}. {item}</p>
                        ))}
                      </div>
                    </section>
                  )}

                  {(result.action_plan?.length ?? 0) > 0 && (
                    <section className="space-y-2 rounded-md border border-emerald-100 bg-emerald-50/60 p-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">Adım Adım İşlem Rehberi</p>
                      <div className="space-y-1">
                        {(result.action_plan ?? []).map((item, idx) => (
                          <p key={`action-plan-${idx}`} className="text-sm text-emerald-900">{idx + 1}. {item}</p>
                        ))}
                      </div>
                    </section>
                  )}

                  {(result.institution_guidance?.length ?? 0) > 0 && (
                    <section className="space-y-2 rounded-md border border-cyan-100 bg-cyan-50/60 p-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-cyan-700">Kuruma Gore Yonlendirme</p>
                      <div className="space-y-1">
                        {(result.institution_guidance ?? []).map((item, idx) => (
                          <p key={`institution-guidance-${idx}`} className="text-sm text-cyan-900">{idx + 1}. {item}</p>
                        ))}
                      </div>
                    </section>
                  )}

                  {(result.evidence_requirements?.length ?? 0) > 0 && (
                    <section className="space-y-2 rounded-md border border-amber-100 bg-amber-50/60 p-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">Ispat Ihtiyaci</p>
                      <div className="space-y-1">
                        {(result.evidence_requirements ?? []).map((item, idx) => (
                          <p key={`evidence-requirement-${idx}`} className="text-sm text-amber-900">{idx + 1}. {item}</p>
                        ))}
                      </div>
                    </section>
                  )}

                  {(result.alternative_interpretations?.length ?? 0) > 0 && (
                    <section className="space-y-2 rounded-md border border-indigo-100 bg-indigo-50/60 p-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-indigo-700">Alternatif Hukuki Yorumlar</p>
                      <div className="space-y-1">
                        {(result.alternative_interpretations ?? []).map((item, idx) => (
                          <p key={`alternative-interpretation-${idx}`} className="text-sm text-indigo-900">{idx + 1}. {item}</p>
                        ))}
                      </div>
                    </section>
                  )}

                  {(result.counter_arguments?.length ?? 0) > 0 && (
                    <section className="space-y-2 rounded-md border border-orange-100 bg-orange-50/60 p-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-orange-700">Karşı Taraf Muhtemel Argumanlari</p>
                      <div className="space-y-1">
                        {(result.counter_arguments ?? []).map((item, idx) => (
                          <p key={`counter-argument-${idx}`} className="text-sm text-orange-900">{idx + 1}. {item}</p>
                        ))}
                      </div>
                    </section>
                  )}

                  {result.human_handoff_recommended && (
                    <section className="space-y-2 rounded-md border border-red-200 bg-red-50 p-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-red-700">Uzman Avukata Devretme Önerisi</p>
                      <p className="text-sm text-red-900">
                        Bu konu yuksek risk tasiyor. Mumkun olan en kisa surede insan avukat incelemesi onerilir.
                      </p>
                      {result.human_handoff_reason && (
                        <p className="text-xs text-red-800">Gerekce: {result.human_handoff_reason}</p>
                      )}
                      {result.handoff_summary && (
                        <div className="rounded-md border border-red-100 bg-white p-2 text-xs text-slate-700">
                          <p className="mb-1 font-medium text-slate-800">Devir Özeti</p>
                          <p className="whitespace-pre-wrap">{result.handoff_summary}</p>
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 text-xs"
                          onClick={() => transferMessageToEditor(result.handoff_summary || result.answer)}
                        >
                          Editore Aktar (Devir Paketi)
                        </Button>
                      </div>
                    </section>
                  )}

                  <section className="space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Kaynaklar</p>
                    {(result.sources ?? []).length === 0 && (
                      <span className="text-xs text-slate-500">Bu cevap için kaynak kaydı bulunamadı.</span>
                    )}
                    <div className="space-y-2">
                      {(result.sources ?? []).map((source, index) => (
                        <div key={source.id ?? source.doc_id ?? `source-card-${index + 1}`} className="rounded-md border border-slate-200 bg-white p-2 text-xs text-slate-700">
                          <p className="font-medium text-slate-800">[{index + 1}] {source.title ?? source.citation ?? `Kaynak ${index + 1}`}</p>
                          <p className="mt-1 text-[11px] text-slate-600">{source.citation ?? source.issuing_authority ?? 'Kaynak bilgisi'}</p>
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openSourceFromCitation(index + 1)}
                              className="rounded-md border border-slate-200 px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-100"
                            >
                              Kaynagi Gor
                            </button>
                            {source.citation_date && (
                              <Badge variant="muted" className="text-[11px]">Tarih: {source.citation_date}</Badge>
                            )}
                            {source.source_url && (
                              <a
                                href={source.source_url}
                                target="_blank"
                                rel="noreferrer"
                                className="rounded-md border border-blue-200 px-2 py-1 text-[11px] text-blue-700 hover:bg-blue-50"
                              >
                                Kaynagi Ac
                              </a>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                </CardContent>
                </Card>

                <div className="mt-2 flex flex-col gap-2 pl-1">
                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-600 hover:border-slate-300 hover:text-slate-800"
                      onClick={() => void copyMessageContent('assistant', result.answer)}
                    >
                      <Copy className="mr-1 inline h-3 w-3" />
                      {copyState === 'assistant' ? 'Kopyalandi' : 'Kopyala'}
                    </button>
                    <button
                      type="button"
                      className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-600 hover:border-blue-300 hover:text-blue-700"
                      onClick={() => transferMessageToEditor(result.answer)}
                    >
                      <FileText className="mr-1 inline h-3 w-3" />
                      Editore Aktar
                    </button>
                    <button
                      type="button"
                      className={cn(
                        'rounded-full border px-2.5 py-1 text-[11px] disabled:opacity-60',
                        assistantFeedback === 'like'
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-emerald-300 hover:text-emerald-700',
                      )}
                      disabled={feedbackPending || !lastAssistantMessageId}
                      onClick={() => void submitAssistantFeedback('like')}
                    >
                      <ThumbsUp className="mr-1 inline h-3 w-3" />
                      Begendim
                    </button>
                    <button
                      type="button"
                      className={cn(
                        'rounded-full border px-2.5 py-1 text-[11px] disabled:opacity-60',
                        assistantFeedback === 'dislike'
                          ? 'border-red-300 bg-red-50 text-red-700'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-red-300 hover:text-red-700',
                      )}
                      disabled={feedbackPending || !lastAssistantMessageId}
                      onClick={() => setShowDislikeReasons((value) => !value)}
                    >
                      <ThumbsDown className="mr-1 inline h-3 w-3" />
                      Begenmedim
                    </button>
                    <button
                      type="button"
                      className={cn(
                        'rounded-full border px-2.5 py-1 text-[11px] disabled:opacity-60',
                        showComplaintForm
                          ? 'border-orange-300 bg-orange-50 text-orange-700'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-orange-300 hover:text-orange-700',
                      )}
                      disabled={feedbackPending || !lastAssistantMessageId}
                      onClick={() => setShowComplaintForm((value) => !value)}
                    >
                      Sikayet Et
                    </button>
                  </div>

                  {showDislikeReasons && (
                    <div className="w-fit rounded-xl border border-red-100 bg-red-50/70 p-2">
                      <p className="mb-2 text-[11px] font-medium text-red-700">Neden?</p>
                      <div className="flex flex-wrap gap-1.5">
                        {DISLIKE_REASON_OPTIONS.map((option) => (
                          <button
                            key={option.value}
                            type="button"
                            className={cn(
                              'rounded-full border px-2.5 py-1 text-[11px]',
                              selectedDislikeReason === option.value
                                ? 'border-red-300 bg-red-100 text-red-700'
                                : 'border-red-200 bg-white text-red-600 hover:bg-red-100',
                            )}
                            disabled={feedbackPending || !lastAssistantMessageId}
                            onClick={() => {
                              if (option.value === 'diger') {
                                setSelectedDislikeReason('diger');
                                setShowComplaintForm(true);
                                return;
                              }
                              void submitAssistantFeedback('dislike', option.value);
                            }}
                          >
                            {option.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {showComplaintForm && (
                    <div className="w-full max-w-[520px] rounded-xl border border-orange-100 bg-orange-50/70 p-2">
                      <p className="mb-1 text-[11px] font-medium text-orange-700">Sikayet detayı</p>
                      <textarea
                        rows={3}
                        value={complaintText}
                        onChange={(event) => setComplaintText(event.target.value)}
                        placeholder="Neden şikayet ettiğinizi yazın..."
                        className="w-full resize-y rounded-md border border-orange-200 bg-white px-2 py-1 text-xs text-slate-700 outline-none focus:ring-2 focus:ring-orange-200"
                        disabled={feedbackPending}
                      />
                      <div className="mt-2 flex justify-end">
                        <Button
                          type="button"
                          size="sm"
                          className="h-7 px-2 text-xs"
                          disabled={feedbackPending || !lastAssistantMessageId}
                          onClick={() => void submitComplaint()}
                        >
                          Sikayeti Gönder
                        </Button>
                      </div>
                    </div>
                  )}

                  {feedbackError && <p className="text-[11px] text-red-600">{feedbackError}</p>}
                </div>
              </div>
            )}

            {result && featureFlags.save_targets_v2 && (
              <details className="rounded-lg border border-slate-200 bg-white">
                <summary className="cursor-pointer px-4 py-3 text-xs font-medium text-slate-600">
                  Kaydetme ve is akisina baglama secenekleri
                </summary>
                <Card className="border-0 shadow-none">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">Kaydet ve Is Akisina Bagla</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Input
                      placeholder="Mevcut Case UUID (opsiyonel)"
                      value={saveCaseId}
                      onChange={(e) => setSaveCaseId(e.target.value)}
                      disabled={isSaving}
                      className="text-xs"
                    />
                    <Input
                      placeholder="Yeni Case Basligi (opsiyonel)"
                      value={newCaseTitle}
                      onChange={(e) => setNewCaseTitle(e.target.value)}
                      disabled={isSaving}
                      className="text-xs"
                    />
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isSaving}
                      onClick={() => handleSaveAction(SaveTarget.MY_FILES)}
                    >
                      Dosyalarima Kaydet
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isSaving}
                      onClick={() => handleSaveAction(SaveTarget.EXISTING_CASE)}
                    >
                      Mevcut dosyaya ekle
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isSaving}
                      onClick={() => handleSaveAction(SaveTarget.NEW_CASE)}
                    >
                      Yeni Case Oluştur
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isSaving || !lastSavedOutputId}
                      onClick={() =>
                        handleSaveAction(
                          saveCaseId.trim()
                            ? SaveTarget.EXISTING_CASE
                            : newCaseTitle.trim()
                              ? SaveTarget.NEW_CASE
                              : SaveTarget.MY_FILES,
                          ClientAction.NONE,
                          { asVersion: true },
                        )
                      }
                    >
                      Ayni Metni Gelistir (Yeni Versiyon)
                    </Button>
                    {featureFlags.client_translator_draft && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isSaving}
                        onClick={() =>
                          handleSaveAction(
                            saveCaseId.trim()
                              ? SaveTarget.EXISTING_CASE
                              : newCaseTitle.trim()
                                ? SaveTarget.NEW_CASE
                                : SaveTarget.MY_FILES,
                            ClientAction.TRANSLATE_FOR_CLIENT_DRAFT,
                          )
                        }
                      >
                        Müvekkile Anlat
                      </Button>
                    )}
                  </div>
                  {saveError && <p className="text-xs text-red-600">{saveError}</p>}
                  {saveSuccess && <p className="text-xs text-green-700">{saveSuccess}</p>}
                </CardContent>
                </Card>
              </details>
            )}
              </>
            )}
          </div>
        </section>

        {inspectorOpen && (
          <aside className="fixed inset-0 z-50">
            <button
              type="button"
              aria-label="İnceleme Paneli kapat"
              onClick={() => setInspectorOpen(false)}
              className="absolute inset-0 bg-black/40"
            />
            <div className="hukuk-panel absolute right-0 top-0 h-full w-full max-w-[420px] overflow-y-auto rounded-none border bg-white p-3 shadow-xl">
              <div className="mb-3 grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={inspectorTab === 'sources' ? 'default' : 'outline'}
                  className="text-xs"
                  onClick={() => setInspectorTab('sources')}
                >
                  Kaynaklar
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={inspectorTab === 'documents' ? 'default' : 'outline'}
                  className="text-xs"
                  onClick={() => setInspectorTab('documents')}
                >
                  Belgeler
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={inspectorTab === 'research' ? 'default' : 'outline'}
                  className="text-xs"
                  onClick={() => setInspectorTab('research')}
                >
                  Arastirma
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={inspectorTab === 'settings' ? 'default' : 'outline'}
                  className="text-xs"
                  onClick={() => setInspectorTab('settings')}
                >
                  Ayarlar
                </Button>
              </div>

              {inspectorTab === 'sources' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Kaynak Listesi</p>
                    <Badge variant="muted" className="text-xs">
                      {(result?.sources ?? []).length}
                    </Badge>
                  </div>

                  {(result?.sources ?? []).length === 0 && (
                    <p className="text-xs text-slate-500">Henüz kaynak yok.</p>
                  )}

                  {(result?.sources ?? []).map((src, idx) => (
                    <div
                      id={`source-${idx + 1}`}
                      key={src.id ?? src.doc_id ?? `source-${idx + 1}`}
                      className={cn(
                        'hukuk-source-snap rounded-md border border-slate-200 p-2 text-xs text-slate-700',
                        activeSourceIndex === idx + 1 && splitViewOpen && 'border-blue-300 bg-blue-50/50',
                      )}
                    >
                      <div className="mb-1 flex items-start justify-between gap-2">
                        <p className="font-semibold">[{idx + 1}] {src.title ?? src.citation ?? `Kaynak ${idx + 1}`}</p>
                        <Badge variant="muted" className="text-[11px]">
                          {SOURCE_CLASS_LABEL[src.quality_source_class ?? ''] ?? src.source_type ?? 'Kaynak'}
                        </Badge>
                      </div>
                      <p className="line-clamp-3 text-slate-600">{src.content}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        {typeof src.page_no === 'number' && (
                          <Badge variant="muted" className="text-[11px]">
                            Sayfa {src.page_no}
                          </Badge>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 text-[11px]"
                          onClick={() => {
                            setActiveSourceIndex(idx + 1);
                            setSplitViewOpen(true);
                          }}
                        >
                          Snippeti ac
                        </Button>
                        {src.source_url && (
                          <a
                            href={src.source_url}
                            target="_blank"
                            rel="noreferrer"
                            className="rounded-md border border-slate-200 px-2 py-1 text-[11px] text-blue-700 hover:bg-blue-50"
                          >
                            Kaynagi ac
                          </a>
                        )}
                      </div>
                    </div>
                  ))}

                  <SourceSplitViewer
                    sources={result?.sources ?? []}
                    selectedIndex={activeSourceIndex}
                    isOpen={splitViewOpen}
                    onSelect={(index) => setActiveSourceIndex(index)}
                    onClose={() => setSplitViewOpen(false)}
                  />
                </div>
              )}

              {inspectorTab === 'documents' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Belge Akisi</p>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 text-xs"
                        disabled={isLoading || isUploading}
                        onClick={() => uploadInputRef.current?.click()}
                      >
                        <Upload className="mr-1 h-3.5 w-3.5" /> Belge Yükle
                      </Button>
                      {isUploading && (
                        <Button type="button" size="sm" variant="outline" className="h-8 text-xs" onClick={handleCancelUpload}>
                          Durdur
                        </Button>
                      )}
                    </div>
                  </div>

                  {showUploadProgress && (
                    <div className="rounded-md border border-slate-200 bg-slate-50 p-2">
                      <div className="mb-1 flex items-center justify-between text-[11px] text-slate-600">
                        <span>Durum: {uploadStageLabel}</span>
                        <span>%{uploadProgressPct}</span>
                      </div>
                      <div className="hukuk-progress-scan h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                        <div className="h-full rounded-full bg-blue-500 transition-all" style={{ width: `${uploadProgressPct}%` }} />
                      </div>
                    </div>
                  )}

                  {isUploading && <p className="text-xs text-blue-700">Belge yükleme adımı çalışıyor.</p>}
                  {uploadError && <p className="text-xs text-red-600">{uploadError}</p>}

                  {uploadedDocuments.length === 0 ? (
                    <p className="text-xs text-slate-500">Yuklu belge bulunmuyor.</p>
                  ) : (
                    uploadedDocuments.map((doc) => (
                      <div key={doc.doc_id} className="rounded-md border border-slate-200 p-2 text-xs">
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={doc.selected}
                            onChange={() =>
                              setUploadedDocuments((prev) =>
                                prev.map((item) =>
                                  item.doc_id === doc.doc_id ? { ...item, selected: !item.selected } : item,
                                ),
                              )
                            }
                            className="h-3.5 w-3.5"
                          />
                          <span className="flex-1 truncate text-slate-700">{doc.file_name}</span>
                          <button
                            type="button"
                            onClick={() => setUploadedDocuments((prev) => prev.filter((item) => item.doc_id !== doc.doc_id))}
                            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                            aria-label="Belgeyi kaldir"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        {doc.warnings.length > 0 && <p className="mt-1 text-[11px] text-amber-700">{doc.warnings.join(' | ')}</p>}
                      </div>
                    ))
                  )}
                </div>
              )}

              {inspectorTab === 'research' && (
                <div className="space-y-2 text-xs text-slate-600">
                  <p className="font-semibold uppercase tracking-wide text-slate-500">Arastirma Sekmesi</p>
                  <div className="rounded-md border border-slate-200 p-2">
                    Kapsam: {chatModeLabel} | Mod: {selectedTierMeta.label}
                  </div>
                  <div className="rounded-md border border-slate-200 p-2">Kaynak türü filtresi: Kanun / Ictihat / Belge</div>
                  <div className="rounded-md border border-slate-200 p-2">
                    <p className="mb-2 font-medium text-slate-700">Araştırma adımları</p>
                    <div className="space-y-1">
                      {RESEARCH_STAGE_ORDER.map((stage, index) => {
                        const status =
                          index < activeResearchIndex
                            ? 'Tamamlandi'
                            : index === activeResearchIndex
                              ? 'Aktif'
                              : 'Bekliyor';
                        return (
                          <div key={stage} className="flex items-center justify-between gap-2 rounded border border-slate-100 px-2 py-1">
                            <span>{RESEARCH_STAGE_LABEL[stage]}</span>
                            <span className="text-[11px] text-slate-500">{status}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  <div className="rounded-md border border-amber-200 bg-amber-50 p-2 text-amber-800">
                    Nihai hukuki gorus yerine gecmez. Kritik kararlar oncesi birincil kaynak dogrulamasi yapin.
                  </div>
                </div>
              )}

              {inspectorTab === 'settings' && (
                <div className="space-y-3">
                  <div className="space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Chat Modu</p>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant={chatMode === ChatMode.GENERAL_CHAT ? 'default' : 'outline'}
                        className="h-8 text-xs"
                        onClick={() => setChatMode(ChatMode.GENERAL_CHAT)}
                        disabled={isLoading}
                      >
                        Genel Mod
                      </Button>
                      <Button
                        type="button"
                        variant={chatMode === ChatMode.DOCUMENT_ANALYSIS ? 'default' : 'outline'}
                        className="h-8 text-xs"
                        onClick={() => setChatMode(ChatMode.DOCUMENT_ANALYSIS)}
                        disabled={isLoading}
                      >
                        Belgeli Mod
                      </Button>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-600">Case UUID (opsiyonel)</label>
                    <Input
                      placeholder="Dosya kimliği"
                      value={queryCaseId}
                      onChange={(e) => setQueryCaseId(e.target.value)}
                      disabled={isLoading || isUploading}
                      className="text-xs"
                    />
                  </div>

                  <div className="space-y-2 rounded-md border border-slate-200 bg-slate-50 p-2">
                    <p className="text-xs font-medium text-slate-700">Gizlilik Tercihleri</p>
                    <label className="inline-flex items-center gap-2 text-[11px] text-slate-600">
                      <input
                        type="checkbox"
                        className="h-3.5 w-3.5 rounded border-slate-300"
                        checked={saveHistoryEnabled}
                        onChange={(event) => setSaveHistoryEnabled(event.target.checked)}
                        disabled={isUiBusy}
                      />
                      Sohbet gecmisi kaydedilsin
                    </label>
                    <label className="inline-flex items-center gap-2 text-[11px] text-slate-600">
                      <input
                        type="checkbox"
                        className="h-3.5 w-3.5 rounded border-slate-300"
                        checked={privacyAutoMaskSensitiveData}
                        onChange={(event) => setPrivacyAutoMaskSensitiveData(event.target.checked)}
                        disabled={isUiBusy}
                      />
                      Hassas veriyi otomatik maskele
                    </label>
                    <label className="inline-flex items-center gap-2 text-[11px] text-slate-600">
                      <input
                        type="checkbox"
                        className="h-3.5 w-3.5 rounded border-slate-300"
                        checked={privacyAllowTrainingUse}
                        onChange={(event) => setPrivacyAllowTrainingUse(event.target.checked)}
                        disabled={isUiBusy}
                      />
                      Egitimde kullanima izin ver
                    </label>
                    <label className="inline-flex items-center gap-2 text-[11px] text-slate-600">
                      <input
                        type="checkbox"
                        className="h-3.5 w-3.5 rounded border-slate-300"
                        checked={privacyAllowExternalTransfer}
                        onChange={(event) => setPrivacyAllowExternalTransfer(event.target.checked)}
                        disabled={isUiBusy}
                      />
                      Dis sistem aktarimina izin ver
                    </label>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowDateFields((value) => !value)}
                    className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-700"
                  >
                    <CalendarDays className="h-3.5 w-3.5" />
                    Lehe Kanun / Zaman Alanlari
                    {showDateFields ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                  </button>

                  {showDateFields && (
                    <div className="grid gap-2">
                      <Input type="date" value={asOfDate} onChange={(e) => setAsOfDate(e.target.value)} className="text-xs" />
                      <Input type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} className="text-xs" />
                      <Input type="date" value={decisionDate} onChange={(e) => setDecisionDate(e.target.value)} className="text-xs" />
                    </div>
                  )}

                  <div className="rounded-md border border-slate-200 bg-slate-50 p-2 text-[11px] text-slate-600">
                    Koyu tema notu: Uzun hukuki metinlerde parlaklik/kontrast yorgunluk yaratirsa açık temada okumayi tercih edin.
                  </div>
                </div>
              )}
            </div>
          </aside>
        )}
      </div>

      <form onSubmit={handleSubmit} className="hukuk-panel sticky bottom-0 z-20 rounded-[28px] border bg-white/95 p-3 backdrop-blur">
        <div className="space-y-2">
          <div className="relative">
            <textarea
              ref={composerTextareaRef}
              placeholder="Sorunuzu yazın"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              rows={3}
              className="hukuk-composer-textarea w-full resize-none rounded-[22px] border-0 bg-transparent px-3 py-2 pr-10 text-sm leading-relaxed placeholder:text-slate-400 focus:outline-none focus:ring-0 disabled:opacity-60"
              disabled={isUiBusy}
            />
            {isComposerScrollable && (
              <div className="absolute bottom-2 right-2 flex flex-col gap-1">
                <button
                  type="button"
                  onClick={() => scrollComposerContent('up')}
                  className="rounded border border-slate-200 bg-white p-1 text-slate-500 hover:text-slate-700"
                  aria-label="Yukari kaydir"
                >
                  <ChevronUp className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollComposerContent('down')}
                  className="rounded border border-slate-200 bg-white p-1 text-slate-500 hover:text-slate-700"
                  aria-label="Asagi kaydir"
                >
                  <ChevronDown className="h-3 w-3" />
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-2 text-[11px] text-slate-600">
                <input
                  type="checkbox"
                  className="h-3.5 w-3.5 rounded border-slate-300"
                  checked={legalDisclaimerAccepted}
                  onChange={(event) => setLegalDisclaimerAccepted(event.target.checked)}
                  disabled={isUiBusy}
                />
                Nihai hukuki sorumluluk insandadir
              </label>
              <label className="inline-flex items-center gap-1 text-[11px] text-slate-600">
                <input
                  type="checkbox"
                  className="h-3.5 w-3.5 rounded border-slate-300"
                  checked={saveHistoryEnabled}
                  onChange={(event) => setSaveHistoryEnabled(event.target.checked)}
                  disabled={isUiBusy}
                />
                Sohbet kaydedilsin
              </label>
              <label className="inline-flex items-center gap-1 text-[11px] text-slate-600">
                <input
                  type="checkbox"
                  className="h-3.5 w-3.5 rounded border-slate-300"
                  checked={privacyAutoMaskSensitiveData}
                  onChange={(event) => setPrivacyAutoMaskSensitiveData(event.target.checked)}
                  disabled={isUiBusy}
                />
                Hassas veriyi maskele
              </label>
              <label className="inline-flex items-center gap-1 text-[11px] text-slate-600">
                <input
                  type="checkbox"
                  className="h-3.5 w-3.5 rounded border-slate-300"
                  checked={privacyAllowTrainingUse}
                  onChange={(event) => setPrivacyAllowTrainingUse(event.target.checked)}
                  disabled={isUiBusy}
                />
                Egitimde kullanima izin ver
              </label>
              <label className="inline-flex items-center gap-1 text-[11px] text-slate-600">
                <input
                  type="checkbox"
                  className="h-3.5 w-3.5 rounded border-slate-300"
                  checked={privacyAllowExternalTransfer}
                  onChange={(event) => setPrivacyAllowExternalTransfer(event.target.checked)}
                  disabled={isUiBusy}
                />
                Dis sisteme aktarima izin ver
              </label>
              <select
                value={jurisdiction}
                onChange={(event) => setJurisdiction(event.target.value as JurisdictionCode)}
                className="h-8 rounded-md border border-slate-200 bg-white px-2 text-[11px] text-slate-700"
                disabled={isUiBusy}
              >
                {JURISDICTION_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
              <select
                value={legalDomain}
                onChange={(event) => setLegalDomain(event.target.value as LegalDomainCode)}
                className="h-8 rounded-md border border-slate-200 bg-white px-2 text-[11px] text-slate-700"
                disabled={isUiBusy}
              >
                {LEGAL_DOMAIN_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
              <select
                value={userProfileMode}
                onChange={(event) => setUserProfileMode(event.target.value as UserProfileMode)}
                className="h-8 rounded-md border border-slate-200 bg-white px-2 text-[11px] text-slate-700"
                disabled={isUiBusy}
              >
                {USER_PROFILE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
              <select
                value={responseLanguage}
                onChange={(event) => setResponseLanguage(event.target.value as ResponseLanguage)}
                className="h-8 rounded-md border border-slate-200 bg-white px-2 text-[11px] text-slate-700"
                disabled={isUiBusy}
              >
                {RESPONSE_LANGUAGE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="hukuk-plain-action h-8 px-2 text-xs"
                onClick={() => {
                  openInspector('documents');
                  uploadInputRef.current?.click();
                }}
                disabled={isUiBusy || isUploading}
              >
                + Belge
              </Button>
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="mode-select" className="text-xs text-slate-500">
                Mod
              </label>
              <select
                id="mode-select"
                value={effectiveSelectedTier}
                onChange={(event) => setSelectedTier(event.target.value as AiTier)}
                disabled={isUiBusy}
                className="hukuk-mode-select h-8 rounded-md px-2 text-xs"
              >
                {TIER_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <Button
                type="submit"
                disabled={isUiBusy || !query.trim()}
                className={cn(
                  'h-10 w-10 rounded-2xl bg-gradient-to-br from-slate-900 via-slate-800 to-slate-700 p-0 text-white shadow-[0_12px_28px_-16px_rgba(15,23,42,0.95)] transition-all hover:-translate-y-0.5 hover:from-slate-800 hover:to-blue-700 hover:shadow-[0_20px_34px_-18px_rgba(29,78,216,0.55)]',
                  sendButtonAnimation > 0 && 'is-strike',
                )}
                aria-label="Mesajı gönder"
                title="Gönder"
              >
                {isLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Gavel
                    key={`send-icon-fallback-${sendButtonAnimation}`}
                    className={cn('h-5 w-5', sendButtonAnimation > 0 && 'hukuk-send-animation')}
                  />
                )}
              </Button>              
            </div>
          </div>

        </div>
      </form>
    </div>
  );
}
