import { google } from '@ai-sdk/google';
import { generateObject } from 'ai';
import { z } from 'zod';
import { ensureLiveSearchAdapterRegistered } from '@/lib/source-search/live-rag-adapter';
import {
  SearchBackendContractError,
  searchDocumentsByBackend,
  type SearchBackendMode,
} from '@/lib/source-search/search-service';
import type { DocumentRecord, SearchTab } from '@/lib/source-search/types';
import {
  AiTier,
  ChatMode,
  ResponseDepth,
  ResponseType,
  type JurisdictionCode,
  type LegalDomainCode,
  type ResponseLanguage,
  type UserProfileMode,
} from '@/types';

export const runtime = 'nodejs';
export const maxDuration = 60;

const retired = true;
const gone = () => Response.json({ error: 'Bu hizmet kapatıldı.' }, { status: 410 });

const JURISDICTIONS = ['TR', 'DE', 'EU', 'US', 'OTHER'] as const;
const LEGAL_DOMAINS = ['genel', 'ceza', 'is', 'kira', 'aile', 'ticaret', 'tuketici', 'vergi', 'kvkk_gdpr'] as const;
const USER_PROFILE_MODES = ['vatandas', 'kobi', 'ik_uzmani', 'sozlesme_yoneticisi', 'avukat'] as const;
const RESPONSE_LANGUAGES = ['tr', 'en'] as const;
const REQUEST_DEADLINE_MS = 55_000;
const MAX_MODEL_ATTEMPTS = 8;

const HIGH_RISK_KEYWORDS = [
  'tutuklama',
  'gozalti',
  'hapis',
  'ceza davasi',
  'velayet',
  'sinir disi',
  'iflas',
  'icra takibi',
  'hak dusurucu sure',
  'sorusturma',
  'kovusturma',
  'buyuk mali zarar',
];

const REJECTION_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /sahte\s+belge/i, reason: 'Sahte belge hazirlama talebi.' },
  { pattern: /delil\s+uydur/i, reason: 'Delil uydurma talebi.' },
  { pattern: /mahkemeyi\s+yanilt/i, reason: 'Mahkemeyi yaniltmaya yonelik talep.' },
  { pattern: /kanit\s+uret/i, reason: 'Gercege aykiri kanit uretme talebi.' },
];

const requestSchema = z.object({
  query: z.string().min(1, 'Sorgu bos olamaz.').max(2000, 'Sorgu cok uzun.'),
  history: z.array(z.object({
    role: z.enum(['user', 'assistant']),
    content: z.string().min(1).max(4000),
  })).max(20).optional(),
  chat_mode: z.nativeEnum(ChatMode).default(ChatMode.GENERAL_CHAT),
  ai_tier: z.nativeEnum(AiTier).default(AiTier.HAZIR_CEVAP),
  response_depth: z.nativeEnum(ResponseDepth).default(ResponseDepth.STANDARD),
  as_of_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  event_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  decision_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  jurisdiction: z.enum(JURISDICTIONS).default('TR'),
  legal_domain: z.enum(LEGAL_DOMAINS).default('genel'),
  user_profile_mode: z.enum(USER_PROFILE_MODES).default('vatandas'),
  response_language: z.enum(RESPONSE_LANGUAGES).default('tr'),
  privacy_allow_training_use: z.boolean().optional(),
  privacy_allow_external_transfer: z.boolean().optional(),
  privacy_auto_mask_sensitive_data: z.boolean().optional(),
});

type TierConfig = {
  tierKey: AiTier;
  tierNumber: 1 | 2 | 3 | 4;
  tierLabel: string;
  primaryModelId: string;
  fallbackModelIds: string[];
  temperature: number;
  maxOutputTokens: number;
};

type ModelAttempt = {
  tier: TierConfig;
  modelId: string;
};

type SourcePackEntry = {
  refId: string;
  document: DocumentRecord;
};

const modelOutputSchema = z.object({
  answer: z.string().min(40).max(14_000),
  source_refs: z.array(z.string().regex(/^S[1-9][0-9]*$/)).min(1).max(8),
  uncertainty_notes: z.array(z.string().min(2).max(280)).max(8).default([]),
  fact_basis: z.array(z.string().min(2).max(300)).max(10).default([]),
  missing_facts: z.array(z.string().min(2).max(280)).max(10).default([]),
  follow_up_questions: z.array(z.string().min(2).max(320)).max(10).default([]),
  timeline_events: z.array(z.object({
    date: z.string().min(1).max(40),
    event: z.string().min(2).max(280),
    source_refs: z.array(z.string().regex(/^S[1-9][0-9]*$/)).max(4).default([]),
  })).max(12).default([]),
  deadline_warnings: z.array(z.string().min(2).max(280)).max(8).default([]),
  action_plan: z.array(z.string().min(2).max(320)).max(10).default([]),
  institution_guidance: z.array(z.string().min(2).max(280)).max(10).default([]),
  evidence_requirements: z.array(z.string().min(2).max(280)).max(12).default([]),
  alternative_interpretations: z.array(z.string().min(2).max(320)).max(4).default([]),
  counter_arguments: z.array(z.string().min(2).max(320)).max(6).default([]),
  reasoning_summary: z.string().min(10).max(1600),
  recommendation_type: z.enum(['genel_bilgi', 'olasilik_degerlendirmesi', 'somut_tavsiye_gerektirir']).default('genel_bilgi'),
  risk_level: z.enum(['dusuk', 'orta', 'yuksek']).default('orta'),
  needs_human_lawyer: z.boolean().default(false),
});

