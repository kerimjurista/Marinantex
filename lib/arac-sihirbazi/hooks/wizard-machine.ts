import type { PdfInspection } from '../engine/inspect';
import { activeLimits } from '../engine/limits';
import type { WizardError } from './errors';

// Sihirbazın tek durum makinesi: idle -> selecting -> configuring -> processing -> done | error.
// Saf reducer: React'e bağlı değildir, Node'da test edilir. Geçersiz geçişler sessizce yok sayılır;
// böylece çift tıklama, işlem sırasında dosya değiştirme ve geç gelen sonuçlar durumu bozamaz.

export type WizardStep = 'idle' | 'selecting' | 'configuring' | 'processing' | 'done' | 'error';

export interface WizardFile {
  id: string;
  /** Tarayıcının dosya tutamacı. Baytlar bellekte tutulmaz; gerektiğinde yeniden okunur. */
  file: File;
  name: string;
  size: number;
  status: 'checking' | 'ready' | 'invalid';
  info?: PdfInspection;
  error?: WizardError;
}

export interface WizardResult {
  fileName: string;
  /** Belgeler'e kaydederken önerilen ad, uzantısız: "sozlesme (birleştirilmiş)". */
  documentName: string;
  extension: string;
  mimeType: string;
  url: string;
  size: number;
  pageCount: number | null;
  notes: readonly string[];
  text: string | null;
  /** Dosya parolayla açılıyor. */
  locked?: boolean;
  /** Boyut küçültme işleminde orijinal dosyanın indirme bağlantısı; diğer araçlarda null. */
  original: { fileName: string; url: string } | null;
  /** Görselde ve parolalı PDF'te sayfa sayısı bilinmez (null). */
  before: { files: number; size: number; pageCount: number | null };
}

export interface WizardState<O> {
  step: WizardStep;
  files: WizardFile[];
  options: O;
  consent: boolean;
  progress: number;
  runId: number;
  result: WizardResult | null;
  error: WizardError | null;
  /** Dosya seçiminde oluşan (ör. sınır aşımı) ve dosyaya bağlı olmayan sorun. */
  selectionError: WizardError | null;
  cancelled: boolean;
}

export interface MachineConfig {
  minFiles: number;
  maxFiles: number;
  allowEncrypted: boolean;
}

export type WizardAction<O> =
  | { type: 'ADD_FILES'; files: WizardFile[] }
  | { type: 'FILE_CHECKED'; id: string; info: PdfInspection }
  | { type: 'FILE_FAILED'; id: string; error: WizardError }
  | { type: 'REMOVE_FILE'; id: string }
  | { type: 'MOVE_FILE'; id: string; to: number }
  | { type: 'SELECTION_ERROR'; error: WizardError | null }
  | { type: 'CONFIGURE' }
  | { type: 'BACK' }
  | { type: 'SET_OPTIONS'; options: O }
  | { type: 'SET_CONSENT'; value: boolean }
  | { type: 'START'; runId: number }
  | { type: 'PROGRESS'; runId: number; progress: number }
  | { type: 'SUCCEED'; runId: number; result: WizardResult }
  | { type: 'FAIL'; runId: number; error: WizardError }
  | { type: 'RESET' };

export function initialWizardState<O>(options: O): WizardState<O> {
  return {
    step: 'idle',
    files: [],
    options,
    consent: false,
    progress: 0,
    runId: 0,
    result: null,
    error: null,
    selectionError: null,
    cancelled: false,
  };
}

export const isSelectionStep = (step: WizardStep) => step === 'idle' || step === 'selecting';

export const canStart = (step: WizardStep) => step === 'configuring' || step === 'error';

export function hasSignedFile(files: readonly WizardFile[]): boolean {
  return files.some((file) => file.info?.hasSignature);
}

export function totalPages(files: readonly WizardFile[]): number {
  return files.reduce((sum, file) => sum + (file.info?.pageCount ?? 0), 0);
}

export type SelectionBlocker = 'checking' | 'invalid' | 'needMore' | 'tooManyPages';

/** "Devam" neden kapalı? null ise açık. */
export function selectionBlocker(state: WizardState<unknown>, config: MachineConfig): SelectionBlocker | null {
  if (state.files.some((file) => file.status === 'checking')) return 'checking';
  if (state.files.some((file) => file.status === 'invalid')) return 'invalid';
  if (state.files.length < config.minFiles) return 'needMore';
  // K11: sınır işlem başına. Motor da reddeder; kullanıcı işlemi başlatmadan öğrensin.
  if (totalPages(state.files) > activeLimits().maxPages) return 'tooManyPages';
  return null;
}

