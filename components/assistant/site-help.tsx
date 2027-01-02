'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Route } from 'next';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight, Send } from 'lucide-react';
import { Logo } from '@/components/brand/Logo';
import { leavePage } from '@/lib/navigation-guard';
import { findHelp, firstHelp, type HelpItem } from '@/lib/site/help';

type Turn = { question: string; answers: HelpItem[] };

/** "Web sitem" ekranının yardımcısı. Yanıtlar kodda hazır durur; bulunamayan soru istenirse Noblerai'ye taşınır. */
export function SiteHelp({ active, onLeave, onAsk }: { active: boolean; onLeave: () => void; onAsk: (question: string) => void }) {
  const router = useRouter();
  const path = usePathname() ?? '';
  const params = useSearchParams();
  const place = path.replace(/^\/dashboard\/site\/?/, '').split('/')[0] || (params?.get('adim') ?? 'bilgiler').replace('bilgiler', params?.get('bolum') ?? 'kimlik');
  const [text, setText] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const last = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (active && window.innerWidth >= 768) input.current?.focus({ preventScroll: true });
  }, [active]);
  useEffect(() => {
    if (turns.length) last.current?.scrollIntoView({ block: 'start' });
  }, [turns]);

  const answer = (question: string, answers: HelpItem[]) => setTurns((list) => [...list.slice(-19), { question, answers }]);
  const send = (event: FormEvent) => {
    event.preventDefault();
    const question = text.trim();
    if (!question) return;
    setText('');
    answer(question, findHelp(question));
  };
  const visit = (href: string) => leavePage(() => {
    // Dar ekranda pencere sayfayı kaplar; gidilen yer görünsün.
    if (window.innerWidth < 768) onLeave();
    router.push(href as Route);
  });
  const chips = firstHelp(place).filter(({ q }) => turns.at(-1)?.question !== q);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain p-4 [overflow-wrap:anywhere]">
        <div className="flex items-start gap-3">
          <Logo alt="" iconOnly width={32} height={32} className="shrink-0" />
          <p className="text-sm">Web sitenizi hazırlarken takıldığınız yeri sorun. Yanıtlar hemen gelir, günlük Noblerai soru hakkınızdan düşmez.</p>
        </div>
        <div aria-live="polite" className="space-y-5 empty:hidden">
          {turns.map(({ question, answers }, at) => (
            <div key={at} ref={at === turns.length - 1 ? last : undefined} className="scroll-mt-3 space-y-3">
              <p className="ml-auto w-fit max-w-[85%] rounded-2xl bg-[var(--ink-accent,#1a4447)] px-3.5 py-2 text-sm text-white">{question}</p>
              {answers.map(({ id, q, a, go }) => (
                <div key={id} className="space-y-2 text-sm">
                  {(answers.length > 1 || q !== question) && <p className="font-semibold">{q}</p>}
                  <p>{a}</p>
                  {go && <button type="button" onClick={() => visit(go.href)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 font-medium hover:border-[var(--primary)]">{go.label}<ArrowRight size={15} aria-hidden /></button>}
                </div>
              ))}
              {!answers.length && (
                <div className="space-y-2 text-sm">
                  <p>Bunun hazır bir yanıtı yok. Başka sözcüklerle yazabilir veya hukukla ilgiliyse Noblerai’ye sorabilirsiniz.</p>
                  <button type="button" onClick={() => onAsk(question)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 font-medium hover:border-[var(--primary)]">Noblerai’ye taşı<ArrowRight size={15} aria-hidden /></button>
                </div>
              )}
            </div>
          ))}
        </div>
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-[var(--secondary)]">{turns.length ? 'Başka sorular' : 'Bu ekranda sık sorulanlar'}</p>
          {chips.map((item) => (
            <button key={item.id} type="button" onClick={() => answer(item.q, [item])} className="block min-h-10 w-full rounded-xl border border-[var(--border)] px-3 py-2 text-left text-sm hover:border-[var(--primary)]">{item.q}</button>
          ))}
        </div>
      </div>
      <form onSubmit={send} className="flex shrink-0 gap-2 border-t border-[var(--border)] p-3">
        <input ref={input} aria-label="Web siteniz hakkında sorunuz" value={text} maxLength={300} onChange={(event) => setText(event.target.value)} placeholder="Sorunuzu yazın" enterKeyHint="send" autoComplete="off"
          className="h-11 min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-base md:text-sm" />
        <button type="submit" aria-label="Sor" disabled={!text.trim()} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[var(--ink-accent,#1a4447)] text-white disabled:opacity-40"><Send size={17} aria-hidden /></button>
      </form>
    </div>
  );
}