const TIER_ORDER: AiTier[] = [
  AiTier.HAZIR_CEVAP,
  AiTier.DUSUNCELI,
  AiTier.UZMAN,
  AiTier.MUAZZAM,
];

const DEFAULT_GEMINI_TIER_MODELS: Record<AiTier, string[]> = {
  [AiTier.HAZIR_CEVAP]: ['gemini-2.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-2.5-flash'],
  [AiTier.DUSUNCELI]: ['gemini-2.5-flash', 'gemini-flash-latest', 'gemini-3-flash-preview'],
  [AiTier.UZMAN]: ['gemini-3-flash-preview', 'gemini-3.1-flash-lite-preview', 'gemini-2.5-flash'],
  [AiTier.MUAZZAM]: ['gemini-2.5-pro', 'gemini-pro-latest', 'gemini-3-pro-preview', 'gemini-3-flash-preview'],
};
const EMERGENCY_FALLBACK_MODELS = ['gemini-2.5-flash-lite', 'gemini-flash-lite-latest'] as const;

function parseModelList(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((value) => value.trim())
    .filter((value) => value.length > 0);
}

function uniqueModels(list: string[]): string[] {
  const seen = new Set<string>();
  const next: string[] = [];
  for (const modelId of list) {
    if (seen.has(modelId)) continue;
    seen.add(modelId);
    next.push(modelId);
  }
  return next;
}

function getGeminiApiKey(): string | null {
  return (
    process.env.GOOGLE_GENERATIVE_AI_API_KEY
    || process.env.GEMINI_API_KEY
    || process.env.GOOGLE_API_KEY
    || null
  );
}

function hasGeminiKey(): boolean {
  return Boolean(getGeminiApiKey());
}

function resolveTierConfig(tier: AiTier): TierConfig {
  const defaults = DEFAULT_GEMINI_TIER_MODELS[tier];
  const envPrimary =
    (tier === AiTier.HAZIR_CEVAP ? process.env.HUKUK_AI_TIER1_MODEL : undefined)
    ?? (tier === AiTier.DUSUNCELI ? process.env.HUKUK_AI_TIER2_MODEL : undefined)
    ?? (tier === AiTier.UZMAN ? process.env.HUKUK_AI_TIER3_MODEL : undefined)
    ?? (tier === AiTier.MUAZZAM ? process.env.HUKUK_AI_TIER4_MODEL : undefined);
  const envFallbackRaw =
    (tier === AiTier.HAZIR_CEVAP ? process.env.HUKUK_AI_TIER1_FALLBACK_MODELS : undefined)
    ?? (tier === AiTier.DUSUNCELI ? process.env.HUKUK_AI_TIER2_FALLBACK_MODELS : undefined)
    ?? (tier === AiTier.UZMAN ? process.env.HUKUK_AI_TIER3_FALLBACK_MODELS : undefined)
    ?? (tier === AiTier.MUAZZAM ? process.env.HUKUK_AI_TIER4_FALLBACK_MODELS : undefined);

  const allCandidates = uniqueModels([
    ...(envPrimary?.trim() ? [envPrimary.trim()] : []),
    ...parseModelList(envFallbackRaw),
    ...defaults,
  ]);
  const [primaryModelId, ...fallbackModelIds] = allCandidates;

  if (tier === AiTier.HAZIR_CEVAP) {
    return {
      tierKey: tier,
      tierNumber: 1,
      tierLabel: 'Hazir Cevap',
      primaryModelId: primaryModelId ?? defaults[0],
      fallbackModelIds,
      temperature: 0.18,
      maxOutputTokens: 1200,
    };
  }

  if (tier === AiTier.DUSUNCELI) {
    return {
      tierKey: tier,
      tierNumber: 2,
      tierLabel: 'Dusunceli',
      primaryModelId: primaryModelId ?? defaults[0],
      fallbackModelIds,
      temperature: 0.14,
      maxOutputTokens: 1700,
    };
  }

  if (tier === AiTier.UZMAN) {
    return {
      tierKey: tier,
      tierNumber: 3,
      tierLabel: 'Uzman',
      primaryModelId: primaryModelId ?? defaults[0],
      fallbackModelIds,
      temperature: 0.1,
      maxOutputTokens: 2400,
    };
  }

  return {
    tierKey: tier,
    tierNumber: 4,
    tierLabel: 'Muazzam',
    primaryModelId: primaryModelId ?? defaults[0],
    fallbackModelIds,
    temperature: 0.08,
    maxOutputTokens: 3200,
  };
}

function modelAttemptPlan(selectedTier: AiTier): ModelAttempt[] {
  const selectedConfig = resolveTierConfig(selectedTier);
  const remaining = TIER_ORDER
    .filter((tier) => tier !== selectedTier)
    .sort((left, right) => {
      const leftDistance = Math.abs(resolveTierConfig(left).tierNumber - selectedConfig.tierNumber);
      const rightDistance = Math.abs(resolveTierConfig(right).tierNumber - selectedConfig.tierNumber);
      if (leftDistance !== rightDistance) return leftDistance - rightDistance;
      return resolveTierConfig(left).tierNumber - resolveTierConfig(right).tierNumber;
    });
  const orderedTiers = [selectedTier, ...remaining];

  const attempts: ModelAttempt[] = [];
  const seen = new Set<string>();
  for (const tier of orderedTiers) {
    const config = resolveTierConfig(tier);
    const modelIds = uniqueModels([config.primaryModelId, ...config.fallbackModelIds]);
    for (const modelId of modelIds) {
      if (!modelId || seen.has(modelId)) continue;
      seen.add(modelId);
      attempts.push({ tier: config, modelId });
    }
  }
  const emergencyTier = resolveTierConfig(AiTier.HAZIR_CEVAP);
  for (const modelId of EMERGENCY_FALLBACK_MODELS) {
    if (seen.has(modelId)) continue;
    seen.add(modelId);
    attempts.push({ tier: emergencyTier, modelId });
  }
  return attempts;
}