function updateFile<O>(state: WizardState<O>, id: string, patch: Partial<WizardFile>): WizardState<O> {
  if (!state.files.some((file) => file.id === id)) return state;
  return { ...state, files: state.files.map((file) => (file.id === id ? { ...file, ...patch } : file)) };
}

export function createWizardReducer<O>(config: MachineConfig, initialOptions: O) {
  return function reducer(state: WizardState<O>, action: WizardAction<O>): WizardState<O> {
    switch (action.type) {
      case 'ADD_FILES': {
        if (!isSelectionStep(state.step) || action.files.length === 0) return state;
        // Tek dosyalık araçta yeni seçim eskisinin yerine geçer.
        const files = config.maxFiles === 1 ? action.files.slice(-1) : [...state.files, ...action.files].slice(0, config.maxFiles);
        return { ...state, step: 'selecting', files, consent: false, selectionError: null, cancelled: false };
      }
      case 'FILE_CHECKED': {
        // Kontrol işlem başladıktan sonra gelirse yok sayılır.
        if (!isSelectionStep(state.step)) return state;
        const { info } = action;
        if (info.encrypted && !config.allowEncrypted) {
          return updateFile(state, action.id, { status: 'invalid', info, error: { code: 'ENCRYPTED' } });
        }
        return updateFile(state, action.id, { status: 'ready', info, error: undefined });
      }
      case 'FILE_FAILED':
        if (!isSelectionStep(state.step)) return state;
        return updateFile(state, action.id, { status: 'invalid', error: action.error });
      case 'REMOVE_FILE': {
        if (!isSelectionStep(state.step)) return state;
        const files = state.files.filter((file) => file.id !== action.id);
        return { ...state, files, step: files.length === 0 ? 'idle' : 'selecting', consent: false, selectionError: null };
      }
      case 'MOVE_FILE': {
        if (!isSelectionStep(state.step)) return state;
        const from = state.files.findIndex((file) => file.id === action.id);
        const to = Math.max(0, Math.min(state.files.length - 1, action.to));
        if (from < 0 || from === to) return state;
        const files = [...state.files];
        const [moved] = files.splice(from, 1);
        files.splice(to, 0, moved);
        return { ...state, files };
      }
      case 'SELECTION_ERROR':
        if (!isSelectionStep(state.step)) return state;
        return { ...state, selectionError: action.error };
      case 'CONFIGURE':
        if (state.step !== 'selecting' || selectionBlocker(state, config)) return state;
        return { ...state, step: 'configuring', error: null, cancelled: false };
      case 'BACK':
        if (state.step === 'configuring') return { ...state, step: 'selecting', cancelled: false };
        if (state.step === 'error') return { ...state, step: 'configuring', error: null };
        return state;
      case 'SET_OPTIONS':
        if (state.step !== 'configuring') return state;
        return { ...state, options: action.options, cancelled: false };
      case 'SET_CONSENT':
        if (state.step !== 'configuring') return state;
        return { ...state, consent: action.value };
      case 'START':
        // Çift tıklama: ikinci START 'processing' durumunda geldiği için yok sayılır. Hata ekranından aynı ayarlarla yeniden denenebilir.
        if (!canStart(state.step) || action.runId <= state.runId) return state;
        if (hasSignedFile(state.files) && !state.consent) return state;
        return { ...state, step: 'processing', runId: action.runId, progress: 0, error: null, cancelled: false };
      case 'PROGRESS': {
        if (state.step !== 'processing' || action.runId !== state.runId) return state;
        const progress = Math.max(state.progress, Math.min(100, Math.round(action.progress)));
        return progress === state.progress ? state : { ...state, progress };
      }
      case 'SUCCEED':
        if (state.step !== 'processing' || action.runId !== state.runId) return state;
        return { ...state, step: 'done', progress: 100, result: action.result };
      case 'FAIL':
        if (state.step !== 'processing' || action.runId !== state.runId) return state;
        if (action.error.code === 'ABORTED') return { ...state, step: 'configuring', progress: 0, cancelled: true };
        return { ...state, step: 'error', error: action.error };
      case 'RESET':
        return { ...initialWizardState(initialOptions), runId: state.runId };
      default:
        return state;
    }
  };
}
