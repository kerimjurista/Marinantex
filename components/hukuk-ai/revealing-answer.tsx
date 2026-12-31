'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { pieceSizes, revealTime } from '@/lib/hukuk-ai/reveal';
import { AnswerCard } from './answer';

/** Sistem tercihi veya Ayarlar'daki "hareketi azalt" açıksa yanıt beklemeden gösterilir. */
export const stillMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.reduceMotion === 'true';

/** Denetimden geçmiş yanıtı kademeli açar. running kapalıysa (geçmiş sohbet) metnin tamamı hemen görünür. */
export function RevealingAnswer({ text, running, onStep, onDone }: { text: string; running: boolean; onStep: () => void; onDone: () => void }) {
  const total = useMemo(() => (running ? pieceSizes(text).reduce((sum, n) => sum + n, 0) : 0), [text, running]);
  const [shown, setShown] = useState(1);
  const box = useRef<HTMLDivElement>(null);
  const calls = useRef({ onStep, onDone });
  useEffect(() => { calls.current = { onStep, onDone }; });
  useEffect(() => {
    if (!running) return;
    const start = performance.now();
    const time = revealTime(text);
    const timer = setInterval(() => {
      const part = (performance.now() - start) / time;
      if (part >= 1) calls.current.onDone();
      else setShown(Math.max(1, Math.ceil(total * part)));
    }, 60);
    return () => clearInterval(timer);
  }, [running, text, total]);
  useEffect(() => calls.current.onStep(), [shown, running]);
  // Açılırken içerik ekran okuyucudan ve klavyeden gizlidir; bitince bir kez bildirilir.
  return <>
    <div ref={box} tabIndex={-1} className="hai-reveal" onClick={running ? onDone : undefined}>
      <div inert={running}><AnswerCard text={text} shown={running ? shown : undefined} /></div>
    </div>
    {running && <button type="button" className="hai-reveal-all" onClick={() => { box.current?.focus({ preventScroll: true }); onDone(); }}>Hemen göster</button>}
  </>;
}