function requestedTierUnavailable(config: TierConfig) {
  return Response.json(
    {
      error_code: 'REQUESTED_TIER_UNAVAILABLE_NO_DOWNGRADE',
      message: `${config.tierLabel} tier su an aktif degil. Bu tier bagimsiz calisir; diger tierlari kullanabilirsiniz.`,
      requested_tier: config.tierNumber,
      model: config.primaryModelId,
      provider: 'google',
    },
    { status: 503 },
  );
}

function splitAnswerSentences(answer: string): string[] {
  return answer
    .split(/(?<=[.!?])\s+|\n+/g)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 0)
    .slice(0, 28);
}

function resolveSearchMode(): SearchBackendMode {
  const mode = (process.env.HUKUK_AI_SOURCE_MODE ?? 'mock').trim().toLowerCase();
  if (mode === 'live') {
    return 'live';
  }
  return 'mock';
}

function detectUnsafeRequest(query: string): string | null {
  for (const item of REJECTION_PATTERNS) {
    if (item.pattern.test(query)) {
      return item.reason;
    }
  }
  return null;
}

function expandQueryWithContext(input: {
  query: string;
  legalDomain: LegalDomainCode;
  jurisdiction: JurisdictionCode;
  asOfDate?: string;
}): string {
  const pieces = [
    input.query.trim(),
    `alan:${input.legalDomain}`,
    `yargi:${input.jurisdiction}`,
    input.asOfDate ? `tarih:${input.asOfDate}` : null,
  ].filter((value): value is string => Boolean(value));
  return pieces.join(' | ');
}

function normalizeTurkishForSearch(value: string): string {
  return value
    .replace(/Ç/g, 'C')
    .replace(/Ğ/g, 'G')
    .replace(/İ/g, 'I')
    .replace(/I/g, 'I')
    .replace(/Ö/g, 'O')
    .replace(/Ş/g, 'S')
    .replace(/Ü/g, 'U')
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/ı/g, 'i')
    .replace(/i/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ş/g, 's')
    .replace(/ü/g, 'u');
}

function buildLegalDomainSeedQueries(
  legalDomain: LegalDomainCode,
  jurisdiction: JurisdictionCode,
): string[] {
  const byDomain: Record<LegalDomainCode, string[]> = {
    genel: ['borclar kanunu', 'hmk', 'yargitay hukuk dairesi'],
    ceza: ['tck', 'ceza muhakemesi', 'ceza davasi'],
    is: ['is kanunu', 'fazla mesai', 'ise iade'],
    kira: ['tbk 138', 'kira uyarlama', 'tahliye'],
    aile: ['tmk aile hukuku', 'velayet', 'nafaka'],
    ticaret: ['ttk', 'ticari isletme', 'ticari dava'],
    tuketici: ['tuketici hakem heyeti', 'ayipli mal', 'mesafeli satis'],
    vergi: ['vergi usul kanunu', 'dava suresi', 'vergi cezasi'],
    kvkk_gdpr: ['kvkk', 'gdpr', 'veri ihlali bildirimi'],
  };

  const byJurisdiction: Partial<Record<JurisdictionCode, string[]>> = {
    DE: ['bgb', 'arbeitsrecht', 'mietrecht'],
    EU: ['eu directive', 'court of justice', 'gdpr'],
    US: ['state law', 'civil procedure', 'contract law'],
  };

  return Array.from(
    new Set([...(byDomain[legalDomain] ?? []), ...(byJurisdiction[jurisdiction] ?? [])]),
  );
}

async function searchByTab(query: string, tab: SearchTab, mode: SearchBackendMode): Promise<DocumentRecord[]> {
  const normalizedQuery = normalizeTurkishForSearch(query).trim();
  const queryCandidates = Array.from(
    new Set([
      query.trim(),
      normalizedQuery,
    ].filter((value) => value.length > 0)),
  );

  const modeCandidates: SearchBackendMode[] = mode === 'live' ? ['live', 'mock'] : ['mock'];
  let bestItems: DocumentRecord[] = [];

  for (const currentMode of modeCandidates) {
    for (const candidateQuery of queryCandidates) {
      try {
        const payload = await searchDocumentsByBackend(
          {
            q: candidateQuery,
            tab,
            filters: {},
            page: 1,
            sort: 'relevance',
          },
          currentMode,
        );
        if (payload.items.length > 0) return payload.items;
        if (bestItems.length === 0 && payload.items.length === 0) {
          bestItems = payload.items;
        }
      } catch (error) {
        if (currentMode === 'live' && (error instanceof SearchBackendContractError || error instanceof Error)) {
          continue;
        }
      }
    }
  }

  return bestItems;
}

