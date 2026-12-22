'use client';

import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react';
import { assertInputLimits, LIMITS } from '../engine/limits';
import { findPdfHeader, HEADER_SEARCH_BYTES } from '../engine/signature';
import type { ToolDefinition } from '../registry';
import type { ReadyFile, ToolModule } from '../tools/types';
import { getEngineClient } from '../worker/client';
import { toWizardError } from './errors';
import { outputFileName } from './file-name';
import { createWizardReducer, hasSignedFile, initialWizardState, isSelectionStep, type WizardFile, type WizardState } from './wizard-machine';

// Durum makinesinin React tarafı: dosya okuma, worker çağrıları, iptal ve bellek temizliği.
// Arayüz motoru doğrudan çağırmaz; tüm PDF işleri worker istemcisinden geçer (K3, K4).

export function readyFiles(files: readonly WizardFile[]): ReadyFile[] {
  return files.flatMap((file) =>
    file.status === 'ready' && file.info ? [{ id: file.id, name: file.name, size: file.size, info: file.info, file: file.file }] : [],
  );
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
  const urlRef = useRef<string | null>(null);
  const busyRef = useRef(false);
  const runCounter = useRef(0);
  const idCounter = useRef(0);
  const removedRef = useRef(new Set<string>());

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  // Sayfadan çıkılırsa süren işlem durdurulur, oluşturulan object URL serbest bırakılır.
  useEffect(
    () => () => {
      controllerRef.current?.abort();
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    },
    [],
  );

  // İşlem sürerken sekmeyi kapatmaya kalkışırsa tarayıcı onay ister.
  useEffect(() => {
    if (state.step !== 'processing') return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [state.step]);

  const checkFile = useCallback(async (entry: WizardFile) => {
    try {
      // Uzantıya güvenilmez: önce yalnızca ilk baytlar okunur, PDF değilse dosyanın tamamı hiç okunmaz.
      const head = new Uint8Array(await entry.file.slice(0, HEADER_SEARCH_BYTES + 8).arrayBuffer());
      if (findPdfHeader(head) < 0) {
        dispatch({ type: 'FILE_FAILED', id: entry.id, error: { code: 'NOT_A_PDF' } });
        return;
      }
      // Kullanıcı dosyayı bu arada kaldırdıysa tamamı okunmaz.
      if (removedRef.current.has(entry.id)) return;
      const bytes = new Uint8Array(await entry.file.arrayBuffer());
      const info = await getEngineClient().call('inspect', bytes, {});
      dispatch({ type: 'FILE_CHECKED', id: entry.id, info });
    } catch (error) {
      dispatch({ type: 'FILE_FAILED', id: entry.id, error: toWizardError(error) });
    }
  }, []);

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
          { ...LIMITS, maxFiles: Math.min(definition.maxFiles, LIMITS.maxFiles) },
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
    if (busyRef.current || current.step !== 'configuring') return;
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
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      urlRef.current = URL.createObjectURL(blob);
      dispatch({
        type: 'SUCCEED',
        runId,
        result: {
          fileName: outputFileName(output.operation, output.extension),
          url: urlRef.current,
          size: blob.size,
          pageCount: output.pageCount,
          before: {
            files: files.length,
            size: files.reduce((sum, file) => sum + file.size, 0),
            pageCount: files.reduce((sum, file) => sum + (file.info.pageCount ?? 0), 0),
          },
        },
      });
    } catch (error) {
      dispatch({ type: 'FAIL', runId, error: toWizardError(error) });
    } finally {
      busyRef.current = false;
      if (controllerRef.current === controller) controllerRef.current = null;
    }
  }, [tool]);

  const cancel = useCallback(() => controllerRef.current?.abort(), []);

  const reset = useCallback(() => {
    controllerRef.current?.abort();
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
    for (const file of stateRef.current.files) removedRef.current.add(file.id);
    dispatch({ type: 'RESET' });
  }, []);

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
    back: useCallback(() => dispatch({ type: 'BACK' }), []),
    setOptions: useCallback((options: O) => dispatch({ type: 'SET_OPTIONS', options }), []),
    setConsent: useCallback((value: boolean) => dispatch({ type: 'SET_CONSENT', value }), []),
    start,
    cancel,
    reset,
  };
}
