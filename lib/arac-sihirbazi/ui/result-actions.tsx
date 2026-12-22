'use client';

import { lazy, Suspense, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Route } from 'next';
import { FolderPlus, MessageSquareText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { saveBlocker } from '../hooks/documents';
import type { WizardResult } from '../hooks/wizard-machine';
import { messages } from '../messages';
import { nobleraiBlocker, offerNobleraiFile } from '../noblerai-handoff';
import { errorBox, mutedText } from './styles';

// Dosya listesi ve depolama istemcisi yalnızca kullanıcı kaydetmek isteyince yüklenir.
const SaveForm = lazy(() => import('./save-form'));
const t = messages.wizard;

/** Sonucu uygulamanın geri kalanına taşıyan iki isteğe bağlı eylem. İkisi de kullanıcı istemeden çalışmaz. */
export function ResultActions({ result, sourceCaseId, busy, onBusy }: { result: WizardResult; sourceCaseId: string | null; busy: boolean; onBusy: (busy: boolean) => void }) {
  const router = useRouter();
  const [saveOpen, setSaveOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const saveBlocked = saveBlocker(result);
  const aiBlocked = nobleraiBlocker(result);

  async function sendToNoblerai() {
    setFailed(false);
    onBusy(true);
    try {
      const blob = await (await fetch(result.url)).blob();
      offerNobleraiFile(new File([blob], result.fileName, { type: result.mimeType }));
      router.push('/tools/hukuk-ai' as Route);
    } catch {
      setFailed(true);
      onBusy(false);
    }
  }

  return (
    <div className="space-y-3 border-t border-[var(--main-border,var(--border))] pt-5">
      {saveOpen ? (
        <Suspense fallback={<p role="status" className={cn('text-sm', mutedText)}>{t.save.loadingCases}</p>}>
          <SaveForm result={result} sourceCaseId={sourceCaseId} onSaving={onBusy} onCancel={() => setSaveOpen(false)} />
        </Suspense>
      ) : null}
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {saveOpen ? null : (
          <Button variant="outline" disabled={saveBlocked !== null || busy} onClick={() => setSaveOpen(true)}>
            <FolderPlus className="mr-2 h-4 w-4" aria-hidden />
            {t.result.saveToDocuments}
          </Button>
        )}
        {aiBlocked !== 'type' ? (
          <Button variant="outline" disabled={aiBlocked !== null || busy} onClick={() => void sendToNoblerai()}>
            <MessageSquareText className="mr-2 h-4 w-4" aria-hidden />
            {t.noblerai.send}
          </Button>
        ) : null}
      </div>
      <div className={cn('space-y-1 text-xs', mutedText)}>
        {saveBlocked ? <p>{t.save.blocked[saveBlocked]}</p> : null}
        {aiBlocked === null ? <p>{t.noblerai.hint}</p> : aiBlocked !== 'type' ? <p>{t.noblerai.blocked[aiBlocked]}</p> : null}
      </div>
      {failed ? (
        <p role="alert" className={errorBox}>
          {t.noblerai.failed}
        </p>
      ) : null}
    </div>
  );
}