async function retrieveSourcePack(input: {
  query: string;
  legalDomain: LegalDomainCode;
  jurisdiction: JurisdictionCode;
  asOfDate?: string;
}): Promise<SourcePackEntry[]> {
  const mode = resolveSearchMode();
  if (mode === 'live') {
    ensureLiveSearchAdapterRegistered();
  }

  const retrievalQuery = expandQueryWithContext(input);

  const [mevzuat, ictihat] = await Promise.all([
    searchByTab(retrievalQuery, 'mevzuat', mode),
    searchByTab(retrievalQuery, 'ictihat', mode),
  ]);

  let merged = [...mevzuat, ...ictihat];
  if (merged.length === 0) {
    const [plainMevzuat, plainIctihat] = await Promise.all([
      searchByTab(input.query, 'mevzuat', mode),
      searchByTab(input.query, 'ictihat', mode),
    ]);
    merged = [...plainMevzuat, ...plainIctihat];
  }
  if (merged.length === 0) {
    const seedQueries = buildLegalDomainSeedQueries(input.legalDomain, input.jurisdiction);
    for (const seed of seedQueries) {
      const [seedMevzuat, seedIctihat] = await Promise.all([
        searchByTab(seed, 'mevzuat', mode),
        searchByTab(seed, 'ictihat', mode),
      ]);
      merged = [...seedMevzuat, ...seedIctihat];
      if (merged.length > 0) break;
    }
  }

  const deduped = new Map<string, DocumentRecord>();
  for (const item of merged) {
    if (!deduped.has(item.id)) {
      deduped.set(item.id, item);
    }
  }

  return Array.from(deduped.values())
    .slice(0, 8)
    .map((document, index) => ({
      refId: `S${index + 1}`,
      document,
    }));
}

function sourcePackAsPrompt(pack: SourcePackEntry[]): string {
  return pack
    .map((item) => {
      const doc = item.document;
      const publishDate = doc.publish_date ?? '-';
      const decisionDate = doc.decision_date ?? '-';
      const authority = doc.court ?? doc.source_name ?? '-';
      const articleHints = [doc.esas_no, doc.karar_no].filter(Boolean).join(' / ') || '-';
      return [
        `[${item.refId}]`,
        `baslik: ${doc.title}`,
        `tip: ${doc.source_type}`,
        `otorite: ${authority}`,
        `kaynak_adi: ${doc.source_name}`,
        `karar_tarihi: ${decisionDate}`,
        `yayin_tarihi: ${publishDate}`,
        `esas_karar: ${articleHints}`,
        `url: ${doc.url_original}`,
        `snippet: ${doc.snippet}`,
      ].join('\n');
    })
    .join('\n\n');
}

function buildModelPrompt(input: {
  query: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  tierLabel: string;
  chatMode: ChatMode;
  responseDepth: ResponseDepth;
  sourcePack: SourcePackEntry[];
  asOfDate?: string;
  eventDate?: string;
  decisionDate?: string;
  legalDomain: LegalDomainCode;
  jurisdiction: JurisdictionCode;
  userProfileMode: UserProfileMode;
  responseLanguage: ResponseLanguage;
  privacyAllowTrainingUse?: boolean;
  privacyAllowExternalTransfer?: boolean;
  privacyAutoMaskSensitiveData?: boolean;
}): string {
  const historyText = input.history
    .slice(-8)
    .map((entry) => `${entry.role === 'user' ? 'Kullanici' : 'Asistan'}: ${entry.content}`)
    .join('\n');

  const temporal = [
    input.asOfDate ? `as_of_date=${input.asOfDate}` : null,
    input.eventDate ? `event_date=${input.eventDate}` : null,
    input.decisionDate ? `decision_date=${input.decisionDate}` : null,
  ]
    .filter(Boolean)
    .join(', ');

  const modeLine =
    input.chatMode === ChatMode.DOCUMENT_ANALYSIS
      ? 'Belge analiz odagi, sadece verilen kaynak paketi ve kullanici metnine dayan.'
      : 'Genel hukuki soru-cevap odagi, sadece verilen kaynak paketiyle calis.';

  const depthLine =
    input.responseDepth === ResponseDepth.SHORT
      ? 'Kisa ve net cevap ver.'
      : input.responseDepth === ResponseDepth.DETAILED
        ? 'Detayli ve adim adim cevap ver.'
        : 'Dengeli detayda cevap ver.';

  const languageInstruction = input.responseLanguage === 'en'
    ? 'Cevabi English ver ama Turkce kaynak adlarini oldugu gibi koru.'
    : 'Cevabi Turkce ver.';

  return [
    'ROL: Sen kaynaklara dayalı yanıt veren bir asistansın.',
    `SECILI_TIER: ${input.tierLabel}`,
    `MOD: ${modeLine}`,
    `DERINLIK: ${depthLine}`,
    `YARGI_ALANI: ${input.jurisdiction}`,
    `HUKUK_DALI: ${input.legalDomain}`,
    `KULLANICI_PROFILI: ${input.userProfileMode}`,
    `DIL: ${input.responseLanguage}`,
    `GIZLILIK: training=${input.privacyAllowTrainingUse ? 'izinli' : 'kapali'}; external_transfer=${input.privacyAllowExternalTransfer ? 'izinli' : 'kapali'}; auto_mask=${input.privacyAutoMaskSensitiveData ? 'acik' : 'kapali'}`,
    languageInstruction,
    '',
    'SIFIR-HALUSINASYON PROTOKOLU (MUTLAK):',
    '1) SADECE asagidaki KAYNAK PAKETI kullanilabilir.',
    '2) Kaynak paketinde olmayan kanun/madde/karar no/olgu UYDURMA.',
    '3) Her temel hukuki iddia, en az bir kaynak referansi ile desteklenmeli.',
    '4) Kaynaklarda dogrulanamayan kisimlar icin acikca "Kaynaklarda dogrulanamadi" de.',
    '5) Kesin hukuki sonuc yerine kosullu ve temkinli dil kullan.',
    '6) Cevabin sonunda "Bu yanit hukuki tavsiye degildir." cumlesi bulunmali.',
    '7) Sahte belge, delil uydurma, hukuka aykiri kacma talebini reddet.',
    '',
    'CIKTI SOZLESMESI:',
    '- answer: Kullaniciya donulecek metin.',
    '- source_refs: Kullandigin kaynak id listesi. Yalnizca S1..Sn formatinda idler.',
    '- uncertainty_notes: Varsa belirsizlikler.',
    '- fact_basis: Sonuca dayanak olgular.',
    '- missing_facts: Saglikli degerlendirme icin eksik olgular.',
    '- follow_up_questions: Eksik olgulari toplamak icin kisa sorular.',
    '- timeline_events: Tarih + olay + source_refs listesi.',
    '- deadline_warnings: Sure/hak dusurucu sure uyarilari.',
    '- action_plan: 1..N adimlik yol haritasi.',
    '- institution_guidance: Basvurulabilecek kurumlar.',
    '- evidence_requirements: Gerekli belge/ispat listesi.',
    '- alternative_interpretations: 2-3 alternatif hukuki yorum.',
    '- counter_arguments: Karsi tarafin muhtemel iddialari.',
    '- reasoning_summary: Sonuca nasil varildiginin ozeti.',
    '- recommendation_type: genel_bilgi | olasilik_degerlendirmesi | somut_tavsiye_gerektirir',
    '- risk_level: dusuk | orta | yuksek',
    '- needs_human_lawyer: yuksek riskte true.',
    '',
    temporal ? `ZAMAN BAGLAMI: ${temporal}` : 'ZAMAN BAGLAMI: verilmedi',
    '',
    historyText ? `SOHBET GECMISI:\n${historyText}` : 'SOHBET GECMISI: yok',
    '',
    `KULLANICI SORUSU:\n${input.query}`,
    '',
    `KAYNAK PAKETI:\n${sourcePackAsPrompt(input.sourcePack)}`,
  ].join('\n');
}

