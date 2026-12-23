'use client';

import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react';
import { IMAGE_HEADER_BYTES, sniffImage } from '../engine/image-type';
import { sniffWord } from '../engine/document-type';
import type { PdfInspection } from '../engine/inspect';
import { activeLimits, assertInputLimits } from '../engine/limits';
import { findPdfHeader, HEADER_SEARCH_BYTES } from '../engine/signature';
import { PdfEngineError } from '../engine/types';
import type { ToolDefinition } from '../registry';
import type { ReadyFile, ToolModule } from '../tools/types';
import { getEngineClient } from '../worker/client';
import { toWizardError } from './errors';
import { suggestDocumentName } from './documents';
import { outputFileName } from './file-name';
import { useLeaveWarning } from './use-leave-warning';
import { canStart, createWizardReducer, hasSignedFile, initialWizardState, isSelectionStep, type WizardFile, type WizardState } from './wizard-machine';

// Durum makinesinin React tarafı: dosya okuma, worker çağrıları, iptal ve bellek temizliği.
// Arayüz motoru doğrudan çağırmaz; tüm PDF işleri worker istemcisinden geçer (K3, K4).

export function readyFiles(files: readonly WizardFile[]): ReadyFile[] {
  return files.flatMap((file) =>
    file.status === 'ready' && file.info ? [{ id: file.id, name: file.name, size: file.size, info: file.info, file: file.file }] : [],
  );
}

/** PDF'i ya da görseli açılabildiği kadarıyla kontrol eder; sorun varsa hata fırlatır. null: dosya bu arada kaldırıldı. */
async function inspectFile(file: File, accepts: ToolDefinition['accepts'], removed: () => boolean): Promise<PdfInspection | null> {
  // Uzantıya güvenilmez: önce yalnızca ilk baytlar okunur, tür yanlışsa dosyanın tamamı hiç okunmaz.
  const head = new Uint8Array(await file.slice(0, accepts === 'image' ? IMAGE_HEADER_BYTES : HEADER_SEARCH_BYTES + 8).arrayBuffer());
  if (accepts === 'image') {
    const type = sniffImage(head);
    if (type === 'heic') throw new PdfEngineError('UNSUPPORTED_IMAGE', { reason: 'heic' });
    if (!type) throw new PdfEngineError('UNSUPPORTED_IMAGE');
  } else if (accepts === 'word') {
    if (!sniffWord(head)) throw new PdfEngineError('UNSUPPORTED_DOCUMENT', { reason: 'notWord' });
  } else if (accepts === 'udf') {
    if (sniffWord(head) !== 'zip') throw new PdfEngineError('UNSUPPORTED_DOCUMENT', { reason: 'notUdf' });
  } else if (accepts === 'excel') {
    if (!['zip', 'ole'].includes(sniffWord(head) ?? '')) throw new PdfEngineError('UNSUPPORTED_DOCUMENT', { reason: 'notExcel' });
  } else if (accepts === 'pdf' && findPdfHeader(head) < 0) throw new PdfEngineError('NOT_A_PDF');
  // Kullanıcı dosyayı bu arada kaldırdıysa tamamı okunmaz.
  if (removed()) return null;
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (accepts === 'pdf') return getEngineClient().call('inspect', bytes, {});
  const other: PdfInspection = { pageCount: null, encrypted: false, hasSignature: false, hasTextLayer: false, pageSizes: [], pdfVersion: null, fileSize: file.size, metadata: {} };
  if (accepts === 'word') await getEngineClient().call('inspectWord', bytes, {});
  else if (accepts === 'excel') await getEngineClient().call('inspectExcel', bytes, {});
  else if (accepts === 'udf') await getEngineClient().call('inspectUdf', bytes, {});
  else if (accepts === 'text') await getEngineClient().call('inspectText', bytes, {});
  else return { ...other, image: await getEngineClient().call('inspectImage', bytes, {}) };
  return other;
}

class WizardAbort extends Error {
  readonly code = 'ABORTED';
}

