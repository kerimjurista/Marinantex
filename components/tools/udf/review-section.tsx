'use client';

import { useEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/react';
import { Loader2, X } from 'lucide-react';
import { applyFixes, listTextBlocks, type TextBlock } from '@/apps/web/lib/editor/proofing';
import { BotCheck } from '@/components/auth/bot-check';
import { Button } from '@/components/ui/button';
import { DAILY_EDITS } from '@/lib/hukuk-ai/limits';
import { OBJECT, hideDetails, restoreDetails, revealsDetails } from '@/lib/udf/ai-edit';
import { findQuote, parseReview, removal, reviewParts, type Finding, type Review } from '@/lib/udf/writing/review';
import { ConsentText, failureText, giveConsent, hasConsent, requestEdit, useChallenge } from './ai-request';

type Range = { from: number; to: number };
type State = { name: 'idle' } | { name: 'consent' | 'working'; text: string };

/** Belgenin yapay zekâ ile gözden geçirilmesi. Yalnız düğmeye basılınca metin gönderilir; belge, öneri kabul edilmeden değişmez. */
export function ReviewSection({ editor, blocks, owner, guest, onShow, onDone }: {
  editor: Editor;
  blocks: readonly TextBlock[];
  owner: string;
  guest: boolean;
  onShow: (place: Range) => void;
  onDone: (message: string) => void;
}) {
  const [state, setState] = useState<State>({ name: 'idle' });
  const [review, setReview] = useState<Review | null>(null);
  const [step, setStep] = useState(0);
  const [error, setError] = useState('');
  const [left, setLeft] = useState<number | null>(null);
  const [proof, setProof] = useState('');
  const [attempt, setAttempt] = useState(0);
  const challenge = useChallenge();
  const stopRef = useRef<AbortController | null>(null);
  useEffect(() => () => stopRef.current?.abort(), []);

  const parts = reviewParts(blocks.map((block) => block.text.replace(OBJECT, ' ')));
  const next = step < parts.length ? step : 0;
  const waiting = challenge === null || (challenge && !proof);

  async function send(text: string) {
    setError('');
    const { texts, values } = hideDetails([text]);
    const hidden = texts[0]!;
    if (revealsDetails(hidden)) {
      setState({ name: 'idle' });
      setError('Metindeki kişisel bilgiler güvenle gizlenemedi. Bu yüzden gönderilmedi.');
      return;
    }
    const stop = new AbortController();
    stopRef.current = stop;
    setState({ name: 'working', text });
    try {
      const payload = await requestEdit({ action: 'review', text: hidden }, proof, stop.signal);
      setLeft(payload.left);
      setReview(parseReview(restoreDetails(payload.answer, values), text));
      setStep(next + 1);
    } catch (cause) {
      if (!stop.signal.aborted) setError(failureText(cause));
    } finally {
      setState({ name: 'idle' });
      // Güvenlik kodu bir kez kullanılır.
      setProof('');
      setAttempt((value) => value + 1);
    }
  }

  function start() {
    const text = parts[next];
    if (!text) return;
    if (hasConsent(owner)) void send(text);
    else setState({ name: 'consent', text: hideDetails([text]).texts[0]! });
  }

  const drop = (finding: Finding) => setReview((value) => value && { ...value, findings: value.findings.filter((item) => item !== finding) });

  /** Belge bu arada değişmiş olabilir; yer her seferinde güncel metinde aranır. */
  function locate(quote: string, now: readonly TextBlock[]) {
    for (const block of now) {
      const from = findQuote(block.text, quote);
      if (from >= 0) return { block, from, to: from + quote.length };
    }
    return null;
  }

  function show(finding: Finding) {
    const found = locate(finding.quote, listTextBlocks(editor.state));
    if (found) onShow({ from: found.block.place(found.from, false), to: found.block.place(found.to, true) });
  }

  function accept(finding: Finding) {
    const found = locate(finding.quote, listTextBlocks(editor.state));
    if (!found || finding.replacement === null) return;
    const { from, to } = finding.replacement ? found : removal(found.block.text, found.from, found.to);
    if (applyFixes(editor, [{ from: found.block.place(from, false), to: found.block.place(to, true), replacement: finding.replacement }])) {
      drop(finding);
      onDone('Öneri belgeye işlendi. Ctrl+Z ile geri alabilirsiniz');
    }
  }

  const findings = review?.findings.filter((finding) => locate(finding.quote, blocks)) ?? [];
  const label = parts.length > 1 ? `Yapay zekâ ile incele (bölüm ${next + 1}/${parts.length})` : review ? 'Yeniden incele' : 'Yapay zekâ ile incele';

  return (
    <section aria-label="Yapay zekâ ile inceleme" className="space-y-2 border-t border-[var(--border)] pt-3">
      {error && (
        <p role="alert" className="text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
      {review && (
        <>
          {review.summary && (
            <div className="space-y-1">
              <h3 className="font-semibold">Metin ne anlatıyor?</h3>
              <p>{review.summary}</p>
            </div>
          )}
          <h3 className="font-semibold">
            Yapay zekânın gösterdiği yerler <span className="font-normal text-[var(--secondary)]">({findings.length})</span>
          </h3>
          {findings.length === 0 && <p role="status">Gösterilecek yer kalmadı.</p>}
          <ul className="space-y-2">
            {findings.map((finding) => (
              <li key={`${finding.title}:${finding.quote}`} className="space-y-1.5 rounded-md border border-[var(--border)] p-2">
                <div className="flex items-start gap-2">
                  <p className="min-w-0 flex-1 text-xs text-[var(--secondary)]">
                    <span className="font-medium text-[var(--text)]">{finding.title}.</span> {finding.why}
                  </p>
                  <button type="button" aria-label={`Yoksay: ${finding.quote.slice(0, 40)}`} title="Yoksay" onClick={() => drop(finding)}>
                    <X className="h-3.5 w-3.5" aria-hidden />
                  </button>
                </div>
                <button type="button" title="Belgede göster" className="!h-auto !min-h-0 w-full text-left text-xs underline decoration-dotted underline-offset-2" onClick={() => show(finding)}>
                  {finding.quote}
                </button>
                {finding.replacement !== null && (
                  <div className="flex items-end gap-2">
                    <p className="min-w-0 flex-1 text-xs font-medium">{finding.replacement ? `Öneri: ${finding.replacement}` : 'Öneri: Bu sözü çıkarın.'}</p>
                    {editor.isEditable && (
                      <button type="button" className="shrink-0 text-xs font-medium underline" aria-label={`Uygula: ${finding.replacement || 'sözü çıkar'}`} onClick={() => accept(finding)}>
                        Uygula
                      </button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
          <p className="text-xs leading-5 text-[var(--secondary)]">Yapay zekâ yanılabilir ve öneri anlamı değiştirebilir. Uygulamadan önce okuyun.</p>
        </>
      )}
      {state.name === 'working' ? (
        <div className="flex items-center gap-2" role="status">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          <span className="flex-1">Metin okunuyor, bir dakikayı bulabilir...</span>
          <Button size="sm" variant="outline" onClick={() => stopRef.current?.abort()}>
            Durdur
          </Button>
        </div>
      ) : state.name === 'consent' ? (
        <div className="space-y-2 text-xs">
          <ConsentText />
          <div className="max-h-40 overflow-y-auto whitespace-pre-wrap break-words rounded-md border border-[var(--border)] p-2">{state.text}</div>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" onClick={() => setState({ name: 'idle' })}>
              Vazgeç
            </Button>
            <Button
              size="sm"
              disabled={waiting}
              onClick={() => {
                giveConsent(owner);
                if (parts[next]) void send(parts[next]);
              }}
            >
              Kabul et ve gönder
            </Button>
          </div>
        </div>
      ) : (
        <Button size="sm" variant="outline" className="w-full" disabled={!parts.length || waiting} onClick={start}>
          {label}
        </Button>
      )}
      {challenge && state.name !== 'working' && (
        <>
          <BotCheck action="noblerai" cycle={attempt} onToken={setProof} />
          {waiting && <p className="text-xs">Yapay zekâ incelemesi için güvenlik kutusunu işaretleyin.</p>}
        </>
      )}
      <p className="text-xs leading-5 text-[var(--secondary)]">
        {left === null ? (guest ? 'Üye olmadan toplam üç Noblerai hakkınız var.' : `Günde ${DAILY_EDITS} düzeltme hakkınız var.`) : `Bugün kalan düzeltme hakkı: ${left}.`} Her inceleme birini kullanır. Metin yalnız düğmeye basarsanız gönderilir.
      </p>
    </section>
  );
}