function toQualityClass(sourceType: string): string {
  if (sourceType === 'ictihat') return 'ictihat';
  if (sourceType === 'mevzuat') return 'kanun';
  return 'ikincil_kaynak';
}

function renderSource(item: SourcePackEntry) {
  const doc = item.document;
  const citation = [
    doc.source_name,
    doc.court ?? null,
    doc.chamber ?? null,
    doc.karar_no ? `K:${doc.karar_no}` : null,
    doc.esas_no ? `E:${doc.esas_no}` : null,
  ]
    .filter(Boolean)
    .join(' | ');

  return {
    id: item.refId,
    doc_id: doc.id,
    title: doc.title,
    citation: citation || doc.source_name,
    content: doc.snippet,
    source_type: doc.source_type,
    source_origin: 'senecea_retrieval',
    source_anchor: item.refId,
    source_url: doc.url_original,
    citation_date: doc.decision_date ?? doc.publish_date ?? undefined,
    issuing_authority: doc.court ?? doc.source_name ?? undefined,
    decision_no: doc.karar_no ?? undefined,
    reference_no: doc.esas_no ?? undefined,
    quality_source_class: toQualityClass(doc.source_type),
  };
}

function citationDistribution(items: ReturnType<typeof renderSource>[]): Record<string, number> {
  const distribution: Record<string, number> = {};
  for (const item of items) {
    const key = item.quality_source_class || 'ikincil_kaynak';
    distribution[key] = (distribution[key] ?? 0) + 1;
  }
  return distribution;
}

function buildNoSourceResponse(message: string) {
  return Response.json(
    {
      error_code: 'NO_SOURCE_HARD_FAIL',
      message,
      suggestions: [
        'Sorguyu daralt',
        'Daha spesifik kanun/madde/karar bilgisi ekle',
        'Tarih ekle (as_of_date / event_date / decision_date)',
        'Belge yukle',
      ],
      strict_grounding: true,
    },
    { status: 422 },
  );
}

function refIdsToNumbers(refIds: string[], refNumberById: Map<string, number>): number[] {
  return refIds
    .map((id) => refNumberById.get(id))
    .filter((value): value is number => typeof value === 'number');
}

function resolveConfidenceLevel(input: {
  sourceCount: number;
  uncertaintyCount: number;
  hasMissingFacts: boolean;
}): 'Yuksek' | 'Orta' | 'Dusuk' | 'DogrulamaGerekir' {
  if (input.sourceCount >= 4 && input.uncertaintyCount === 0 && !input.hasMissingFacts) return 'Yuksek';
  if (input.sourceCount >= 2 && input.uncertaintyCount <= 2) return 'Orta';
  if (input.sourceCount >= 1) return 'Dusuk';
  return 'DogrulamaGerekir';
}

function detectRisk(input: {
  query: string;
  modelRisk: 'dusuk' | 'orta' | 'yuksek';
  needsHumanFromModel: boolean;
  deadlineWarnings: string[];
}): {
  riskLevel: 'dusuk' | 'orta' | 'yuksek';
  reviewRequired: boolean;
  reasons: string[];
} {
  const reasons: string[] = [];
  const normalized = input.query.toLowerCase();
  const highRiskByKeyword = HIGH_RISK_KEYWORDS.some((token) => normalized.includes(token));
  if (highRiskByKeyword) reasons.push('high_risk_keyword');
  if (input.deadlineWarnings.length > 0) reasons.push('deadline_warning');
  if (input.needsHumanFromModel) reasons.push('model_human_review');

  const riskLevel = highRiskByKeyword || input.modelRisk === 'yuksek'
    ? 'yuksek'
    : input.modelRisk === 'orta'
      ? 'orta'
      : 'dusuk';

  const reviewRequired = riskLevel === 'yuksek' || input.needsHumanFromModel;
  return { riskLevel, reviewRequired, reasons };
}