export function useWizard<O>(definition: ToolDefinition, tool: ToolModule<O>) {
  const config = useMemo(
    () => ({ minFiles: definition.minFiles, maxFiles: definition.maxFiles, allowEncrypted: definition.allowEncrypted }),
    [definition.minFiles, definition.maxFiles, definition.allowEncrypted],
  );
  const reducer = useMemo(() => createWizardReducer<O>(config, tool.initialOptions), [config, tool.initialOptions]);
  const [state, dispatch] = useReducer(reducer, tool.initialOptions, initialWizardState<O>);

  const stateRef = useRef<WizardState<O>>(state);
  const controllerRef = useRef<AbortController | null>(null);
  const urlsRef = useRef<string[]>([]);
  const busyRef = useRef(false);
  const runCounter = useRef(0);
  const idCounter = useRef(0);
  const removedRef = useRef(new Set<string>());

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const releaseUrls = useCallback(() => {
    for (const url of urlsRef.current) URL.revokeObjectURL(url);
    urlsRef.current = [];
  }, []);

  // Sayfadan çıkılırsa süren işlem durdurulur, oluşturulan object URL'ler serbest bırakılır.
  useEffect(
    () => () => {
      controllerRef.current?.abort();
      tool.forget?.();
      releaseUrls();
    },
    [releaseUrls, tool],
  );

  // İşlem sürerken sekmeyi kapatmaya kalkışırsa tarayıcı onay ister.
  useLeaveWarning(state.step === 'processing');

  const checkFile = useCallback(async (entry: WizardFile) => {
    try {
      const info = await inspectFile(entry.file, definition.accepts, () => removedRef.current.has(entry.id));
      if (!info) return;
      dispatch({ type: 'FILE_CHECKED', id: entry.id, info });
    } catch (error) {
      dispatch({ type: 'FILE_FAILED', id: entry.id, error: toWizardError(error) });
    }
  }, [definition.accepts]);

  const addFiles = useCallback(
    async (list: FileList | readonly File[]) => {
      const current = stateRef.current;
      if (!isSelectionStep(current.step) || busyRef.current) return;
      const incoming = Array.from(list);
      if (incoming.length === 0) return;
      const kept = definition.maxFiles === 1 ? [] : current.files;
      try {
        assertInputLimits(
          [...kept, ...incoming].map((file) => ({ byteLength: file.size })),
          { ...activeLimits(), maxFiles: Math.min(definition.maxFiles, activeLimits().maxFiles) },
        );
      } catch (error) {
        dispatch({ type: 'SELECTION_ERROR', error: toWizardError(error) });
        return;
      }
      const entries: WizardFile[] = incoming.map((file) => ({
        id: `dosya-${++idCounter.current}`,
        file,
        name: file.name,
        size: file.size,
        status: 'checking',
      }));
      dispatch({ type: 'ADD_FILES', files: entries });
      // Sırayla: 20 büyük dosyanın hepsi aynı anda belleğe okunmasın.
      for (const entry of entries) await checkFile(entry);
    },
    [checkFile, definition.maxFiles],
  );

  const start = useCallback(async () => {
    const current = stateRef.current;
    if (busyRef.current || !canStart(current.step)) return;
    const files = readyFiles(current.files);
    if (tool.validate(current.options, files)) return;
    if (hasSignedFile(current.files) && !current.consent) return;

    busyRef.current = true;
    const runId = ++runCounter.current;
    const controller = new AbortController();
    controllerRef.current = controller;
    dispatch({ type: 'START', runId });

    try {
      let inputs: Uint8Array[] = [];
      for (const file of current.files) {
        if (controller.signal.aborted) throw new WizardAbort();
        inputs.push(new Uint8Array(await file.file.arrayBuffer()));
      }
      if (controller.signal.aborted) throw new WizardAbort();
      const output = await tool.run({
        files,
        inputs,
        options: current.options,
        client: getEngineClient(),
        call: {
          signal: controller.signal,
          onProgress: (progress) => dispatch({ type: 'PROGRESS', runId, progress }),
        },
      });
      inputs = [];
      if (controller.signal.aborted) throw new WizardAbort();
      // Çıktı Blob'a kopyalanır; büyük bayt dizisi bu fonksiyon bitince referanssız kalır.
      const blob = new Blob([output.bytes as Uint8Array<ArrayBuffer>], { type: output.mimeType });
      releaseUrls();
      const url = URL.createObjectURL(blob);
      const original = output.compareSize ? { fileName: files[0].name, url: URL.createObjectURL(files[0].file) } : null;
      urlsRef.current = original ? [url, original.url] : [url];
      const pageCounts = files.map((file) => file.info.pageCount);
      dispatch({
        type: 'SUCCEED',
        runId,
        result: {
          fileName: outputFileName(output.operation, output.extension),
          documentName: suggestDocumentName(files[0].name, output.operation),
          extension: output.extension,
          mimeType: output.mimeType,
          url,
          size: blob.size,
          pageCount: output.pageCount,
          notes: output.notes ?? [],
          text: output.text ?? null,
          original,
          before: {
            files: files.length,
            size: files.reduce((sum, file) => sum + file.size, 0),
            pageCount: pageCounts.reduce<number | null>((sum, count) => (sum === null || count === null ? null : sum + count), 0),
          },
        },
      });
    } catch (error) {
      dispatch({ type: 'FAIL', runId, error: toWizardError(error) });
    } finally {
      tool.forget?.();
      busyRef.current = false;
      if (controllerRef.current === controller) controllerRef.current = null;
    }
  }, [releaseUrls, tool]);

  const cancel = useCallback(() => controllerRef.current?.abort(), []);

  const reset = useCallback(() => {
    controllerRef.current?.abort();
    tool.forget?.();
    releaseUrls();
    for (const file of stateRef.current.files) removedRef.current.add(file.id);
    dispatch({ type: 'RESET' });
  }, [releaseUrls, tool]);

  return {
    state,
    config,
    ready: readyFiles(state.files),
    addFiles,
    removeFile: useCallback((id: string) => {
      removedRef.current.add(id);
      dispatch({ type: 'REMOVE_FILE', id });
    }, []),
    moveFile: useCallback((id: string, to: number) => dispatch({ type: 'MOVE_FILE', id, to }), []),
    clearSelectionError: useCallback(() => dispatch({ type: 'SELECTION_ERROR', error: null }), []),
    configure: useCallback(() => dispatch({ type: 'CONFIGURE' }), []),
    back: useCallback(() => {
      tool.forget?.();
      dispatch({ type: 'BACK' });
    }, [tool]),
    setOptions: useCallback((options: O) => dispatch({ type: 'SET_OPTIONS', options }), []),
    setConsent: useCallback((value: boolean) => dispatch({ type: 'SET_CONSENT', value }), []),
    start,
    cancel,
    reset,
  };
}
