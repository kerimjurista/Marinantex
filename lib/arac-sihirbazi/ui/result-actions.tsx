'use client';

import { lazy, Suspense, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Route } from 'next';
import { FolderPlus, MessageSquareText, RotateCcw } from 'lucide-react';
import { useGuest } from '@/components/guest/context';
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

/** İndirmenin dışındaki eylemler: yeni işlem, Belgeler'e kaydetme, Noblerai'ye gönderme. Hiçbiri kullanıcı istemeden çalışmaz. */
export function ResultActions({ result, sourceCaseId, busy, onBusy, onNew }: { result: WizardResult; sourceCaseId: string | null; busy: boolean; onBusy: (busy: boolean) => void; onNew: () => void }) {
  const router = useRouter();
  const [saveOpen, setSaveOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  // Bürosuz hesabın sunucuda dosyası yoktur; kaydetme düğmesi hiç gösterilmez.
  const saveBlocked = useGuest() ? 'type' : saveBlocker(result);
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
    <div className="space-y-3">
      {saveOpen ? (
        <Suspense fallback={<p role="status" className={cn('text-sm', mutedText)}>{t.save.loadingCases}</p>}>
          <SaveForm result={result} sourceCaseId={sourceCaseId} onSaving={onBusy} onCancel={() => setSaveOpen(false)} />
        </Suspense>
      ) : null}
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-center">
        {saveOpen || saveBlocked === 'type' ? null : (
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
        <Button variant="outline" disabled={busy} onClick={onNew}>
          <RotateCcw className="mr-2 h-4 w-4" aria-hidden />
          {t.result.newRun}
        </Button>
      </div>
      <div className={cn('space-y-1 text-xs sm:text-center', mutedText)}>
        {saveBlocked === 'size' ? <p>{t.save.blocked.size}</p> : null}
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
