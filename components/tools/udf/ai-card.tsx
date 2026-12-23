'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Editor } from '@tiptap/react';
import { Loader2, PenTool, X } from 'lucide-react';
import { applyPassage, markPassage, releasePassage, textAround, type Passage } from '@/apps/web/lib/editor/passage';
import { compareWords } from '@/apps/web/lib/editor/review/compareDocuments';
import { BotCheck } from '@/components/auth/bot-check';
import { Button } from '@/components/ui/button';
import { DAILY_EDITS } from '@/lib/hukuk-ai/limits';
import {
  AI_ACTIONS,
  EDIT_ACTION_IDS,
  MAX_AROUND,
  MAX_PASSAGE,
  MAX_REQUEST,
  OBJECT,
  cleanAnswer,
  hideDetails,
  needsRequest,
  passageWarnings,
  restoreDetails,
  revealsDetails,
  type AiAction,
} from '@/lib/udf/ai-edit';

const consentKey = (owner: string) => `lexlieu:udf-ai-consent:${owner}`;

function hasConsent(owner: string): boolean {
  try {
    return window.localStorage.getItem(consentKey(owner)) === '1';
  } catch {
    return false;
  }
}

type Outgoing = { action: AiAction; text: string; around: string; request: string; values: Map<string, string> };
type View =
  | { name: 'choose' }
  | { name: 'request'; action: AiAction }
  | { name: 'consent'; outgoing: Outgoing }
  | { name: 'working'; outgoing: Outgoing }
  | { name: 'result'; outgoing: Outgoing; lines: string[]; warnings: string[] };

/** Metindeki görsel, sekme ve satır sonu işaretlerinin okunur karşılığı. */
const readable = (text: string) => text.replace(OBJECT, ' ▫ ');
/** Seçimin başındaki ve sonundaki boşluk yanıtta kaybolmasın. */
const keepEdges = (before: string, after: string) => `${/^\s*/.exec(before)![0]}${after.trim()}${/\s*$/.exec(before)![0]}`;

function Changes({ before, after }: { before: string; after: string }) {
  const { parts, similarity } = compareWords(before, after);
  // Baştan yazılmış cümlede sözcük sözcük fark okunmaz; eski ve yeni hâli alt alta gösterilir.
  const shown: typeof parts = similarity < 0.5 ? [{ type: 'removed', text: before }, { type: 'same', text: '\n' }, { type: 'added', text: after }] : parts;
  return (
    <p className="whitespace-pre-wrap break-words">
      {shown.map((part, index) => {
        const text = readable(part.text);
        if (part.type === 'added') return <ins key={index} className="mx-px rounded-sm bg-green-100 px-0.5 text-green-900 no-underline">{text}</ins>;
        if (part.type === 'removed') return <del key={index} className="mx-px rounded-sm bg-red-100 px-0.5 text-red-900">{text}</del>;
        return <span key={index}>{text}</span>;
      })}
    </p>
  );
}

