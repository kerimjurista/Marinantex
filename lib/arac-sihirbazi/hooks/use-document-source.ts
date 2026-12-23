import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { DocumentError, loadDocument, parseDocumentSource, type DocumentSource } from './documents';
import { toWizardError, type WizardError } from './errors';

type LoadState = { status: 'loading' } | { status: 'failed'; error: WizardError } | { status: 'none' };

/** Adresteki belge. Araç ızgarası ve sihirbaz aynı bağlantıyı okur. */
export function useDocumentLink(): { source: DocumentSource | 'invalid' | null; query: string } {
  const params = useSearchParams();
  return useMemo(() => {
    const source = params ? parseDocumentSource(params) : null;
    const query = source && source !== 'invalid' ? `?dosya=${encodeURIComponent(source.caseId)}&belge=${encodeURIComponent(source.documentId)}` : '';
    return { source, query };
  }, [params]);
}

/**
 * Bağlantıdaki belgeyi sayfa açılınca bir kez getirir ve sihirbaza verir.
 * onLoaded belge alınınca çağrılır; hata, boş ekran yerine gösterilmek üzere döner.
 */
export function useSourceDocument(source: DocumentSource | 'invalid' | null, onLoaded: (file: File) => void | Promise<void>) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<LoadState>(() =>
    source === null ? { status: 'none' } : source === 'invalid' ? { status: 'failed', error: { code: 'DOC_BAD_LINK' } } : { status: 'loading' },
  );

  useEffect(() => {
    if (source === null || source === 'invalid') return;
    const controller = new AbortController();
    loadDocument(source, controller.signal).then(
      (file) => {
        if (controller.signal.aborted) return;
        setState({ status: 'none' });
        void onLoaded(file);
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        setState({ status: 'failed', error: error instanceof DocumentError ? { code: error.code } : toWizardError(error) });
      },
    );
    return () => controller.abort();
    // Yalnızca açılışta ve "Yeniden dene"de çalışır; sihirbazın durumu değiştikçe belge yeniden indirilmez.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  return {
    state,
    /** Bozuk bağlantı yinelemeyle düzelmez. */
    retry: source === 'invalid' ? null : () => {
      setState({ status: 'loading' });
      setAttempt((value) => value + 1);
    },
    dismiss: () => setState({ status: 'none' }),
  };
}
