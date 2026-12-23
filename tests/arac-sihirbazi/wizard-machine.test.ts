import { describe, expect, it } from 'vitest';
import type { PdfInspection } from '@/lib/arac-sihirbazi/engine/inspect';
import {
  createWizardReducer,
  initialWizardState,
  selectionBlocker,
  type MachineConfig,
  type WizardAction,
  type WizardFile,
  type WizardResult,
  type WizardState,
} from '@/lib/arac-sihirbazi/hooks/wizard-machine';
import { extractTool, parseSelection } from '@/lib/arac-sihirbazi/tools/sayfa-cikar';
import { mergeTool } from '@/lib/arac-sihirbazi/tools/pdf-birlestir';
import type { ReadyFile } from '@/lib/arac-sihirbazi/tools/types';

type Options = { value: number };
const MULTI: MachineConfig = { minFiles: 2, maxFiles: 20, allowEncrypted: false };
const SINGLE: MachineConfig = { minFiles: 1, maxFiles: 1, allowEncrypted: false };

const info = (overrides: Partial<PdfInspection> = {}): PdfInspection => ({
  pageCount: 3,
  encrypted: false,
  hasSignature: false,
  hasTextLayer: true,
  pageSizes: [],
  pdfVersion: '1.7',
  fileSize: 10,
  metadata: {},
  ...overrides,
});

const file = (id: string): WizardFile => ({ id, file: {} as File, name: `${id}.pdf`, size: 10, status: 'checking' });
const result: WizardResult = { fileName: 'a.pdf', documentName: 'a (bölünmüş)', extension: 'pdf', mimeType: 'application/pdf', url: 'blob:x', size: 5, pageCount: 2, notes: [], text: null, original: null, before: { files: 2, size: 20, pageCount: 6 } };

function run(config: MachineConfig, actions: WizardAction<Options>[], from?: WizardState<Options>) {
  const reducer = createWizardReducer<Options>(config, { value: 0 });
  return actions.reduce(reducer, from ?? initialWizardState<Options>({ value: 0 }));
}

const configured = () =>
  run(MULTI, [
    { type: 'ADD_FILES', files: [file('a'), file('b')] },
    { type: 'FILE_CHECKED', id: 'a', info: info() },
    { type: 'FILE_CHECKED', id: 'b', info: info() },
    { type: 'CONFIGURE' },
  ]);

