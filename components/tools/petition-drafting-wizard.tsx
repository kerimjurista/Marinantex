'use client';

import { todayKey } from '@/lib/date';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { JSONContent } from '@tiptap/react';
import {
  AlertTriangle,
  ChevronLeft,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  FileSignature,
  Loader2,
  MoreHorizontal,
  Printer,
  Save,
  Share2,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import EditorUnified from '@/apps/web/components/editor/editor-unified';
import { cn } from '@/lib/utils';
import {
  buildDeterministicPetitionDraft,
  collectGuardrailWarnings,
  maskSensitiveText,
  normalizePetitionInput,
} from '@/lib/petition-wizard/engine';
import { petitionFromAnswer, readTransfer, transferKey, transferLabels } from '@/lib/petition-wizard/from-noblerai';
import { answerText } from '@/lib/hukuk-ai/export';
import {
  petitionWorkspaceSchema,
  petitionGenerateOutputSchema,
  type PetitionGenerateInput,
  type PetitionGenerateOutput,
  type PetitionPartyRole,
} from '@/lib/petition-wizard/types';

const TRANSFER_DATE = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Istanbul' });

const STEP_TITLES = [
  'Mahkeme ve Tür',
  'Taraf Bilgileri',
  'Olay Özeti',
  'Talepler',
  'Deliller ve Ekler',
  'Önizleme',
] as const;

const displayType = (value: string) =>
  value.replace('Sikayet', 'Şikâyet').replace('Itiraz', 'İtiraz').replace('Dilekcesi', 'Dilekçesi');
const PETITION_TYPES = [
  'Dava Dilekcesi',
  'Cevap Dilekcesi',
  'Sikayet Dilekcesi',
  'Itiraz Dilekcesi',
  'Beyan Dilekcesi',
  'Tespit Dilekcesi',
] as const;

const ROLE_OPTIONS: Array<{ value: PetitionPartyRole; label: string }> = [
  { value: 'davaci', label: 'Davacı' },
  { value: 'davali', label: 'Davalı' },
  { value: 'sikayetci', label: 'Şikâyetçi' },
  { value: 'supheli', label: 'Şüpheli' },
  { value: 'magdur', label: 'Mağdur' },
  { value: 'katilan', label: 'Katılan' },
  { value: 'vekil', label: 'Vekil' },
  { value: 'diger', label: 'Diğer' },
];

const MISSING_LABELS: Record<string, string> = {
  subject: 'Konu',
  petition_type: 'Dilekçe türü',
  court_name: 'Mahkeme adı',
  event_summary: 'Olay Özeti',
  event_summary_detail: 'Olay Özeti (daha ayrıntılı)',
  date: 'Tarih',
  requests: 'Talepler',
  evidence: 'Deliller',
  attachments: 'Ekler',
  chronology: 'Kronoloji',
  parties: 'Taraf bilgileri',
  claimant_party: 'Davacı veya şikâyetçi',
  counter_party: 'Karşı taraf',
};

const QUICK_TEMPLATES = [
  { label: 'İş hukuku', petitionType: 'Dava Dilekcesi' },
  { label: 'Kira hukuku', petitionType: 'Dava Dilekcesi' },
  { label: 'Tüketici başvurusu', petitionType: 'Sikayet Dilekcesi' },
  { label: 'İcra itirazı', petitionType: 'Itiraz Dilekcesi' },
  { label: 'KVKK başvurusu', petitionType: 'Sikayet Dilekcesi' },
  { label: 'Genel kurum başvurusu', petitionType: 'Beyan Dilekcesi' },
] as const;

const RIGHT_TABS = [
  { id: 'assistant', label: 'Asistan' },
  { id: 'control', label: 'Kontrol' },
  { id: 'templates', label: 'Şablonlar' },
  { id: 'resources', label: 'Kaynaklar' },
  { id: 'versions', label: 'Sürümler' },
] as const;

type RightTabId = (typeof RIGHT_TABS)[number]['id'];
type AssistantActionId = 'formalize' | 'summarize' | 'strengthen_request';
type AssistantResultMode = 'replace_draft' | 'replace_requests' | 'note';

const ASSISTANT_ACTIONS: Array<{
  id: AssistantActionId;
  label: string;
  buttonLabel: string;
}> = [
  { id: 'formalize', label: 'Bunu daha resmi yaz', buttonLabel: 'Bunu daha resmi yaz' },
  { id: 'summarize', label: 'Dilekçeyi özetle', buttonLabel: 'Dilekçeyi özetle' },
  { id: 'strengthen_request', label: 'Talep kısmını güçlendir', buttonLabel: 'Talep kısmını güçlendir' },
];

function getTodayIsoDate(): string {
  return todayKey();
}

function createInitialForm(): PetitionGenerateInput {
  return {
    subject: '',
    petition_type: '',
    court_name: '',
    parties: [
      { role: 'davaci', name: '', representative: '' },
      { role: 'davali', name: '', representative: '' },
    ],
    event_summary: '',
    chronology: [{ date: '', event: '', related_evidence: '' }],
    legal_reasons: '',
    requests: [''],
    evidence: [''],
    attachments: [''],
    date: getTodayIsoDate(),
    city: '',
    signer_name: '',
    use_ai_refinement: false,
    mask_sensitive_data: true,
    storage_preference: 'no_store',
  };
}

const CLAIMANT_ROLES = ['davaci', 'sikayetci', 'magdur', 'katilan'];
const DEFENDANT_ROLES = ['davali', 'supheli'];

function formatStepErrors(step: number, input: PetitionGenerateInput): string[] {
  const normalized = normalizePetitionInput(input);

  if (step === 0) {
    const errors: string[] = [];
    if (!normalized.subject) errors.push('Konu zorunludur.');
    if (!normalized.petition_type) errors.push('Dilekçe türü seçilmeli.');
    if (!normalized.court_name || normalized.court_name.length < 5) {
      errors.push('Mahkeme adı en az 5 karakter olmalıdır.');
    }
    if (!normalized.date) errors.push('Tarih zorunludur.');
    return errors;
  }

  if (step === 1) {
    const errors: string[] = [];
    if (!normalized.parties.some((p) => CLAIMANT_ROLES.includes(p.role)))
      errors.push('Başvurucu tarafın adını girin.');
    if (!normalized.parties.some((party) => party.role === 'davali' || party.role === 'supheli')) {
      errors.push('Karşı tarafın adını girin.');
    }
    return errors;
  }

  if (step === 2) {
    const errors: string[] = [];
    if (!normalized.event_summary) errors.push('Olay Özeti zorunludur.');
    if (normalized.event_summary.length > 0 && normalized.event_summary.length < 100) {
      errors.push('Olay özeti en az 100 karakter olmalıdır.');
    }
    return errors;
  }

  if (step === 3) {
    const errors: string[] = [];
    if (normalized.requests.length === 0) errors.push('En az bir talep eklenmeli.');
    if (normalized.requests.some((item) => item.length < 10)) {
      errors.push('Her talep en az 10 karakter olmalıdır.');
    }
    return errors;
  }

  return [];
}

function allBlockingErrors(input: PetitionGenerateInput): Array<{ step: number; message: string }> {
  const blockingSteps = [0, 1, 2, 3];
  return blockingSteps.flatMap((step) => formatStepErrors(step, input).map((message) => ({ step, message })));
}

function plainTextToEditorDoc(text: string): JSONContent {
  const normalized = text.replaceAll('\r\n', '\n');
  const lines = normalized.split('\n');

  return {
    type: 'doc',
    content: lines.map((line) =>
      line
        ? {
            type: 'paragraph',
            content: [{ type: 'text', text: line }],
          }
        : { type: 'paragraph' },
    ),
  };
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatSavedTime(value: Date | null): string {
  if (!value) return 'Kaydedilmedi';
  return `Kaydedildi ${value.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}`;
}

function buildPrintHtml(title: string, content: string): string {
  return `<!doctype html>
<html lang="tr">
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtml(title)}</title>
    <style>
      @page { size: A4; margin: 2.5cm; }
      body {
        font-family: "Times New Roman", Times, serif;
        color: #111827;
        line-height: 1.6;
        font-size: 12pt;
        white-space: pre-wrap;
      }
    </style>
  </head>
  <body>${escapeHtml(content)}</body>
</html>`;
}

export function PetitionDraftingWizard({ owner }: { owner: string }) {
  const WIZARD_LOCAL_SAVE_KEY = 'petition-wizard:autosave:v2:' + owner;
  const [busyExport, setBusyExport] = useState(false);
  const [stepIndex, changeStep] = useState(0);
  function setStepIndex(next: number | ((step: number) => number)) {
    setStepErrors([]);
    setActionMessage(null);
    changeStep(next);
  }
  const [form, setForm] = useState<PetitionGenerateInput>(() => createInitialForm());
  const [stepErrors, setStepErrors] = useState<string[]>([]);
  // Hatalı alan, uyarı kutusundaki kendi satırına bağlanır; gönderimde odak ilk hatalı alana gider.
  function stepField(invalid: boolean, ...words: string[]) {
    const at = stepErrors.findIndex((error) => words.some((word) => error.startsWith(word)));
    return at >= 0 && invalid
      ? { 'aria-invalid': true, 'aria-describedby': `step-error-${at}`, 'data-step-invalid': '' }
      : {};
  }
  useEffect(() => {
    if (stepErrors.length > 0) document.querySelector<HTMLElement>('[data-step-invalid]')?.focus();
  }, [stepErrors]);
  const [result, setResult] = useState<PetitionGenerateOutput | null>(null);
  const [editableDraftText, setEditableDraftText] = useState<string | null>(null);
  const [imported,setImported]=useState<{text:string;at:number;fields:string[]}|null>(null);
  // Eksik bilgi listesi ilk açılışta gizlidir; İleri veya Hızlı Taslak sonrasında görünür.
  const [showMissing,setShowMissing]=useState(false);
  const [draftInput, setDraftInput] = useState<string | null>(null);
  const [draftDoc, setDraftDoc] = useState<JSONContent | null>(null);
  const [previousText, setPreviousText] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isCopying, setIsCopying] = useState(false);
  const [documentTitle, setDocumentTitle] = useState('Yeni Dilekçe');
  const [hasCustomTitle, setHasCustomTitle] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const [rightTab, setRightTab] = useState<RightTabId>('control');
  const [ignoredIssues, setIgnoredIssues] = useState<string[]>([]);
  const [assistantBusyAction, setAssistantBusyAction] = useState<AssistantActionId | null>(null);
  const [assistantResult, setAssistantResult] = useState<{
    actionId: AssistantActionId;
    actionLabel: string;
    mode: AssistantResultMode;
    outputText?: string;
    requests?: string[];
  } | null>(null);
  const [restoreDone, setRestoreDone] = useState(false);
  const [editorMountKey, setEditorMountKey] = useState(0);
  const baselineSnapshotRef = useRef('');

  const normalized = useMemo(() => normalizePetitionInput(form), [form]);
  const localDeterministicPreview = useMemo(() => buildDeterministicPetitionDraft(normalized), [normalized]);
  const inputKey = JSON.stringify({
    ...normalized,
    use_ai_refinement: undefined,
    storage_preference: undefined,
  });
  const outdated = draftInput !== null && draftInput !== inputKey;
  const combinedWarnings = (!outdated && result ? result : localDeterministicPreview).warnings;
  const combinedMissing = (!outdated && result ? result : localDeterministicPreview).missing_fields;
  const displayedDraftText = outdated
    ? localDeterministicPreview.draft_text
    : (editableDraftText ?? result?.draft_text ?? localDeterministicPreview.draft_text);
  const editorInitialContent = draftDoc && !outdated ? draftDoc : plainTextToEditorDoc(displayedDraftText);
  function updateDraft(text: string, doc: JSONContent | null = null) {
    if (outdated && editableDraftText !== null) setPreviousText(editableDraftText);
    setDraftInput(inputKey);
    setEditableDraftText(text);
    setDraftDoc(doc);
  }
  const latestInput = useRef(inputKey);
  latestInput.current = inputKey;
  useEffect(() => {
    setStepErrors([]);
    setAssistantResult(null);
    setIgnoredIssues([]);
  }, [inputKey]);
  const currentSnapshot = useMemo(
    () =>
      JSON.stringify({
        form,
        draftText: editableDraftText,
        draftDoc,
        title: documentTitle,
      }),
    [documentTitle, editableDraftText, form, draftDoc],
  );

  const stepProgress = ((stepIndex + 1) / STEP_TITLES.length) * 100;
  const sectionStatuses = useMemo(() => {
    const hasClaimant = normalized.parties.some((party) =>
      ['davaci', 'sikayetci', 'magdur', 'katilan'].includes(party.role),
    );
    const hasCounter = normalized.parties.some((party) => ['davali', 'supheli'].includes(party.role));

    return [
      {
        id: 'title',
        label: 'Başlık',
        step: 0,
        status: normalized.subject && normalized.petition_type && normalized.court_name ? 'complete' : 'missing',
      },
      {
        id: 'parties',
        label: 'Taraf bilgileri',
        step: 1,
        status: normalized.parties.length > 0 && hasClaimant && hasCounter ? 'complete' : 'missing',
      },
      {
        id: 'subject',
        label: 'Konu',
        step: 0,
        status: normalized.subject ? 'complete' : 'missing',
      },
      {
        id: 'facts',
        label: 'Açıklamalar / Olay Özeti',
        step: 2,
        status:
          normalized.event_summary.length >= 100
            ? 'complete'
            : normalized.event_summary
              ? 'warning'
              : 'missing',
      },
      {
        id: 'legal',
        label: 'Hukuki nedenler',
        step: 3,
        status: normalized.legal_reasons ? 'complete' : 'warning',
      },
      {
        id: 'evidence',
        label: 'Deliller',
        step: 4,
        status: normalized.evidence.length > 0 ? 'complete' : 'missing',
      },
      {
        id: 'requests',
        label: 'Sonuç ve Talep',
        step: 3,
        status: normalized.requests.length > 0 ? 'complete' : 'missing',
      },
      {
        id: 'attachments',
        label: 'Ekler',
        step: 4,
        status: normalized.attachments.length > 0 ? 'complete' : 'missing',
      },
      {
        id: 'date',
        label: 'Tarih',
        step: 0,
        status: normalized.date ? 'complete' : 'missing',
      },
      {
        id: 'signature',
        label: 'İmza',
        step: 4,
        status: normalized.signer_name ? 'complete' : 'warning',
      },
    ] as const;
  }, [normalized]);

  const quickChecklist = useMemo(
    () => [
      {
        id: 'check-court',
        label: 'Mahkeme adı var mı',
        ok: Boolean(normalized.court_name),
        step: 0,
      },
      {
        id: 'check-parties',
        label: 'Taraf bilgileri tamam mı',
        ok: formatStepErrors(1, form).length === 0,
        step: 1,
      },
      {
        id: 'check-request',
        label: 'Talep net mi',
        ok: normalized.requests.length > 0 && normalized.requests.every((item) => item.length >= 10),
        step: 3,
      },
      {
        id: 'check-evidence',
        label: 'Deliller yazıldı mı',
        ok: normalized.evidence.length > 0,
        step: 4,
      },
      {
        id: 'check-attachments',
        label: 'Ekler eklendi mi',
        ok: normalized.attachments.length > 0,
        step: 4,
      },
      {
        id: 'check-date',
        label: 'Tarih var mı',
        ok: Boolean(normalized.date),
        step: 0,
      },
      {
        id: 'check-signature',
        label: 'İmza alanı var mı',
        ok: Boolean(normalized.signer_name),
        step: 4,
      },
    ],
    [normalized, form],
  );

  const status = useMemo(() => {
    const incomplete = !normalized.subject || !normalized.event_summary || combinedMissing.length > 0;
    if (!displayedDraftText.trim() || (incomplete && !showMissing)) {
      return { label: 'Taslak', badgeClass: 'border-slate-300 bg-slate-100 text-slate-700' };
    }
    if (incomplete) {
      return { label: 'Eksik bilgi var', badgeClass: 'border-amber-200 bg-amber-50 text-amber-900' };
    }
    if (combinedWarnings.length > 0) {
      return { label: 'Kontrole hazır', badgeClass: 'border-amber-200 bg-amber-50 text-amber-700' };
    }
    if (normalized.signer_name) {
      if (!hasUnsavedChanges && lastSavedAt) {
        return { label: 'Tamamlandı', badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-700' };
      }
      return { label: 'İmzaya hazır', badgeClass: 'border-blue-200 bg-blue-50 text-blue-700' };
    }
    return { label: 'Kontrole hazır', badgeClass: 'border-blue-200 bg-blue-50 text-blue-700' };
  }, [
    normalized.subject, normalized.event_summary,
    combinedMissing.length,
    combinedWarnings.length,
    displayedDraftText,
    hasUnsavedChanges,
    lastSavedAt,
    normalized.signer_name,
    showMissing,
  ]);
  const visibleMissing = useMemo(
    () => (showMissing ? combinedMissing : []).filter((item) => !ignoredIssues.includes(`missing:${item}`)),
    [combinedMissing, ignoredIssues, showMissing],
  );
  const visibleWarnings = useMemo(
    () => (showMissing ? combinedWarnings : []).filter((item) => !ignoredIssues.includes(`warning:${item}`)),
    [combinedWarnings, ignoredIssues, showMissing],
  );

  const persistWorkspace = useCallback((silent = false): boolean => {
    if (typeof window === 'undefined') return false;
    try {
      const nowIso = new Date().toISOString();
      (owner === 'visitor' ? window.sessionStorage : window.localStorage).setItem(
        WIZARD_LOCAL_SAVE_KEY,
        JSON.stringify({
          documentTitle,
          hasCustomTitle,
          form,
          result,
          editableDraftText,
          draftInput,
          stepIndex,
          previousText,
          savedAt: nowIso,
        }),
      );
      window.sessionStorage.removeItem(transferKey);
      baselineSnapshotRef.current = currentSnapshot;
      setHasUnsavedChanges(false);
      setLastSavedAt(new Date(nowIso));
      if (!silent) setActionMessage('Taslak kaydedildi.');
      return true;
    } catch {
      setActionMessage('Taslak bu cihaza kaydedilemedi. Metni indirin veya kopyalayın.');
      return false;
    }
  }, [owner, WIZARD_LOCAL_SAVE_KEY, documentTitle, hasCustomTitle, form, result, editableDraftText, draftInput, stepIndex, previousText, currentSnapshot]);

  function jumpToMissingField(field: string) {
    if (['subject', 'petition_type', 'court_name', 'date'].includes(field)) {
      setStepIndex(0);
      return;
    }
    if (['parties', 'claimant_party', 'counter_party'].includes(field)) {
      setStepIndex(1);
      return;
    }
    if (['event_summary', 'event_summary_detail', 'chronology'].includes(field)) {
      setStepIndex(2);
      return;
    }
    if (['requests'].includes(field)) {
      setStepIndex(3);
      return;
    }
    if (['evidence', 'attachments'].includes(field)) {
      setStepIndex(4);
    }
  }

  async function handleAssistantAction(actionId: AssistantActionId | 'show_missing') {
    if (actionId === 'show_missing') {
      setShowMissing(true);
      setRightTab('control');
      return;
    }

    if (!displayedDraftText.trim()) {
      setActionMessage('Asistan işlemleri için önce taslak oluşturun.');
      return;
    }

    const actionMeta = ASSISTANT_ACTIONS.find((item) => item.id === actionId);
    if (!actionMeta) return;

    if (owner === 'visitor' || !form.use_ai_refinement) {
      setActionMessage('Asistan için 5. adımda yapay zekâ seçeneğini açın.');
      return;
    }
    setAssistantBusyAction(actionId);
    setAssistantResult(null);
    setActionMessage(null);

    try {
      const response = await fetch('/api/petition-wizard/assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: actionId,
          draft_text: normalized.mask_sensitive_data
            ? maskSensitiveText(displayedDraftText)
            : displayedDraftText,
          requests: normalized.mask_sensitive_data
            ? normalized.requests.map(maskSensitiveText)
            : normalized.requests,
          event_summary: normalized.mask_sensitive_data
            ? maskSensitiveText(normalized.event_summary)
            : normalized.event_summary,
        }),
      });

      const payload = (await response.json().catch(() => null)) as {
        error?: string;
        mode?: AssistantResultMode;
        output_text?: string;
        requests?: string[];
      } | null;

      if (latestInput.current !== inputKey) return;
      if (!response.ok || !payload?.mode) {
        setActionMessage(payload?.error ?? 'Asistan işlemi tamamlanamadı.');
        return;
      }

      setAssistantResult({
        actionId,
        actionLabel: actionMeta.label,
        mode: payload.mode,
        outputText: typeof payload.output_text === 'string' ? payload.output_text : undefined,
        requests: Array.isArray(payload.requests) ? payload.requests : undefined,
      });
      setActionMessage(`${actionMeta.label} sonucu hazır.`);
    } catch {
      setActionMessage('Asistan bağlantısı sırasında ağ hatası oluştu.');
    } finally {
      setAssistantBusyAction(null);
    }
  }

  function applyAssistantResult() {
    if (!assistantResult) return;

    if (assistantResult.mode === 'replace_draft' && assistantResult.outputText) {
      updateDraft(assistantResult.outputText);
      setEditorMountKey((previous) => previous + 1);
      setStepIndex(5);
      setActionMessage('Asistan sonucu taslağa uygulandı.');
      return;
    }

    if (
      assistantResult.mode === 'replace_requests' &&
      assistantResult.requests &&
      assistantResult.requests.length > 0
    ) {
      setField('requests', assistantResult.requests);
      setStepIndex(3);
      setActionMessage('Asistan sonucu talep maddelerine uygulandı.');
      return;
    }

    if (assistantResult.mode === 'note') {
      setActionMessage('Özet sonucu bilgi notu olarak bırakıldı.');
    }
  }

  function setField<Key extends keyof PetitionGenerateInput>(key: Key, value: PetitionGenerateInput[Key]) {
    setForm((previous) => ({ ...previous, [key]: value }));
  }

  function updateParty(index: number, patch: Partial<PetitionGenerateInput['parties'][number]>) {
    setForm((previous) => ({
      ...previous,
      parties: previous.parties.map((party, partyIndex) =>
        partyIndex === index ? { ...party, ...patch } : party,
      ),
    }));
  }

  function addParty() {
    setForm((previous) => ({
      ...previous,
      parties: [...previous.parties, { role: 'diger', name: '', representative: '' }],
    }));
  }

  function removeParty(index: number) {
    setForm((previous) => ({
      ...previous,
      parties: previous.parties.filter((_, partyIndex) => partyIndex !== index),
    }));
  }

  function updateChronology(index: number, patch: Partial<PetitionGenerateInput['chronology'][number]>) {
    setForm((previous) => ({
      ...previous,
      chronology: previous.chronology.map((item, itemIndex) =>
        itemIndex === index ? { ...item, ...patch } : item,
      ),
    }));
  }

  function addChronologyItem() {
    setForm((previous) => ({
      ...previous,
      chronology: [...previous.chronology, { date: '', event: '', related_evidence: '' }],
    }));
  }

  function removeChronologyItem(index: number) {
    setForm((previous) => ({
      ...previous,
      chronology: previous.chronology.filter((_, itemIndex) => itemIndex !== index),
    }));
  }

  function updateStringList(key: 'requests' | 'evidence' | 'attachments', index: number, nextValue: string) {
    setForm((previous) => ({
      ...previous,
      [key]: previous[key].map((item, itemIndex) => (itemIndex === index ? nextValue : item)),
    }));
  }

  function addStringListItem(key: 'requests' | 'evidence' | 'attachments') {
    setForm((previous) => ({
      ...previous,
      [key]: [...previous[key], ''],
    }));
  }

  function removeStringListItem(key: 'requests' | 'evidence' | 'attachments', index: number) {
    setForm((previous) => ({
      ...previous,
      [key]: previous[key].filter((_, itemIndex) => itemIndex !== index),
    }));
  }

  function nextStep() {
    setShowMissing(true);
    const errors = formatStepErrors(stepIndex, form);
    setStepErrors(errors);
    if (errors.length > 0) {
      return;
    }
    setStepErrors([]);
    setStepIndex((previous) => Math.min(previous + 1, STEP_TITLES.length - 1));
  }

  function previousStep() {
    setStepErrors([]);
    setStepIndex((previous) => Math.max(previous - 1, 0));
  }

  function openPrintWindow() {
    if (!displayedDraftText.trim()) {
      setActionMessage('Yazdırılacak metin bulunamadı.');
      return;
    }
    const popup = window.open('', '_blank', 'width=900,height=700');
    if (!popup) {
      setActionMessage('Yazdırma penceresi engellendi. Tarayıcı ayarlarını kontrol edin.');
      return;
    }
    popup.opener = null;
    popup.document.write(buildPrintHtml(documentTitle, displayedDraftText));
    popup.document.close();
    popup.focus();
    popup.print();
  }

  async function exportFile(kind: 'pdf' | 'docx' | 'udf') {
    if (!displayedDraftText.trim() || busyExport) return;
    setBusyExport(true);
    try {
      let blob: Blob;
      let warnings: string[] = [];
      if (kind === 'pdf') {
        const { createPetitionPdf } = await import('@/lib/petition-wizard/export');
        blob = await createPetitionPdf(documentTitle, displayedDraftText);
      } else if (kind === 'udf') {
        const { exportUdfFromEditorJson, uniqueWarningMessages } = await import('@/apps/web/lib/editor/udf');
        const udf = exportUdfFromEditorJson(editorInitialContent);
        if (!udf.validation.ok) throw new Error('UDF doğrulanamadı.');
        blob = new Blob([new Uint8Array(udf.archive)], { type: 'application/octet-stream' });
        warnings = uniqueWarningMessages(udf.warnings);
      } else {
        const { Document, Packer, Paragraph } = await import('docx');
        blob = await Packer.toBlob(
          new Document({
            sections: [{ children: displayedDraftText.split(/\r?\n/).map((line) => new Paragraph(line)) }],
          }),
        );
      }
      const link = document.createElement('a');
      const url = URL.createObjectURL(blob);
      link.href = url;
      link.download = (documentTitle.trim() || 'Dilekçe') + '.' + kind;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      setActionMessage(['İndirme başlatıldı.', ...warnings].join(' '));
    } catch {
      setActionMessage('Dosya oluşturulamadı. Lütfen tekrar deneyin.');
    } finally {
      setBusyExport(false);
    }
  }

  async function shareDraft() {
    if (!displayedDraftText.trim()) {
      setActionMessage('Paylaşılacak metin bulunamadı.');
      return;
    }

    const nav = typeof window !== 'undefined' ? window.navigator : null;

    try {
      if (nav?.share) {
        await nav.share({
          title: documentTitle,
          text: displayedDraftText,
        });
        setActionMessage('Taslak paylaşıldı.');
        return;
      }
      if (nav?.clipboard?.writeText) {
        await nav.clipboard.writeText(displayedDraftText);
        setActionMessage('Paylaşım için taslak panoya kopyalandı.');
        return;
      }
      setActionMessage('Paylaşım bu tarayıcıda desteklenmiyor.');
    } catch {
      setActionMessage('Paylaşım işlemi tamamlanamadı.');
    }
  }

  const replaceDialog = useRef<HTMLDialogElement>(null);
  async function generateDraft(confirmed = false) {
    setShowMissing(true);
    setActionMessage(null);
    const blocking = allBlockingErrors(form);
    if (blocking.length > 0) {
      const first = blocking[0];
      setStepIndex(first.step);
      setStepErrors([first.message]);
      setActionMessage('Taslak için zorunlu alanları tamamlayın.');
      return;
    }

    if (editableDraftText !== null && !confirmed) {
      replaceDialog.current?.showModal();
      return;
    }
    if (editableDraftText !== null) setPreviousText(editableDraftText);
    if (owner === 'visitor' || !form.use_ai_refinement) {
      setResult(localDeterministicPreview);
      updateDraft(localDeterministicPreview.draft_text);
      setEditorMountKey((key) => key + 1);
      setStepIndex(5);
      setActionMessage('Taslak bu cihazda hazırlandı. İçeriği gözden geçirin.');
      return;
    }
    setIsGenerating(true);

    try {
      const response = await fetch('/api/petition-wizard/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(normalizePetitionInput(form)),
      });

      const payload = (await response.json()) as unknown;
      if (latestInput.current !== inputKey) {
        setActionMessage('Bilgiler değiştiği için eski yanıt uygulanmadı.');
        return;
      }
      if (!response.ok) {
        const errorMessage =
          payload && typeof payload === 'object' && 'error' in payload && typeof payload.error === 'string'
            ? payload.error
            : 'Dilekçe taslağı oluşturulamadı.';
        setActionMessage(errorMessage);
        return;
      }

      const parsed = petitionGenerateOutputSchema.safeParse(payload);
      if (!parsed.success) {
        setActionMessage('Servis yanıtı beklenen formatta değil.');
        return;
      }

      setResult(parsed.data);
      updateDraft(parsed.data.draft_text);
      if (!hasCustomTitle && form.petition_type) {
        setDocumentTitle(displayType(form.petition_type));
      }
      setEditorMountKey((previous) => previous + 1);
      setStepIndex(5);
      setActionMessage('Taslak oluşturuldu. Önizleme alanında düzenleyebilirsiniz.');
    } catch {
      setActionMessage('Taslak üretimi sırasında ağ hatası oluştu.');
    } finally {
      setIsGenerating(false);
    }
  }

  async function copyDraft() {
    if (!displayedDraftText.trim()) {
      setActionMessage('Kopyalanacak metin bulunamadı.');
      return;
    }

    setIsCopying(true);
    try {
      await navigator.clipboard.writeText(displayedDraftText);
      setActionMessage('Taslak panoya kopyalandı.');
    } catch {
      setActionMessage('Kopyalama başarısız oldu.');
    } finally {
      setIsCopying(false);
    }
  }

  function downloadDraft() {
    if (!displayedDraftText.trim()) {
      setActionMessage('İndirilecek metin bulunamadı.');
      return;
    }

    const blob = new Blob([displayedDraftText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const dateLabel = todayKey().replace(/-/g, '');
    link.href = url;
    link.download = `dilekçe-taslağı-${dateLabel}.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setActionMessage('Taslak indirildi.');
  }

  function missingFieldLabel(field: string): string {
    return MISSING_LABELS[field] ?? field;
  }

  useEffect(() => {
    if (typeof window === 'undefined' || restoreDone) return;
    try {
      const transfer=new URLSearchParams(location.search).get('from');
      if(transfer==='noblerai'){
        // Kayıt, taslak kaydedilene kadar bu sekmede kalır; sayfa yenilenirse alanlar yeniden dolar.
        const item=readTransfer(sessionStorage.getItem(transferKey),new URLSearchParams(location.search).get('aktarim'));
        if(item){
          const fields=petitionFromAnswer(item.text,item.title);
          setImported({text:item.text,at:item.at,fields:(Object.keys(fields) as Array<keyof typeof fields>).map(key=>transferLabels[key])});
          setForm(previous=>({...previous,...fields}));
          return;
        }
      }
      const raw = (owner === 'visitor' ? window.sessionStorage : window.localStorage).getItem(WIZARD_LOCAL_SAVE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        documentTitle?: unknown;
        hasCustomTitle?: unknown;
        form?: unknown;
        result?: unknown;
        editableDraftText?: unknown;
        draftInput?: unknown;
        stepIndex?: unknown;
        previousText?: unknown;
        savedAt?: unknown;
      };

      if (typeof parsed.documentTitle === 'string' && parsed.documentTitle.trim()) {
        setDocumentTitle(parsed.documentTitle);
        setHasCustomTitle(parsed.hasCustomTitle === true);
      }

      const parsedForm = petitionWorkspaceSchema.safeParse(parsed.form);
      if (!parsedForm.success) {
        setActionMessage('Kayıtlı taslak doğrulanamadı.');
        return;
      }
      setForm({ ...parsedForm.data, use_ai_refinement: false });
      if (
        typeof parsed.stepIndex === 'number' &&
        Number.isInteger(parsed.stepIndex) &&
        parsed.stepIndex >= 0 &&
        parsed.stepIndex < STEP_TITLES.length
      )
        changeStep(parsed.stepIndex);
      if (typeof parsed.previousText === 'string') setPreviousText(parsed.previousText);
      if (typeof parsed.draftInput === 'string') setDraftInput(parsed.draftInput);

      const parsedResult = petitionGenerateOutputSchema.safeParse(parsed.result);
      if (parsedResult.success) setResult(parsedResult.data);

      if (typeof parsed.editableDraftText === 'string') {
        setEditableDraftText(parsed.editableDraftText);
      }

      if (typeof parsed.savedAt === 'string') {
        const savedDate = new Date(parsed.savedAt);
        if (!Number.isNaN(savedDate.getTime())) setLastSavedAt(savedDate);
      }

      setActionMessage('Kayıtlı taslak geri yüklendi.');
    } catch {
      setActionMessage('Kayıtlı taslak okunamadı.');
    } finally {
      setRestoreDone(true);
    }
  }, [owner, restoreDone, WIZARD_LOCAL_SAVE_KEY]);

  useEffect(() => {
    if (!restoreDone) return;
    if (!hasCustomTitle && form.petition_type) {
      setDocumentTitle(displayType(form.petition_type));
    }
  }, [form.petition_type, hasCustomTitle, restoreDone]);

  useEffect(() => {
    if (!restoreDone) return;
    if (!baselineSnapshotRef.current) {
      baselineSnapshotRef.current = currentSnapshot;
      setHasUnsavedChanges(false);
      return;
    }
    setHasUnsavedChanges(currentSnapshot !== baselineSnapshotRef.current);
  }, [currentSnapshot, restoreDone]);

  useEffect(() => {
    if (!restoreDone || !hasUnsavedChanges || form.storage_preference !== 'save_draft') return;
    const timeoutId = window.setTimeout(() => {
      persistWorkspace(true);
    }, 1200);
    return () => window.clearTimeout(timeoutId);
  }, [hasUnsavedChanges, restoreDone, currentSnapshot, form.storage_preference, persistWorkspace]);

  return (
    <section className="min-w-0 space-y-4 [overflow-wrap:anywhere] [&_button]:whitespace-nowrap">
      {imported && <details className="rounded-xl border border-[var(--border)] bg-[color-mix(in_srgb,var(--surface),var(--primary)_8%)] px-3 py-2 text-sm">
        <summary className="cursor-pointer">Noblerai yanıtından aktarıldı · {TRANSFER_DATE.format(imported.at)} · Doldurulan alanlar: {imported.fields.join(', ')}</summary>
        <p className="mt-2">Aktarılan bilgileri ve atıfları kontrol edin. Yanıtın tamamı:</p>
        <p className="whitespace-pre-wrap">{answerText(imported.text)}</p>
      </details>}
      <dialog ref={replaceDialog} aria-labelledby="draft-replace-heading" className="m-auto w-[min(92vw,26rem)] rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 text-[var(--text)] backdrop:bg-black/50">
        <h2 id="draft-replace-heading" className="text-lg font-semibold">Taslağı yenilemek istiyor musunuz?</h2>
        <p className="my-4">Yeni taslak, düzenlediğiniz metnin yerine geçecek.</p>
        <div className="flex justify-end gap-3">
          <Button variant="outline" onClick={()=>replaceDialog.current?.close()}>Vazgeç</Button>
          <Button onClick={()=>{ replaceDialog.current?.close(); void generateDraft(true); }}>Taslağı yenile</Button>
        </div>
      </dialog>
      <div className="relative 2xl:sticky 2xl:top-0 z-20 rounded-xl border border-[var(--border)] bg-[var(--surface)]/95 p-3 shadow-sm backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap basis-full items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => (typeof window !== 'undefined' ? window.history.back() : undefined)}
            >
              <ChevronLeft className="h-4 w-4" />
              Geri
            </Button>
            <Input aria-label="Belge adı"
              value={documentTitle}
              onChange={(event) => {
                setDocumentTitle(event.target.value);
                setHasCustomTitle(true);
              }}
              className="max-w-md"
              placeholder="Belge adı"
            />
            <span
              className={cn(
                'inline-flex whitespace-nowrap shrink-0 rounded-full border px-2 py-1 text-xs font-medium',
                status.badgeClass,
              )}
            >
              {status.label}
            </span>
            <span className={cn('text-xs', hasUnsavedChanges ? 'text-amber-700' : 'text-[var(--secondary)]')}>
              {hasUnsavedChanges
                ? form.storage_preference === 'save_draft'
                  ? 'Kaydediliyor…'
                  : 'Kaydedilmedi'
                : formatSavedTime(lastSavedAt)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => persistWorkspace(false)}>
              <Save className="h-4 w-4" />
              Kaydet
            </Button>
            <Button variant="outline" size="sm" onClick={() => setStepIndex(5)}>
              <Eye className="h-4 w-4" />
              Önizle
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={busyExport || !displayedDraftText.trim()}
              onClick={() => void exportFile('pdf')}
            >
              <Download className="h-4 w-4" />
              PDF indir
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={busyExport || !displayedDraftText.trim()}
              onClick={() => void exportFile('udf')}
            >
              <Download className="h-4 w-4" />
              UDF indir
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={busyExport || !displayedDraftText.trim()}
              onClick={openPrintWindow}
            >
              <Printer className="h-4 w-4" />
              Yazdır
            </Button>
            <Button variant="outline" size="sm" onClick={shareDraft}>
              <Share2 className="h-4 w-4" />
              Paylaş
            </Button>

            <div className="relative">
              <Button variant="outline" size="sm" onClick={() => setIsMoreMenuOpen((previous) => !previous)}>
                <MoreHorizontal className="h-4 w-4" />
                Daha fazla
              </Button>
              {isMoreMenuOpen ? (
                <div className="absolute right-0 top-11 z-30 w-56 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1 shadow-lg">
                  <button
                    type="button"
                    className="block w-full rounded-lg p-3 text-left text-sm"
                    disabled={busyExport || !displayedDraftText.trim()}
                    onClick={() => {
                      setIsMoreMenuOpen(false);
                      void exportFile('docx');
                    }}
                  >
                    Word olarak indir
                  </button>
                  <button
                    type="button"
                    className="block w-full rounded-lg p-3 text-left text-sm"
                    onClick={() => {
                      setIsMoreMenuOpen(false);
                      downloadDraft();
                    }}
                  >
                    Metin olarak indir
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      {actionMessage && (
        <p role="status" className="rounded-xl border p-3 text-sm">
          {actionMessage}
        </p>
      )}
      {(outdated || previousText) && (
        <details className="rounded-xl border p-3 text-sm">
          <summary>Önceki metni görüntüle · Önizleme güncel formu kullanır</summary>
          <pre className="whitespace-pre-wrap">{outdated ? editableDraftText : previousText}</pre>
        </details>
      )}
      <div className="grid min-w-0 grid-cols-1 gap-4 pb-24 2xl:grid-cols-[220px_minmax(0,1fr)_290px]">
        <details open className="min-w-0 space-y-3">
          <summary className="cursor-pointer text-sm font-medium">Belge yapısı</summary>
          <Card>
            <CardContent className="space-y-3">
              <label className="space-y-1 text-xs">
                <span>Dilekçe Türü</span>
                <select
                  value={form.petition_type}
                  onChange={(event) => setField('petition_type', event.target.value)}
                  className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-xs"
                >
                  <option value="">Seçiniz</option>
                  {PETITION_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {displayType(type)}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 text-xs">
                <span>Başvuru Mercii</span>
                <Input
                  value={form.court_name}
                  onChange={(event) => setField('court_name', event.target.value)}
                  className="h-9 text-xs"
                  placeholder="Mahkeme veya kurum"
                />
              </label>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-[var(--secondary)]">Bölümler</p>
                <ul className="space-y-1">
                  {sectionStatuses.map((section) => (
                    <li key={section.id}>
                      <button
                        type="button"
                        onClick={() => setStepIndex(section.step)}
                        className="flex w-full items-center justify-between rounded-lg border border-[var(--border)] px-2 py-1.5 text-xs hover:bg-[color-mix(in_srgb,var(--surface),var(--primary)_8%)]"
                      >
                        <span>{section.label}</span>
                        {section.status === 'complete' ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        ) : section.status === 'warning' ? (
                          <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                        ) : (
                          <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-[var(--secondary)]">Mini kontrol listesi</p>
                <ul className="space-y-1">
                  {quickChecklist.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => setStepIndex(item.step)}
                        className="flex w-full items-center justify-between rounded-lg border border-[var(--border)] px-2 py-1.5 text-xs hover:bg-[color-mix(in_srgb,var(--surface),var(--primary)_8%)]"
                      >
                        <span>{item.label}</span>
                        {item.ok ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </CardContent>
          </Card>
        </details>

        <div className="order-first min-w-0 2xl:order-none">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileSignature className="h-5 w-5 text-[var(--primary)]" />
                Dilekçe Sihirbazı
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
                <div className="mb-2 flex items-center justify-between text-xs text-[var(--secondary)]">
                  <span>
                    Adım {stepIndex + 1} / {STEP_TITLES.length}
                  </span>
                  <span>{STEP_TITLES[stepIndex]}</span>
                </div>
                <div className="h-2 rounded-full bg-[color-mix(in_srgb,var(--surface),black_10%)]">
                  <div
                    className="h-2 rounded-full bg-[var(--primary)] transition-all"
                    style={{ width: `${stepProgress}%` }}
                  />
                </div>
                <div className="mt-3 grid gap-2 grid-cols-2 sm:grid-cols-3">
                  {STEP_TITLES.map((title, index) => (
                    <button
                      key={title}
                      type="button"
                      onClick={() => setStepIndex(index)}
                      className={cn(
                        'rounded-lg border px-2 py-1 text-left text-xs transition-colors',
                        index === stepIndex
                          ? 'border-[var(--primary)] bg-[color-mix(in_srgb,var(--surface),var(--primary)_12%)] text-[var(--primary)]'
                          : 'border-[var(--border)] text-[var(--secondary)] hover:bg-[color-mix(in_srgb,var(--surface),var(--primary)_8%)]',
                      )}
                    >
                      {index + 1}. {title}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                <div className="mb-1 inline-flex items-center gap-2 font-medium">
                  <ShieldAlert className="h-4 w-4" />
                  Hassas Bilgi Uyarısı
                </div>
                <p>
                  Zorunlu olmadıkça TCKN, tam adres, IBAN, telefon gibi hassas verileri girmeyin. Varsayılan
                  olarak otomatik kayıt kapalıdır. Kaydet düğmesi taslağı bu tarayıcıya yazar.
                </p>
              </div>

              {stepIndex === 0 ? (
                <div className="grid gap-3 md:grid-cols-2">
                  <label className="space-y-1 text-sm">
                    <span>Dilekçe Türü (zorunlu)</span>
                    <select
                      {...stepField(!form.petition_type, 'Dilekçe türü')}
                      value={form.petition_type}
                      onChange={(event) => setField('petition_type', event.target.value)}
                      className="h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
                    >
                      <option value="">Seçiniz</option>
                      {PETITION_TYPES.map((type) => (
                        <option key={type} value={type}>
                          {displayType(type)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1 text-sm">
                    <span>Konu (zorunlu)</span>
                    <Input {...stepField(!form.subject?.trim(), 'Konu')} required maxLength={300} value={form.subject ?? ''} placeholder="Örn. Alacak davası" onChange={(event) => setField('subject', event.target.value)} />
                  </label>
                  <label className="space-y-1 text-sm">
                    <span>Mahkeme Adı (zorunlu)</span>
                    <Input
                      {...stepField(form.court_name.trim().length < 5, 'Mahkeme')}
                      value={form.court_name}
                      onChange={(event) => setField('court_name', event.target.value)}
                      placeholder="Örn. 5. İş Mahkemesi"
                    />
                  </label>
                  <label className="space-y-1 text-sm">
                    <span>Tarih (zorunlu)</span>
                    <Input
                      type="date"
                      {...stepField(!form.date, 'Tarih')}
                      value={form.date}
                      onChange={(event) => setField('date', event.target.value)}
                    />
                  </label>
                  <label className="space-y-1 text-sm">
                    <span>Şehir (opsiyonel)</span>
                    <Input
                      value={form.city}
                      onChange={(event) => setField('city', event.target.value)}
                      placeholder="Örn. İstanbul"
                    />
                  </label>
                </div>
              ) : null}

              {stepIndex === 1 ? (
                <div className="space-y-3">
                  {form.parties.map((party, index) => (
                    <div
                      key={`party-${index}`}
                      className="grid gap-2 rounded-xl border border-[var(--border)] p-3 md:grid-cols-12"
                    >
                      <select aria-label={`${index + 1}. taraf rolü`}
                        value={party.role}
                        onChange={(event) =>
                          updateParty(index, { role: event.target.value as PetitionPartyRole })
                        }
                        className="h-11 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm md:col-span-3"
                      >
                        {ROLE_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                      <Input aria-label={`${index + 1}. taraf adı`}
                        {...stepField(
                          !party.name.trim(),
                          ...(CLAIMANT_ROLES.includes(party.role) ? ['Başvurucu'] : []),
                          ...(DEFENDANT_ROLES.includes(party.role) ? ['Karşı'] : []),
                        )}
                        className="md:col-span-4"
                        value={party.name}
                        onChange={(event) => updateParty(index, { name: event.target.value })}
                        placeholder="Örn. Ahmet Y."
                      />
                      <Input aria-label={`${index + 1}. taraf vekili`}
                        className="md:col-span-4"
                        value={party.representative ?? ''}
                        onChange={(event) => updateParty(index, { representative: event.target.value })}
                        placeholder="Vekil bilgisi (opsiyonel)"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        className="md:col-span-1"
                        onClick={() => removeParty(index)}
                        disabled={form.parties.length <= 1}
                      >
                        Sil
                      </Button>
                    </div>
                  ))}
                  <Button type="button" variant="outline" onClick={addParty}>
                    Taraf Ekle
                  </Button>
                </div>
              ) : null}

              {stepIndex === 2 ? (
                <div className="space-y-3">
                  <label className="space-y-1 text-sm">
                    <span>Olay Özeti (zorunlu)</span>
                    <Textarea
                      className="min-h-[180px]"
                      {...stepField(form.event_summary.trim().length < 100, 'Olay')}
                      value={form.event_summary}
                      onChange={(event) => setField('event_summary', event.target.value)}
                      placeholder="Örn. 12.01.2026 tarihinde ... Kronolojiyi net ve tarih sırasıyla yazın."
                    />
                  </label>
                  <div className="space-y-2">
                    <p className="text-sm font-medium">Kronoloji (isteğe bağlı)</p>
                    {form.chronology.map((item, index) => (
                      <div
                        key={`chronology-${index}`}
                        className="grid gap-2 rounded-xl border border-[var(--border)] p-3 md:grid-cols-12"
                      >
                        <Input aria-label={`${index + 1}. olay tarihi`}
                          className="md:col-span-3"
                          type="date"
                          value={item.date}
                          onChange={(event) => updateChronology(index, { date: event.target.value })}
                        />
                        <Input aria-label={`${index + 1}. olay`}
                          className="md:col-span-5"
                          value={item.event}
                          onChange={(event) => updateChronology(index, { event: event.target.value })}
                          placeholder="Olay"
                        />
                        <Input aria-label={`${index + 1}. olayın delili`}
                          className="md:col-span-3"
                          value={item.related_evidence ?? ''}
                          onChange={(event) =>
                            updateChronology(index, { related_evidence: event.target.value })
                          }
                          placeholder="İlgili delil"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          className="md:col-span-1"
                          onClick={() => removeChronologyItem(index)}
                          disabled={form.chronology.length <= 1}
                        >
                          Sil
                        </Button>
                      </div>
                    ))}
                    <Button type="button" variant="outline" onClick={addChronologyItem}>
                      Satır ekle
                    </Button>
                  </div>
                </div>
              ) : null}

              {stepIndex === 3 ? (
                <div className="space-y-3">
                  <p className="text-sm font-medium">Talepler (zorunlu)</p>
                  {form.requests.map((request, index) => (
                    <div key={`request-${index}`} className="flex gap-2">
                      <Input aria-label={`${index + 1}. talep`}
                        {...stepField(request.trim().length < 10, 'En az bir talep', 'Her talep')}
                        value={request}
                        onChange={(event) => updateStringList('requests', index, event.target.value)}
                        placeholder="Örn. Yargılama giderlerinin davalıya yükletilmesi"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => removeStringListItem('requests', index)}
                        disabled={form.requests.length <= 1}
                      >
                        Sil
                      </Button>
                    </div>
                  ))}
                  <Button type="button" variant="outline" onClick={() => addStringListItem('requests')}>
                    Talep Ekle
                  </Button>

                  <label className="space-y-1 text-sm">
                    <span>Hukuki Sebepler (opsiyonel)</span>
                    <Textarea
                      value={form.legal_reasons}
                      onChange={(event) => setField('legal_reasons', event.target.value)}
                      placeholder='Kullanıcı belirtmezse "İlgili mevzuat hükümleri" yazılır.'
                    />
                  </label>
                </div>
              ) : null}

              {stepIndex === 4 ? (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <p className="text-sm font-medium">Deliller</p>
                    {form.evidence.map((evidenceItem, index) => (
                      <div key={`evidence-${index}`} className="flex gap-2">
                        <Input aria-label={`${index + 1}. delil`}
                          value={evidenceItem}
                          onChange={(event) => updateStringList('evidence', index, event.target.value)}
                          placeholder="Örn. WhatsApp yazışması ekran görüntüsü"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => removeStringListItem('evidence', index)}
                          disabled={form.evidence.length <= 1}
                        >
                          Sil
                        </Button>
                      </div>
                    ))}
                    <Button type="button" variant="outline" onClick={() => addStringListItem('evidence')}>
                      Delil Ekle
                    </Button>
                  </div>

                  <div className="space-y-2">
                    <p className="text-sm font-medium">Ekler</p>
                    {form.attachments.map((attachment, index) => (
                      <div key={`attachment-${index}`} className="flex gap-2">
                        <Input aria-label={`${index + 1}. ek`}
                          value={attachment}
                          onChange={(event) => updateStringList('attachments', index, event.target.value)}
                          placeholder="Örn. Vekâletname sureti"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => removeStringListItem('attachments', index)}
                          disabled={form.attachments.length <= 1}
                        >
                          Sil
                        </Button>
                      </div>
                    ))}
                    <Button type="button" variant="outline" onClick={() => addStringListItem('attachments')}>
                      Ek Ekle
                    </Button>
                  </div>

                  <div className="grid gap-3 md:grid-cols-2">
                    <label className="space-y-1 text-sm">
                      <span>İmzalayan (opsiyonel)</span>
                      <Input
                        value={form.signer_name}
                        onChange={(event) => setField('signer_name', event.target.value)}
                        placeholder="Örn. Ahmet Y."
                      />
                    </label>
                    <label className="space-y-1 text-sm">
                      <span>Saklama Tercihi</span>
                      <select
                        value={form.storage_preference}
                        onChange={(event) =>
                          setField(
                            'storage_preference',
                            event.target.value as PetitionGenerateInput['storage_preference'],
                          )
                        }
                        className="h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
                      >
                        <option value="no_store">Otomatik kayıt kapalı</option>
                        <option value="save_draft">Taslağı bu cihazda otomatik kaydet</option>
                      </select>
                    </label>
                  </div>

                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={form.mask_sensitive_data}
                      onChange={(event) => setField('mask_sensitive_data', event.target.checked)}
                    />
                    Hassas verileri otomatik maskele
                  </label>

                  {owner === 'visitor' ? <a className="underline" href="/tools/hukuk-ai">Noblerai ile metin düzenle</a> : (<label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={form.use_ai_refinement}
                      onChange={(event) => setField('use_ai_refinement', event.target.checked)}
                    />
                    Yapay zekâ ile iyileştir. Metin dış hizmete iletilebilir. Gerçek kişi bilgisi girmeyin.
                  </label>)}
                </div>
              ) : null}

              {stepIndex === 5 ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Button onClick={() => void generateDraft()} disabled={isGenerating} className="gap-2">
                      <Sparkles className="h-4 w-4" />
                      {isGenerating ? 'Taslak hazırlanıyor...' : 'Taslağı oluştur veya yenile'}
                    </Button>
                    <Button
                      variant="outline"
                      onClick={copyDraft}
                      disabled={isCopying || !displayedDraftText.trim()}
                      className="gap-2"
                    >
                      <Copy className="h-4 w-4" />
                      Kopyala
                    </Button>
                    <Button
                      variant="outline"
                      onClick={downloadDraft}
                      disabled={!displayedDraftText.trim()}
                      className="gap-2"
                    >
                      <Download className="h-4 w-4" />
                      İndir
                    </Button>
                  </div>

                  <div className="space-y-1 text-sm">
                    <span>Önizleme ve Düzenleme</span>
                    <div className="max-w-full overflow-auto">
                      <EditorUnified
                        key={`petition-preview-editor-${editorMountKey}`}
                        documentId="petition-wizard-preview"
                        parentManaged
                        onParentSave={() => persistWorkspace(false)}
                        enableLegacyEvents={false}
                        layout="embedded"
                        initialContent={editorInitialContent}
                        onChange={({ text, json }) => {
                          updateDraft(text, json);
                        }}
                      />
                    </div>
                  </div>
                </div>
              ) : null}

              {stepErrors.length > 0 ? (
                <div role="alert" className="rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
                  <div className="mb-1 inline-flex items-center gap-2 font-medium">
                    <AlertTriangle className="h-4 w-4" />
                    Zorunlu Alan Uyarıları
                  </div>
                  <ul className="list-disc pl-5">
                    {stepErrors.map((error, index) => (
                      <li key={error} id={`step-error-${index}`}>{error}</li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {showMissing && <div className="grid gap-3 xl:grid-cols-2">
                <Card className="border-[var(--border)]">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">Eksik Bilgi Uyarıları</CardTitle>
                  </CardHeader>
                  <CardContent>
                    {combinedMissing.length === 0 ? (
                      <p className="inline-flex items-center gap-2 text-sm text-emerald-700">
                        <CheckCircle2 className="h-4 w-4" />
                        Kritik eksik alan bulunmuyor.
                      </p>
                    ) : (
                      <ul className="space-y-1 text-sm text-amber-800">
                        {combinedMissing.map((field) => (
                          <li key={field}>- {missingFieldLabel(field)}</li>
                        ))}
                      </ul>
                    )}
                  </CardContent>
                </Card>

                <Card className="border-[var(--border)]">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">Kontrol ve Risk Uyarıları</CardTitle>
                  </CardHeader>
                  <CardContent>
                    {combinedWarnings.length === 0 ? (
                      <p className="text-sm text-[var(--secondary)]">Uyarı bulunmuyor.</p>
                    ) : (
                      <ul className="space-y-1 text-sm text-[var(--text)]">
                        {combinedWarnings.map((warning) => (
                          <li key={warning}>- {warning}</li>
                        ))}
                      </ul>
                    )}
                  </CardContent>
                </Card>
              </div>}

              <div className="rounded-xl border border-[var(--border)] bg-[color-mix(in_srgb,var(--surface),var(--primary)_5%)] px-3 py-2 text-xs text-[var(--secondary)]">
                {(showMissing ? collectGuardrailWarnings(normalized) : [])
                  .slice(0, 1)
                  .map((item) => (
                    <p key={item}>{item}</p>
                  ))}
                <p>
                  Bu taslak hukuki danışmanlık değildir. Mahkemeye sunmadan önce manuel kontrol ve uzman
                  incelemesi önerilir.
                </p>
              </div>

              <div className="flex flex-wrap justify-between gap-2">
                <Button variant="outline" onClick={previousStep} disabled={stepIndex === 0}>
                  Geri
                </Button>
                <div className="flex gap-2">
                  <Button variant="outline" onClick={() => void generateDraft()} disabled={isGenerating}>
                    Hızlı Taslak
                  </Button>
                  <Button onClick={nextStep} disabled={(stepIndex === 2 && !normalized.event_summary) || stepIndex >= STEP_TITLES.length - 1}>
                    İleri
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        <details open className="min-w-0 space-y-3">
          <summary className="cursor-pointer text-sm font-medium">Yardımcı panel</summary>
          <Card>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap gap-2">
                {RIGHT_TABS.filter(t => owner !== "visitor" || t.id !== "assistant").map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setRightTab(tab.id)}
                    className={cn(
                      'rounded-md border px-1 py-1 text-[11px]',
                      rightTab === tab.id
                        ? 'border-[var(--primary)] bg-[color-mix(in_srgb,var(--surface),var(--primary)_10%)] text-[var(--primary)]'
                        : 'border-[var(--border)] text-[var(--secondary)] hover:bg-[color-mix(in_srgb,var(--surface),var(--primary)_7%)]',
                    )}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {rightTab === 'assistant' ? (
                <div className="space-y-2">
                  {ASSISTANT_ACTIONS.map((action) => (
                    <button
                      key={action.id}
                      type="button"
                      disabled={assistantBusyAction !== null}
                      className="flex w-full items-center justify-between rounded-lg border border-[var(--border)] px-3 py-2 text-left text-xs hover:bg-[color-mix(in_srgb,var(--surface),var(--primary)_8%)] disabled:cursor-not-allowed disabled:opacity-60"
                      onClick={() => {
                        void handleAssistantAction(action.id);
                      }}
                    >
                      <span>{action.buttonLabel}</span>
                      {assistantBusyAction === action.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : null}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="w-full rounded-lg border border-[var(--border)] px-3 py-2 text-left text-xs hover:bg-[color-mix(in_srgb,var(--surface),var(--primary)_8%)]"
                    onClick={() => {
                      void handleAssistantAction('show_missing');
                    }}
                  >
                    Eksikleri göster
                  </button>

                  {assistantResult ? (
                    <div className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2">
                      <p className="text-xs font-medium">{assistantResult.actionLabel}</p>
                      {assistantResult.mode === 'replace_requests' && assistantResult.requests ? (
                        <ul className="list-disc space-y-1 pl-4 text-xs">
                          {assistantResult.requests.map((request) => (
                            <li key={request}>{request}</li>
                          ))}
                        </ul>
                      ) : (
                        <Textarea aria-label="Asistan sonucu"
                          className="min-h-[120px] text-xs"
                          value={assistantResult.outputText ?? ''}
                          readOnly
                        />
                      )}
                      <div className="flex gap-1">
                        <Button size="sm" variant="outline" onClick={applyAssistantResult}>
                          Uygula
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setAssistantResult(null)}>
                          Reddet
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={async () => {
                            const textToCopy =
                              assistantResult.mode === 'replace_requests'
                                ? (assistantResult.requests ?? []).join('\n')
                                : (assistantResult.outputText ?? '');
                            if (!textToCopy) return;
                            try {
                              await navigator.clipboard.writeText(textToCopy);
                              setActionMessage('Asistan sonucu panoya kopyalandı.');
                            } catch {
                              setActionMessage('Asistan sonucu kopyalanamadı.');
                            }
                          }}
                        >
                          Kopyala
                        </Button>
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {rightTab === 'control' ? (
                <div className="space-y-2">
                  {!showMissing ? (
                    <p className="rounded-lg border border-[var(--border)] px-3 py-2 text-xs text-[var(--secondary)]">
                      Kontrol sonuçları “İleri” veya “Hızlı Taslak” sonrasında burada görünür.
                    </p>
                  ) : visibleMissing.length === 0 && visibleWarnings.length === 0 ? (
                    <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
                      Kontrol listesinde aktif hata yok.
                    </p>
                  ) : (
                    <>
                      {visibleMissing.map((field) => (
                        <div
                          key={`missing-${field}`}
                          className="rounded-lg border border-amber-200 bg-amber-50 p-2"
                        >
                          <p className="text-xs font-medium text-amber-800">
                            {missingFieldLabel(field)} eksik
                          </p>
                          <div className="mt-2 flex gap-1">
                            <Button size="sm" variant="outline" onClick={() => jumpToMissingField(field)}>
                              Git
                            </Button>
                            <Button size="sm" variant="outline" onClick={() => jumpToMissingField(field)}>
                              Düzelt
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                setIgnoredIssues((previous) => [...previous, `missing:${field}`])
                              }
                            >
                              Yoksay
                            </Button>
                          </div>
                        </div>
                      ))}
                      {visibleWarnings.map((warning) => (
                        <div
                          key={`warning-${warning}`}
                          className="rounded-lg border border-amber-200 bg-amber-50 p-2"
                        >
                          <p className="text-xs font-medium text-amber-700">{warning}</p>
                          <div className="mt-2 flex gap-1">
                            <Button size="sm" variant="outline" onClick={() => setStepIndex(5)}>
                              Git
                            </Button>
                            <Button size="sm" variant="outline" onClick={() => setStepIndex(5)}>
                              Düzelt
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                setIgnoredIssues((previous) => [...previous, `warning:${warning}`])
                              }
                            >
                              Yoksay
                            </Button>
                          </div>
                        </div>
                      ))}
                    </>
                  )}
                </div>
              ) : null}

              {rightTab === 'templates' ? (
                <div className="space-y-2">
                  {QUICK_TEMPLATES.map((template) => (
                    <button
                      key={template.label}
                      type="button"
                      className="w-full rounded-lg border border-[var(--border)] px-3 py-2 text-left text-xs hover:bg-[color-mix(in_srgb,var(--surface),var(--primary)_8%)]"
                      onClick={() => {
                        setField('petition_type', template.petitionType);
                        setStepIndex(0);
                        setActionMessage(`"${template.label}" şablonu seçildi.`);
                      }}
                    >
                      {template.label}
                    </button>
                  ))}
                </div>
              ) : null}

              {rightTab === 'resources' ? (
                <div className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3 text-xs">
                  <p>Sık kullanılan resmî ifadeler</p>
                  <p>Mevzuat parçası ekleme (yakında)</p>
                  <p>Emsal metin blokları (yakında)</p>
                  <p>Kullanıcı kayıtlı metinleri (yakında)</p>
                </div>
              ) : null}

              {rightTab === 'versions' ? (
                <div className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3 text-xs">
                  <p>Son kayıt: {formatSavedTime(lastSavedAt)}</p>
                  <Button variant="outline" size="sm" onClick={() => persistWorkspace(false)}>
                    Taslağı bu cihazda kaydet
                  </Button>
                  <p>Sürüm listesi ve geri yükleme henüz kullanılamıyor.</p>
                </div>
              ) : null}
            </CardContent>
          </Card>
        </details>
      </div>
    </section>
  );
}
