'use client';

import { useEffect, useRef, useState } from 'react';
import { describeError, toWizardError } from '../hooks/errors';
import { messages } from '../messages';
import { StampStage } from './stamp-stage';
import { errorBox, infoBox, mutedText } from './styles';

const t = messages.options.live;
/** Kullanıcı ayarla oynarken her adımda değil, durunca yeniden hazırlanır. */
const DELAY_MS = 350;

export interface LiveResult {
  bytes: Uint8Array;
  pageCount: number;
  notes: string[];
}

/** İşlemin gerçek çıktısını ayar ekranında gösterir; ayar değişince yeniden üretir. */
export function LivePreview({ file, settings, build }: { file: File; settings: string; build: (input: Uint8Array, signal: AbortSignal) => Promise<LiveResult> }) {
  const [result, setResult] = useState<{ file: File; pageCount: number; notes: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [page, setPage] = useState(1);
  const latest = useRef(build);
  useEffect(() => {
    latest.current = build;
  }, [build]);

  useEffect(() => {
    const controller = new AbortController();
    setBusy(true);
    const timer = setTimeout(async () => {
      try {
        const output = await latest.current(new Uint8Array(await file.arrayBuffer()), controller.signal);
        if (controller.signal.aborted) return;
        setResult({ file: new File([output.bytes as Uint8Array<ArrayBuffer>], 'onizleme.pdf', { type: 'application/pdf' }), pageCount: output.pageCount, notes: output.notes });
        setPage((current) => Math.min(current, output.pageCount));
        setError(null);
      } catch (cause) {
        if (!controller.signal.aborted) setError(describeError(toWizardError(cause)));
      } finally {
        if (!controller.signal.aborted) setBusy(false);
      }
    }, DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [file, settings]);

  return (
    <div className="space-y-2">
      {error ? (
        <p role="alert" className={errorBox}>
          {error}
        </p>
      ) : null}
      {(error ? [] : (result?.notes ?? [])).map((note) => (
        <p key={note} className={infoBox}>
          {note}
        </p>
      ))}
      {!error && result ? <StampStage file={result.file} pageCount={result.pageCount} page={page} onPageChange={setPage}>{() => null}</StampStage> : null}
      <p role="status" className={`text-xs ${mutedText}`}>
        {error ? '' : busy ? t.updating : t.ready(result?.pageCount ?? 0)}
      </p>
    </div>
  );
}