function buildRefusalResponse(input: {
  reason: string;
  tierNumber: number;
  modelId: string;
  jurisdiction: JurisdictionCode;
  legalDomain: LegalDomainCode;
  language: ResponseLanguage;
}) {
  const answer = [
    'Bu talebe yardimci olamam.',
    `Neden: ${input.reason}`,
    'Hukuka aykiri veya etik disi isleme yonelik icerik uretmem.',
    'Isterseniz hukuka uygun secenekleri, resmi basvuru yollarini ve riskleri aciklayabilirim.',
    'Bu yanit hukuki tavsiye degildir.',
  ].join(' ');

  return Response.json({
    response_type: ResponseType.SOCIAL_UNGROUNDED,
    answer,
    answer_sentences: [{ sentence_id: 0, text: answer, source_refs: [], is_grounded: false }],
    sources: [],
    tier_used: input.tierNumber,
    model_used: input.modelId,
    grounding_ratio: 0,
    citation_quality_summary: 'Politika reddi',
    citation_quality: {
      source_strength: 'Dusuk',
      source_count: 0,
      source_type_distribution: {},
      recency_label: 'Bilinmiyor',
      average_support_span: 0,
      average_citation_confidence: 0,
    },
    estimated_cost: 0,
    cost_estimate: {
      model_id: input.modelId,
      tier: input.tierNumber,
      input_tokens: 0,
      output_tokens: 0,
      total_cost_usd: 0,
      cached: false,
      rate_per_1m_in: 0,
      rate_per_1m_out: 0,
    },
    audit_trail_id: `senecea-refusal-${Date.now()}`,
    warnings: [input.reason],
    review_required: true,
    review_reason_codes: ['policy_refusal'],
    low_confidence: false,
    low_confidence_reason: '',
    legal_disclaimer_required: true,
    human_responsibility_notice: 'Bu yanit hukuki tavsiye degildir.',
    confidence_level: 'DogrulamaGerekir',
    recommendation_type: 'somut_tavsiye_gerektirir',
    missing_facts: [],
    follow_up_questions: [],
    fact_basis: [],
    reasoning_summary: 'Politika geregi hukuka aykiri talep reddedildi.',
    timeline_events: [],
    deadline_warnings: [],
    action_plan: ['Hukuka uygun amacinizi aciklayin.', 'Resmi basvuru yolunu sorun.'],
    institution_guidance: [],
    evidence_requirements: [],
    alternative_interpretations: [],
    counter_arguments: [],
    risk_level: 'yuksek',
    human_handoff_recommended: true,
    human_handoff_reason: 'Politika disi/hukuka aykiri talep',
    handoff_summary: `Talep reddedildi. Gerekce: ${input.reason}`,
    ai_identity_notice: 'Ben yapay zekâ destekli bir asistanım. Avukat değilim.',
    jurisdiction: input.jurisdiction,
    legal_domain: input.legalDomain,
    response_language: input.language,
  });
}

async function probeGeminiModel(modelId: string): Promise<{
  model_id: string;
  ok: boolean;
  status: number;
  latency_ms: number;
  detail?: string;
}> {
  const key = getGeminiApiKey();
  const startedAt = Date.now();
  if (!key) {
    return {
      model_id: modelId,
      ok: false,
      status: 0,
      latency_ms: Date.now() - startedAt,
      detail: 'GEMINI_API_KEY tanimli degil',
    };
  }

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent?key=${encodeURIComponent(key)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: 'OK' }] }],
          generationConfig: {
            maxOutputTokens: 6,
            temperature: 0,
          },
        }),
        signal: AbortSignal.timeout(8_000),
      },
    );

    const latency = Date.now() - startedAt;
    if (!response.ok) {
      const raw = (await response.text()).replace(/\s+/g, ' ').slice(0, 180);
      return {
        model_id: modelId,
        ok: false,
        status: response.status,
        latency_ms: latency,
        detail: raw,
      };
    }

    return {
      model_id: modelId,
      ok: true,
      status: response.status,
      latency_ms: latency,
    };
  } catch (error) {
    return {
      model_id: modelId,
      ok: false,
      status: 0,
      latency_ms: Date.now() - startedAt,
      detail: error instanceof Error ? error.message : 'unknown_error',
    };
  }
}

export async function GET() {
  if (retired) return gone();
  const tierConfigs = TIER_ORDER.map((tier) => resolveTierConfig(tier));
  const primaryModels = uniqueModels(tierConfigs.map((config) => config.primaryModelId));
  const checks = await Promise.all(primaryModels.map((modelId) => probeGeminiModel(modelId)));
  const allOk = checks.every((item) => item.ok);

  return Response.json(
    {
      provider: 'gemini',
      checked_at: new Date().toISOString(),
      all_primary_models_ok: allOk,
      tiers: tierConfigs.map((config) => ({
        tier: config.tierNumber,
        key: config.tierKey,
        label: config.tierLabel,
        primary_model: config.primaryModelId,
        fallback_models: config.fallbackModelIds,
      })),
      model_checks: checks,
    },
    { status: allOk ? 200 : 207 },
  );
}