describe('sihirbaz durum makinesi', () => {
  it('mutlu yol: idle -> selecting -> configuring -> processing -> done', () => {
    let state = run(MULTI, [{ type: 'ADD_FILES', files: [file('a'), file('b')] }]);
    expect(state.step).toBe('selecting');
    expect(selectionBlocker(state, MULTI)).toBe('checking');
    state = configured();
    expect(state.step).toBe('configuring');
    state = run(MULTI, [{ type: 'START', runId: 1 }, { type: 'PROGRESS', runId: 1, progress: 40 }], state);
    expect(state).toMatchObject({ step: 'processing', progress: 40 });
    state = run(MULTI, [{ type: 'SUCCEED', runId: 1, result }], state);
    expect(state).toMatchObject({ step: 'done', progress: 100, result });
  });

  it('çift tıklama tek işlem başlatır; eski çalıştırmanın geç sonucu yok sayılır', () => {
    let state = run(MULTI, [{ type: 'START', runId: 1 }, { type: 'START', runId: 2 }], configured());
    expect(state.runId).toBe(1);
    state = run(MULTI, [{ type: 'SUCCEED', runId: 2, result }, { type: 'PROGRESS', runId: 2, progress: 90 }], state);
    expect(state).toMatchObject({ step: 'processing', progress: 0 });
    // İptal edilen 1. çalıştırmadan sonra başlayan 2. çalıştırmaya 1'in sonucu karışmaz.
    state = run(MULTI, [{ type: 'FAIL', runId: 1, error: { code: 'ABORTED' } }, { type: 'START', runId: 2 }, { type: 'SUCCEED', runId: 1, result }], state);
    expect(state).toMatchObject({ step: 'processing', runId: 2, result: null });
  });

  it('işlem sırasında dosya eklenemez, silinemez, sıralanamaz, seçenek değişmez', () => {
    const processing = run(MULTI, [{ type: 'START', runId: 1 }], configured());
    const after = run(
      MULTI,
      [
        { type: 'ADD_FILES', files: [file('c')] },
        { type: 'REMOVE_FILE', id: 'a' },
        { type: 'MOVE_FILE', id: 'b', to: 0 },
        { type: 'SET_OPTIONS', options: { value: 9 } },
        { type: 'BACK' },
        { type: 'CONFIGURE' },
      ],
      processing,
    );
    expect(after).toBe(processing);
  });

  it('iptal hata değildir: ayarlara döner ve bildirir; gerçek hata error adımına gider', () => {
    const processing = run(MULTI, [{ type: 'START', runId: 1 }], configured());
    expect(run(MULTI, [{ type: 'FAIL', runId: 1, error: { code: 'ABORTED' } }], processing)).toMatchObject({ step: 'configuring', cancelled: true });
    const failed = run(MULTI, [{ type: 'FAIL', runId: 1, error: { code: 'CORRUPT' } }], processing);
    expect(failed).toMatchObject({ step: 'error', error: { code: 'CORRUPT' } });
    expect(run(MULTI, [{ type: 'BACK' }], failed)).toMatchObject({ step: 'configuring', error: null });
    // Hata ekranındaki "Yeniden dene" aynı dosya ve ayarlarla başlar; eski çalıştırmanın geç sonucu karışmaz.
    const again = run(MULTI, [{ type: 'START', runId: 2 }], failed);
    expect(again).toMatchObject({ step: 'processing', error: null, progress: 0, runId: 2 });
    expect(again.files).toBe(failed.files);
    expect(run(MULTI, [{ type: 'SUCCEED', runId: 1, result }], again)).toBe(again);
  });

  it('devam: kontrol süren, hatalı ya da eksik dosyada kapalı', () => {
    const one = run(MULTI, [{ type: 'ADD_FILES', files: [file('a')] }, { type: 'FILE_CHECKED', id: 'a', info: info() }]);
    expect(selectionBlocker(one, MULTI)).toBe('needMore');
    expect(run(MULTI, [{ type: 'CONFIGURE' }], one).step).toBe('selecting');
    const bad = run(MULTI, [{ type: 'ADD_FILES', files: [file('b')] }, { type: 'FILE_FAILED', id: 'b', error: { code: 'NOT_A_PDF' } }], one);
    expect(selectionBlocker(bad, MULTI)).toBe('invalid');
    expect(run(MULTI, [{ type: 'REMOVE_FILE', id: 'b' }, { type: 'REMOVE_FILE', id: 'a' }], bad).step).toBe('idle');
  });

  it('toplam sayfa sınırı işlem başlamadan, seçim adımında yakalanır (K11)', () => {
    const big = (pageCount: number) =>
      run(MULTI, [
        { type: 'ADD_FILES', files: [file('a'), file('b')] },
        { type: 'FILE_CHECKED', id: 'a', info: info({ pageCount: 600 }) },
        { type: 'FILE_CHECKED', id: 'b', info: info({ pageCount }) },
      ]);
    expect(selectionBlocker(big(400), MULTI)).toBeNull();
    expect(selectionBlocker(big(401), MULTI)).toBe('tooManyPages');
    expect(run(MULTI, [{ type: 'CONFIGURE' }], big(401)).step).toBe('selecting');
  });

  it('parolalı dosya kullanılamaz (parola kaldırma aracı hariç)', () => {
    const state = run(SINGLE, [{ type: 'ADD_FILES', files: [file('a')] }, { type: 'FILE_CHECKED', id: 'a', info: info({ encrypted: true, pageCount: null }) }]);
    expect(state.files[0]).toMatchObject({ status: 'invalid', error: { code: 'ENCRYPTED' } });
    const allowed = run({ ...SINGLE, allowEncrypted: true }, [{ type: 'ADD_FILES', files: [file('a')] }, { type: 'FILE_CHECKED', id: 'a', info: info({ encrypted: true }) }]);
    expect(allowed.files[0].status).toBe('ready');
  });

  it('e-imzalı dosyada açık onay olmadan işlem başlamaz (K10)', () => {
    let state = run(SINGLE, [
      { type: 'ADD_FILES', files: [file('a')] },
      { type: 'FILE_CHECKED', id: 'a', info: info({ hasSignature: true }) },
      { type: 'CONFIGURE' },
      { type: 'START', runId: 1 },
    ]);
    expect(state.step).toBe('configuring');
    state = run(SINGLE, [{ type: 'SET_CONSENT', value: true }, { type: 'START', runId: 1 }], state);
    expect(state.step).toBe('processing');
  });

  it('tek dosyalık araçta yeni seçim eskisinin yerini alır; sıralama çalışır; RESET runId\'yi korur', () => {
    const single = run(SINGLE, [{ type: 'ADD_FILES', files: [file('a')] }, { type: 'ADD_FILES', files: [file('b')] }]);
    expect(single.files.map((f) => f.id)).toEqual(['b']);
    const moved = run(MULTI, [{ type: 'ADD_FILES', files: [file('a'), file('b'), file('c')] }, { type: 'MOVE_FILE', id: 'c', to: 0 }]);
    expect(moved.files.map((f) => f.id)).toEqual(['c', 'a', 'b']);
    const done = run(MULTI, [{ type: 'START', runId: 4 }, { type: 'SUCCEED', runId: 4, result }, { type: 'RESET' }], configured());
    expect(done).toMatchObject({ step: 'idle', files: [], runId: 4, result: null });
  });
});

describe('araç modülleri', () => {
  const ready = (pageCount: number): ReadyFile[] => [{ id: 'a', name: 'a.pdf', size: 1, info: info({ pageCount }), file: new File([], 'a.pdf') }];

  it('birleştir en az iki dosya ister', () => {
    expect(mergeTool.validate(mergeTool.initialOptions, ready(3))).not.toBeNull();
    expect(mergeTool.validate(mergeTool.initialOptions, [...ready(3), ...ready(2)])).toBeNull();
  });

  it('sayfa çıkar aralığı doğrular ve önizlemede vurgular', () => {
    expect(parseSelection('1-5, 8, 11-', ready(12)).pages).toEqual([1, 2, 3, 4, 5, 8, 11, 12]);
    expect(extractTool.validate({ pages: '' }, ready(12))).toContain('Sayfa numaralarını');
    expect(extractTool.validate({ pages: '13' }, ready(12))).toContain('12 sayfa');
    expect(extractTool.validate({ pages: '9-3' }, ready(12))).toContain('3-9');
    expect([...(extractTool.highlightPages?.({ pages: '2, 4' }, ready(5)) ?? [])]).toEqual([2, 4]);
    expect(extractTool.highlightPages?.({ pages: 'x' }, ready(5))).toBeNull();
  });
});