/** Seçili metni Noblerai'ye düzelttirir. Belge, öneri kabul edilene kadar değişmez. */
export function AiCard({ editor, owner, start, guest, close, onDone }: {
  editor: Editor;
  owner: string;
  /** Sağ tık menüsünden seçilen işlem; yoksa liste gösterilir. */
  start: AiAction | null;
  guest: boolean;
  close: () => void;
  onDone: (message: string) => void;
}) {
  const [view, setView] = useState<View>({ name: 'choose' });
  const [passage, setPassage] = useState<Passage | null>(null);
  const [request, setRequest] = useState('');
  const [error, setError] = useState('');
  const [challenge, setChallenge] = useState(false);
  const [proof, setProof] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [left, setLeft] = useState<number | null>(null);
  const stopRef = useRef<AbortController | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const started = useRef(false);

  const send = useCallback(
    async (outgoing: Outgoing, token: string) => {
      const stop = new AbortController();
      stopRef.current = stop;
      setError('');
      setView({ name: 'working', outgoing });
      try {
        const response = await fetch('/api/hukuk-ai/edit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(token ? { 'x-turnstile-token': token } : {}) },
          body: JSON.stringify({ action: outgoing.action, text: outgoing.text, around: outgoing.around, request: outgoing.request }),
          signal: stop.signal,
        });
        const payload = (await response.json().catch(() => null)) as { answer?: string; left?: number; error?: string } | null;
        if (!response.ok || !payload?.answer) throw new Error(payload?.error ?? 'Yanıt alınamadı. Tekrar deneyin.');
        setLeft(payload.left ?? null);
        const adds = outgoing.action === 'add';
        const lines = cleanAnswer(restoreDetails(payload.answer, outgoing.values));
        if (!lines.length) throw new Error('Yanıt boş geldi. Tekrar deneyin.');
        const source = restoreDetails([outgoing.text, outgoing.request].join('\n'), outgoing.values);
        setView({ name: 'result', outgoing, lines, warnings: passageWarnings(source, lines.join('\n'), outgoing.values, adds) });
      } catch (cause) {
        if (stop.signal.aborted) return;
        setError(cause instanceof TypeError ? 'Bağlantı kurulamadı. İnternetinizi kontrol edip tekrar deneyin.' : cause instanceof Error ? cause.message : 'Yanıt alınamadı.');
        setView(needsRequest(outgoing.action) ? { name: 'request', action: outgoing.action } : { name: 'choose' });
      } finally {
        // Güvenlik kodu bir kez kullanılır.
        setProof('');
        setAttempt((value) => value + 1);
      }
    },
    [],
  );

  const prepare = useCallback(
    (action: AiAction, target: Passage, wish: string) => {
      setError('');
      const text = target.lines.map((line) => line.text.trim()).join('\n');
      if (!text && action !== 'add') {
        setError('Önce düzeltilecek metni seçin veya imleci dolu bir paragrafa getirin.');
        return;
      }
      if (text.length > MAX_PASSAGE) {
        setError(`Seçili metin ${MAX_PASSAGE.toLocaleString('tr-TR')} karakteri aşıyor. Daha kısa bir bölüm seçin.`);
        return;
      }
      const wide = action === 'add' || action === 'custom' || action === 'expand';
      const { texts, values } = hideDetails([text, wide ? textAround(editor, MAX_AROUND) : '', wish]);
      const [hiddenText = '', around = '', hiddenRequest = ''] = texts;
      if ([hiddenText, around, hiddenRequest].some(revealsDetails)) {
        setError('Bu bölümdeki kişisel bilgiler güvenle gizlenemedi. Daha küçük bir bölüm seçin.');
        return;
      }
      const outgoing = { action, text: hiddenText, around, request: hiddenRequest, values };
      if (hasConsent(owner)) void send(outgoing, proof);
      else setView({ name: 'consent', outgoing });
    },
    [editor, owner, proof, send],
  );

  const choose = useCallback(
    (action: AiAction, target: Passage | null) => {
      setError('');
      if (needsRequest(action)) setView({ name: 'request', action });
      else if (target) prepare(action, target, '');
    },
    [prepare],
  );

  useEffect(() => {
    const marked = markPassage(editor);
    setPassage(marked);
    fetch('/api/noblerai/challenge', { cache: 'no-store' })
      .then((response) => response.json())
      .then((data: { required?: boolean }) => data.required === true)
      .catch(() => false)
      .then((required) => {
        setChallenge(required);
        if (started.current) return;
        started.current = true;
        // Güvenlik kutusu gerekiyorsa istek, kutu işaretlenince yollanır.
        if (start && (!required || needsRequest(start))) choose(start, marked);
      });
    return () => {
      stopRef.current?.abort();
      releasePassage(editor);
    };
    // Kart bir kez açılır; işaretli bölüm sonradan seçim değişse de aynı kalır.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !window.document.querySelector('dialog[open], [role=menu]')) close();
    };
    window.document.addEventListener('keydown', onKey);
    return () => window.document.removeEventListener('keydown', onKey);
  }, [close]);

  useEffect(() => {
    if (view.name === 'result' || view.name === 'consent') cardRef.current?.querySelector<HTMLButtonElement>('[data-main]')?.focus();
  }, [view.name]);

  const waiting = challenge && !proof;
  const original = useMemo(() => passage?.lines.map((line) => line.text).join('\n') ?? '', [passage]);

  function accept() {
    if (view.name !== 'result' || !passage) return;
    const below = view.outgoing.action === 'add';
    const same = view.lines.length === passage.lines.length;
    const lines = below || !same ? view.lines : view.lines.map((line, index) => keepEdges(passage.lines[index]!.text, line));
    if (applyPassage(editor, passage, lines, below)) {
      editor.commands.focus();
      onDone(below ? 'Noblerai’nin yazdığı metin eklendi. Ctrl+Z ile geri alabilirsiniz' : 'Öneri belgeye işlendi. Ctrl+Z ile geri alabilirsiniz');
    } else setError('Bu bölüm bu arada değişmiş. Kartı kapatıp metni yeniden seçin.');
  }

  const sent = (outgoing: Outgoing) => (
    <div className="max-h-40 space-y-2 overflow-y-auto whitespace-pre-wrap break-words rounded-md border border-[var(--border)] p-2 text-xs">
      {outgoing.text && <p>{outgoing.text}</p>}
      {outgoing.request && <p>İsteğiniz: {outgoing.request}</p>}
      {outgoing.around && <p className="text-[var(--secondary)]">Çevresindeki metin: {outgoing.around}</p>}
    </div>
  );

  return (
    <div
      ref={cardRef}
      role="dialog"
      aria-label="Noblerai ile düzelt"
      className="fixed bottom-10 right-4 z-[200] flex max-h-[min(34rem,calc(100dvh-8rem))] w-[min(27rem,calc(100vw-2rem))] flex-col rounded-xl border border-[var(--border)] bg-[var(--surface)] text-sm text-[var(--text)] shadow-[0_12px_40px_rgba(15,23,42,0.28)]"
    >
      <header className="flex items-center gap-2 border-b border-[var(--border)] px-4 py-2.5">
        <PenTool className="h-4 w-4 shrink-0" aria-hidden />
        <h2 className="min-w-0 flex-1 truncate font-semibold">
          {view.name === 'choose' ? 'Noblerai ile düzelt' : AI_ACTIONS[view.name === 'request' ? view.action : view.outgoing.action].label.replace('...', '')}
        </h2>
        <button type="button" aria-label="Noblerai kartını kapat" onClick={close}>
          <X className="h-4 w-4" />
        </button>
      </header>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
        {error && (
          <p role="alert" className="text-red-700 dark:text-red-400">
            {error}
          </p>
        )}
        {view.name === 'choose' && (
          <>
            {original.trim() ? <p className="line-clamp-3 border-l-2 border-[var(--border)] pl-2 text-xs text-[var(--secondary)]">{readable(original)}</p> : <p>İmlecin olduğu yer boş. “Bilgi ekle” ile yeni metin yazdırabilirsiniz.</p>}
            <ul className="-mx-2">
              {EDIT_ACTION_IDS.map((action) => (
                <li key={action}>
                  <button
                    type="button"
                    disabled={!passage || (waiting && !needsRequest(action)) || (action !== 'add' && !original.trim())}
                    onClick={() => choose(action, passage)}
                    className="w-full rounded-md px-2 py-2 text-left hover:bg-[color-mix(in_srgb,var(--text)_7%,transparent)] disabled:opacity-45"
                  >
                    {AI_ACTIONS[action].label}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        {view.name === 'request' && (
          <form
            id="udf-ai-request"
            className="space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (passage && request.trim()) prepare(view.action, passage, request.trim());
            }}
          >
            <label className="block space-y-1">
              <span>{view.action === 'add' ? 'Hangi bilgi eklensin?' : 'Bu metin nasıl değişsin?'}</span>
              <textarea
                autoFocus
                rows={4}
                maxLength={MAX_REQUEST}
                value={request}
                placeholder={view.action === 'add' ? 'Örnek: Kira bedelinin üç aydır ödenmediğini ve ihtar çekildiğini yaz.' : 'Örnek: İkinci cümleyi çıkar, geri kalanını tek paragraf yap.'}
                className="w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
                onChange={(event) => setRequest(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) event.currentTarget.form?.requestSubmit();
                }}
              />
            </label>
            {view.action === 'add' && <p className="text-xs text-[var(--secondary)]">Yeni metin, seçili bölümün altına ayrı paragraf olarak eklenir.</p>}
          </form>
        )}
        {view.name === 'consent' && (
          <>
            <p>
              Aşağıdaki metin dış yapay zekâ hizmetinde (Cloudflare Workers AI) işlenir. Cloudflare, bu metni model eğitiminde kullanmadığını ve işlem bitince saklamadığını belirtiyor. <strong>Metin yine de yurt dışındaki sunuculara gidebilir.</strong>
            </p>
            <p>
              Ad soyad, kimlik, telefon, IBAN ve dosya numaraları etiketle gizlenir, asılları bu tarayıcıda kalır. Tek başına yazılmış adlar ve olayın ayrıntıları gizlenmez. Göndermeden önce okuyun.
            </p>
            {sent(view.outgoing)}
          </>
        )}
        {view.name === 'working' && (
          <p role="status" className="flex items-center gap-2 py-4">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            Noblerai metni hazırlıyor...
          </p>
        )}
        {view.name === 'result' && (
          <>
            <div role="status" className="space-y-2 rounded-md border border-slate-200 bg-white p-3 text-black">
              {view.outgoing.action === 'add' || view.lines.length !== passage?.lines.length ? (
                view.lines.map((line, index) => (
                  <p key={index} className="whitespace-pre-wrap break-words">
                    {readable(line)}
                  </p>
                ))
              ) : view.lines.every((line, index) => line === passage.lines[index]!.text.trim()) ? (
                <p>Değiştirilecek bir yer bulunmadı.</p>
              ) : (
                view.lines.map((line, index) => <Changes key={index} before={passage.lines[index]!.text.trim()} after={line} />)
              )}
            </div>
            {view.warnings.length > 0 && (
              <ul className="list-disc rounded-md bg-amber-50 py-2 pl-7 pr-3 text-xs text-amber-900">
                {view.warnings.map((warning) => (
                  <li key={warning}>{readable(warning)}</li>
                ))}
              </ul>
            )}
            <p className="text-xs text-[var(--secondary)]">Yapay zekâ yanılabilir. Kabul etmeden önce okuyun.</p>
            <details className="text-xs">
              <summary className="cursor-pointer">Gönderilen metni göster</summary>
              <div className="mt-2">{sent(view.outgoing)}</div>
            </details>
          </>
        )}
        {challenge && view.name !== 'working' && (
          <>
            <BotCheck action="noblerai" cycle={attempt} onToken={setProof} />
            {waiting && <p className="text-xs">Devam etmek için güvenlik kutusunu işaretleyin.</p>}
          </>
        )}
        {left !== null && view.name === 'result' && <p className="text-xs text-[var(--secondary)]">Bugün kalan düzeltme hakkı: {left}</p>}
        {view.name !== 'working' && view.name !== 'result' && (
          <p className="text-xs text-[var(--secondary)]">
            {guest ? 'Üye olmadan toplam üç Noblerai hakkınız var.' : `Günde ${DAILY_EDITS} düzeltme hakkınız var, Noblerai sorularınızdan düşmez.`} Her öneri birini kullanır.
          </p>
        )}
      </div>

      {view.name !== 'choose' && (
        <footer className="flex flex-wrap justify-end gap-2 border-t border-[var(--border)] px-4 py-2.5">
          {view.name === 'request' && (
            <>
              <Button size="sm" variant="outline" onClick={() => setView({ name: 'choose' })}>
                Geri
              </Button>
              <Button size="sm" type="submit" form="udf-ai-request" disabled={!passage || !request.trim() || waiting}>
                Yazdır
              </Button>
            </>
          )}
          {view.name === 'consent' && (
            <>
              <Button size="sm" variant="outline" onClick={close}>
                Vazgeç
              </Button>
              <Button
                size="sm"
                data-main
                disabled={waiting}
                onClick={() => {
                  try {
                    window.localStorage.setItem(consentKey(owner), '1');
                  } catch {
                    // Kaydedilemezse bir sonraki sefer yeniden sorulur.
                  }
                  void send(view.outgoing, proof);
                }}
              >
                Kabul et ve gönder
              </Button>
            </>
          )}
          {view.name === 'working' && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                stopRef.current?.abort();
                setView(needsRequest(view.outgoing.action) ? { name: 'request', action: view.outgoing.action } : { name: 'choose' });
              }}
            >
              Durdur
            </Button>
          )}
          {view.name === 'result' && (
            <>
              <Button size="sm" variant="outline" disabled={waiting} onClick={() => void send(view.outgoing, proof)}>
                Yeniden dene
              </Button>
              <Button size="sm" variant="outline" onClick={close}>
                Reddet
              </Button>
              <Button size="sm" data-main onClick={accept}>
                Kabul et
              </Button>
            </>
          )}
        </footer>
      )}
    </div>
  );
}