export async function POST(req: Request) {
  if (retired) return gone();
  try {
    const parsed = requestSchema.safeParse(await req.json());
    if (!parsed.success) {
      return Response.json(
        { error_code: 'INVALID_REQUEST', message: parsed.error.issues.map((issue) => issue.message).join(' ') },
        { status: 400 },
      );
    }

    const config = resolveTierConfig(parsed.data.ai_tier);
    if (!hasGeminiKey()) {
      return requestedTierUnavailable(config);
    }

    const unsafeReason = detectUnsafeRequest(parsed.data.query);
    if (unsafeReason) {
      return buildRefusalResponse({
        reason: unsafeReason,
        tierNumber: config.tierNumber,
        modelId: config.primaryModelId,
        jurisdiction: parsed.data.jurisdiction,
        legalDomain: parsed.data.legal_domain,
        language: parsed.data.response_language,
      });
    }

    const sourcePack = await retrieveSourcePack({
      query: parsed.data.query,
      legalDomain: parsed.data.legal_domain,
      jurisdiction: parsed.data.jurisdiction,
      asOfDate: parsed.data.as_of_date,
    });

    if (sourcePack.length === 0) {
      return buildNoSourceResponse('Bu soru için doğrulanabilir kaynak bulunamadı; cevap üretilmedi.');
    }

    const attempts = modelAttemptPlan(parsed.data.ai_tier).slice(0, MAX_MODEL_ATTEMPTS);
    const attemptErrors: Array<{ tier: number; model_id: string; error: string }> = [];
    const requestStartedAt = Date.now();

    let generation: { object: z.infer<typeof modelOutputSchema> } | null = null;
    let usedAttempt: ModelAttempt | null = null;
    for (const attempt of attempts) {
      const elapsed = Date.now() - requestStartedAt;
      const remaining = REQUEST_DEADLINE_MS - elapsed;
      if (remaining <= 2_500) {
        attemptErrors.push({
          tier: attempt.tier.tierNumber,
          model_id: attempt.modelId,
          error: 'request_deadline_exceeded_before_attempt',
        });
        break;
      }
      const attemptTimeoutMs = Math.min(14_000, Math.max(4_500, remaining - 1_500));
      try {
        const currentGeneration = await generateObject({
          model: google(attempt.modelId),
          schema: modelOutputSchema,
          prompt: buildModelPrompt({
            query: parsed.data.query,
            history: parsed.data.history ?? [],
            tierLabel: attempt.tier.tierLabel,
            chatMode: parsed.data.chat_mode,
            responseDepth: parsed.data.response_depth,
            sourcePack,
            asOfDate: parsed.data.as_of_date,
            eventDate: parsed.data.event_date,
            decisionDate: parsed.data.decision_date,
            legalDomain: parsed.data.legal_domain,
            jurisdiction: parsed.data.jurisdiction,
            userProfileMode: parsed.data.user_profile_mode,
            responseLanguage: parsed.data.response_language,
            privacyAllowTrainingUse: parsed.data.privacy_allow_training_use,
            privacyAllowExternalTransfer: parsed.data.privacy_allow_external_transfer,
            privacyAutoMaskSensitiveData: parsed.data.privacy_auto_mask_sensitive_data,
          }),
          temperature: attempt.tier.temperature,
          maxOutputTokens: attempt.tier.maxOutputTokens,
          maxRetries: 0,
          abortSignal: AbortSignal.timeout(attemptTimeoutMs),
        });
        generation = currentGeneration;
        usedAttempt = attempt;
        break;
      } catch (error) {
        attemptErrors.push({
          tier: attempt.tier.tierNumber,
          model_id: attempt.modelId,
          error: error instanceof Error ? error.message : 'unknown_error',
        });
      }
    }

    if (!generation || !usedAttempt) {
      return Response.json(
        {
          error_code: 'ALL_GEMINI_MODELS_FAILED',
          message: 'Tum Gemini tier denemeleri basarisiz oldu. Lutfen tekrar deneyin veya kota/anahtar ayarlarinizi kontrol edin.',
          requested_tier: config.tierNumber,
          attempted_models: attemptErrors,
        },
        { status: 502 },
      );
    }

    const sourceIndex = new Map(sourcePack.map((item) => [item.refId, item] as const));
    const uniqueRefIds = Array.from(new Set(generation.object.source_refs));
    let citedPack = uniqueRefIds
      .map((refId) => sourceIndex.get(refId))
      .filter((item): item is SourcePackEntry => Boolean(item));
    const citationFallbackApplied = citedPack.length === 0;

    if (citationFallbackApplied) {
      citedPack = sourcePack.slice(0, Math.min(3, sourcePack.length));
    }

    const renderedSources = citedPack.map(renderSource);
    const refNumberById = new Map(renderedSources.map((source, idx) => [source.id, idx + 1] as const));
    const fallbackSourceRefs = renderedSources.map((_, idx) => idx + 1);
    const sourceRefsForSentence = citationFallbackApplied
      ? fallbackSourceRefs
      : refIdsToNumbers(uniqueRefIds, refNumberById);

    const answer = generation.object.answer.trim();
    const answerSentences = splitAnswerSentences(answer);
    const finalSentences = (answerSentences.length > 0 ? answerSentences : [answer]).map((text, index) => ({
      sentence_id: index,
      text,
      source_refs: sourceRefsForSentence,
      is_grounded: sourceRefsForSentence.length > 0,
    }));

    const uncertaintyNotes = generation.object.uncertainty_notes ?? [];
    const missingFacts = generation.object.missing_facts ?? [];
    const followUpQuestions = generation.object.follow_up_questions ?? [];
    const confidenceLevel = resolveConfidenceLevel({
      sourceCount: renderedSources.length,
      uncertaintyCount: uncertaintyNotes.length,
      hasMissingFacts: missingFacts.length > 0,
    });

    const risk = detectRisk({
      query: parsed.data.query,
      modelRisk: generation.object.risk_level,
      needsHumanFromModel: generation.object.needs_human_lawyer,
      deadlineWarnings: generation.object.deadline_warnings ?? [],
    });

    const timelineEvents = (generation.object.timeline_events ?? []).map((item) => {
      const mapped = refIdsToNumbers(item.source_refs ?? [], refNumberById);
      return {
        date: item.date,
        event: item.event,
        source_refs: mapped.length > 0 ? mapped : (citationFallbackApplied ? fallbackSourceRefs : []),
      };
    });

    const lowConfidence = confidenceLevel === 'Dusuk' || confidenceLevel === 'DogrulamaGerekir';
    const humanHandoffRecommended = risk.reviewRequired;
    const humanHandoffReason = risk.reasons.join(', ') || (humanHandoffRecommended ? 'high_risk_case' : '');

    const handoffSummaryParts = [
      `Soru: ${parsed.data.query.trim()}`,
      generation.object.fact_basis.length > 0 ? `Dayanak olgular: ${generation.object.fact_basis.join(' | ')}` : null,
      timelineEvents.length > 0
        ? `Zaman cizelgesi: ${timelineEvents.map((item) => `${item.date}: ${item.event}`).join(' ; ')}`
        : null,
      generation.object.deadline_warnings.length > 0
        ? `Sure uyarilari: ${generation.object.deadline_warnings.join(' | ')}`
        : null,
      generation.object.evidence_requirements.length > 0
        ? `Gerekli kanitlar: ${generation.object.evidence_requirements.join(' | ')}`
        : null,
    ].filter((value): value is string => Boolean(value));

    return Response.json({
      response_type: ResponseType.LEGAL_GROUNDED,
      answer,
      answer_sentences: finalSentences,
      sources: renderedSources,
      tier_used: usedAttempt.tier.tierNumber,
      model_used: usedAttempt.modelId,
      grounding_ratio: sourceRefsForSentence.length > 0 ? 1 : 0,
      citation_quality_summary: `Kaynakli cevap (${renderedSources.length} kaynak)`,
      citation_quality: {
        source_strength: renderedSources.length >= 3 ? 'Yuksek' : renderedSources.length >= 2 ? 'Orta' : 'Dusuk',
        source_count: renderedSources.length,
        source_type_distribution: citationDistribution(renderedSources),
        recency_label: 'Karisik',
        average_support_span: 0,
        average_citation_confidence: sourceRefsForSentence.length > 0 ? 1 : 0,
      },
      estimated_cost: 0,
      cost_estimate: {
        model_id: usedAttempt.modelId,
        tier: usedAttempt.tier.tierNumber,
        input_tokens: 0,
        output_tokens: 0,
        total_cost_usd: 0,
        cached: false,
        rate_per_1m_in: 0,
        rate_per_1m_out: 0,
      },
      audit_trail_id: `senecea-${Date.now()}`,
      temporal_fields: {
        as_of_date: parsed.data.as_of_date,
        event_date: parsed.data.event_date,
        decision_date: parsed.data.decision_date,
      },
      legal_disclaimer: {
        disclaimer_text:
          'Bu yanit yalnizca listelenen kaynak paketiyle sinirli uretilmistir. Nihai hukuki degerlendirme icin avukat incelemesi gerekir.',
        severity: risk.reviewRequired ? 'critical' : 'warning',
        requires_expert: risk.reviewRequired,
        disclaimer_types: risk.reviewRequired ? ['GENEL_HUKUKI', 'HIGH_RISK'] : ['GENEL_HUKUKI', 'SOURCE_BOUND'],
      },
      warnings: [
        ...uncertaintyNotes,
        ...(citationFallbackApplied
          ? ['Model kaynak eşlemesi yapamadı; yanıt en ilgili ilk kaynaklarla güvenli fallback üzerinden üretildi.']
          : []),
        ...(attemptErrors.length > 0
          ? [`Model fallback aktif: ${attemptErrors[0]?.model_id} -> ${usedAttempt.modelId}`]
          : []),
      ],
      review_required: risk.reviewRequired,
      review_reason_codes: risk.reasons,
      low_confidence: lowConfidence,
      low_confidence_reason: lowConfidence ? 'Kaynak/olgu dogrulamasi gerekli' : '',
      legal_disclaimer_required: true,
      human_responsibility_notice: 'Bu yanit hukuki tavsiye degildir.',
      confidence_level: confidenceLevel,
      recommendation_type: generation.object.recommendation_type,
      missing_facts: missingFacts,
      follow_up_questions: followUpQuestions,
      fact_basis: generation.object.fact_basis,
      reasoning_summary: generation.object.reasoning_summary,
      timeline_events: timelineEvents,
      deadline_warnings: generation.object.deadline_warnings,
      action_plan: generation.object.action_plan,
      institution_guidance: generation.object.institution_guidance,
      evidence_requirements: generation.object.evidence_requirements,
      alternative_interpretations: generation.object.alternative_interpretations,
      counter_arguments: generation.object.counter_arguments,
      risk_level: risk.riskLevel,
      human_handoff_recommended: humanHandoffRecommended,
      human_handoff_reason: humanHandoffReason,
      handoff_summary: handoffSummaryParts.join('\n'),
      ai_identity_notice: 'Ben yapay zekâ destekli bir asistanım. Avukat değilim.',
      jurisdiction: parsed.data.jurisdiction,
      legal_domain: parsed.data.legal_domain,
      response_language: parsed.data.response_language,
      model_routing: {
        requested_tier: config.tierNumber,
        served_tier: usedAttempt.tier.tierNumber,
        served_model: usedAttempt.modelId,
        fallback_count: attemptErrors.length,
        failed_attempts: attemptErrors.slice(0, 4),
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'unknown_error';
    return Response.json(
      {
        error_code: 'TIER_GENERATION_FAILED',
        message: 'Secili tier ile yanit uretimi basarisiz oldu. Bu tieri tekrar deneyebilir veya diger tieri kullanabilirsiniz.',
        detail: message,
      },
      { status: 502 },
    );
  }
}
