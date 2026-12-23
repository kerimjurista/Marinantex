'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { LineEdit, PageLine } from '../engine/editor-model';
import { getEngineClient } from '../worker/client';
import { describeError, toWizardError } from './errors';

// Düzenlenen sayfanın zemini. Sayfa belgeden bir kez ayrılır; yazı değişiklikleri bu küçük dosyaya GERÇEK
// motorla uygulanır ve sonucu gösterilir. Kullanıcı neyi görürse dosyada o olur.

interface PageSource {
  bytes: Uint8Array;
  lines: PageLine[];
  locked: boolean;
}

export interface EditorPage {
  /** Yazı değişiklikleri uygulanmış tek sayfalık PDF. */
  base: File | null;
  lines: readonly PageLine[];
  /** Sayfadaki yazılar değiştirilemiyor (okunamadı ya da güvenli değil). */
  locked: boolean;
  /** Zemine işlenmiş değişiklikler. */
  applied: readonly LineEdit[];
  status: 'loading' | 'updating' | 'ready' | 'failed';
  error: string | null;
}

const CACHE = 6;
const DELAY_MS = 300;
const NONE: readonly LineEdit[] = [];
const asFile = (bytes: Uint8Array) => new File([bytes as Uint8Array<ArrayBuffer>], 'sayfa.pdf', { type: 'application/pdf' });

export function useEditorPage(file: File | undefined, page: number, edits: readonly LineEdit[] = NONE, onRejected: (message: string, applied: readonly LineEdit[]) => void = () => {}): EditorPage {
  const cache = useRef(new Map<number, PageSource>());
  const [source, setSource] = useState<{ page: number; data: PageSource } | null>(null);
  const [state, setState] = useState<{ page: number; source: PageSource; base: File; applied: readonly LineEdit[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const rejected = useRef(onRejected);
  useEffect(() => {
    rejected.current = onRejected;
  }, [onRejected]);

  useEffect(() => {
    cache.current.clear();
  }, [file]);

  const load = useCallback(async (from: File, number: number, signal: AbortSignal): Promise<PageSource> => {
    const known = cache.current.get(number);
    if (known) return known;
    const client = getEngineClient();
    const { bytes } = await client.call('isolatePage', new Uint8Array(await from.arrayBuffer()), { page: number }, { signal });
    const { lines, locked } = await client.call('readPageLines', bytes, { page: 1 }, { signal });
    const data = { bytes, lines, locked };
    cache.current.set(number, data);
    if (cache.current.size > CACHE) cache.current.delete(cache.current.keys().next().value as number);
    return data;
  }, []);

  useEffect(() => {
    if (!file) return;
    const controller = new AbortController();
    setError(null);
    load(file, page, controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setSource({ page, data });
      },
      (cause) => {
        if (!controller.signal.aborted) setError(describeError(toWizardError(cause)));
      },
    );
    return () => controller.abort();
  }, [file, page, load]);

  const data = source?.page === page ? source.data : null;
  const shown = useRef(state);
  useEffect(() => {
    shown.current = state;
  }, [state]);
  useEffect(() => {
    if (!data) return;
    const known = shown.current?.source === data ? shown.current : null;
    if (known?.applied === edits) return;
    if (edits.length === 0) {
      setState({ page, source: data, base: asFile(data.bytes), applied: edits });
      return;
    }
    const controller = new AbortController();
    // Yazarken her harfte değil, durunca yeniden hazırlanır.
    const timer = setTimeout(
      () => {
        getEngineClient()
          .call('editPdf', [data.bytes], { pages: [{ page: 1, lines: [...edits], items: [] }] }, { signal: controller.signal })
          .then(
            ({ bytes }) => {
              if (!controller.signal.aborted) setState({ page, source: data, base: asFile(bytes), applied: edits });
            },
            (cause) => {
              if (!controller.signal.aborted) rejected.current(describeError(toWizardError(cause)), known?.applied ?? NONE);
            },
          );
      },
      known ? DELAY_MS : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [data, edits, page]);

  const current = state?.page === page ? state : null;
  return {
    base: current?.base ?? null,
    lines: data?.lines ?? [],
    locked: data?.locked ?? false,
    applied: current?.applied ?? NONE,
    status: error ? 'failed' : !current ? 'loading' : current.applied !== edits ? 'updating' : 'ready',
    error,
  };
}
