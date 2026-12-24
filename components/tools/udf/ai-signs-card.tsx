'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Editor } from '@tiptap/react';
import { ScanSearch } from 'lucide-react';
import { showComment } from '@/apps/web/lib/editor/comment-mark';
import { listTextBlocks } from '@/apps/web/lib/editor/proofing';
import { clearHighlight, highlightText } from '@/apps/web/lib/editor/text-highlight';
import { AI_SIGNS, MIN_WORDS, findAiSigns, type AiLevel, type AiReport, type AiSignKind } from '@/lib/udf/ai-signs';
import { SideCard } from './side-card';

const LEVELS: Record<AiLevel, { title: string; text: string; bars: number }> = {
  certain: { title: 'Sohbet robotundan kalan söz var', text: 'Metnin en az bir bölümü bir yapay zekâ yanıtından kopyalanmış görünüyor. Belgeyi göndermeden bu yerleri temizleyin.', bars: 3 },
  strong: { title: 'Yapay zekâ izi güçlü', text: 'Bir bölümde birbirinden farklı işaretler sık sık geçiyor.', bars: 3 },
  some: { title: 'Bazı işaretler var', text: 'İnsan yazısında da görülebilecek kadar.', bars: 2 },
  none: { title: 'Belirgin iz yok', text: 'Sade yazılmış yapay zekâ metni de iz bırakmayabilir.', bars: 1 },
  short: { title: 'Metin değerlendirmek için kısa', text: `En az ${MIN_WORDS} sözcük gerekir.`, bars: 0 },
};
const SHOWN = 6;
type Place = { from: number; to: number; text: string };
type Result = AiReport & { places: Place[] };

type Range = { from: number; to: number };

function scan(editor: Editor, range: Range): Result {
  const blocks = listTextBlocks(editor.state, range);
  const report = findAiSigns(blocks.map((block) => block.text));
  return {
    ...report,
    places: report.signs.map(({ paragraph, from, to }) => {
      const block = blocks[paragraph]!;
      return { from: block.place(from, false), to: block.place(to, true), text: block.text.slice(from, to) };
    }),
  };
}

/** Yapay zekâ yazısında sık görülen işaretleri nedenleriyle listeler; hüküm vermez. Yalnız açıldığında seçili olan metne bakar. */
export function AiSignsCard({ editor, close }: { editor: Editor; close: () => void }) {
  /** Seçili bölüm; metin değiştikçe onunla kayar. */
  const range = useRef<Range | null>(null);
  range.current ??= { from: Math.min(...editor.state.selection.ranges.map(({ $from }) => $from.pos)), to: Math.max(...editor.state.selection.ranges.map(({ $to }) => $to.pos)) };
  const [result, setResult] = useState<Result>(() => scan(editor, range.current!));
  const [stale, setStale] = useState(false);
  const [wide, setWide] = useState<AiSignKind | null>(null);

  useEffect(() => {
    highlightText(editor, result.places);
  }, [editor, result]);
  useEffect(() => {
    const onChange = ({ transaction }: { transaction: { docChanged: boolean; mapping: { map: (pos: number, side?: number) => number } } }) => {
      if (!transaction.docChanged || !range.current) return;
      range.current = { from: transaction.mapping.map(range.current.from, -1), to: transaction.mapping.map(range.current.to, 1) };
      setStale(true);
    };
    editor.on('transaction', onChange);
    return () => {
      editor.off('transaction', onChange);
      clearHighlight(editor);
    };
  }, [editor]);

  const groups = useMemo(() => {
    const found = new Map<AiSignKind, Place[]>();
    result.signs.forEach(({ kind }, index) => found.set(kind, [...(found.get(kind) ?? []), result.places[index]!]));
    return [...found].sort(([a], [b]) => (b === 'leftover' ? 1 : 0) - (a === 'leftover' ? 1 : 0) || AI_SIGNS[b].weight - AI_SIGNS[a].weight);
  }, [result]);
  const level = LEVELS[result.level];

  function rescan() {
    setResult(scan(editor, range.current!));
    setStale(false);
  }

  return (
    <SideCard title="Yapay zekâ izi ara" icon={ScanSearch} close={close}>
      <div role="status" className="space-y-1 rounded-lg bg-[var(--muted)] p-3">
        <div className="flex items-center gap-2">
          <span aria-hidden className="flex gap-0.5">
            {[1, 2, 3].map((bar) => (
              <span key={bar} className={`h-3 w-3 rounded-sm ${bar > level.bars ? 'border border-[var(--border)]' : level.bars === 3 ? 'bg-red-600' : level.bars === 2 ? 'bg-amber-500' : 'bg-emerald-600'}`} />
            ))}
          </span>
          <strong>{level.title}</strong>
        </div>
        <p>{level.text}</p>
        <p className="text-xs text-[var(--secondary)]">
          Seçili metin: {result.words.toLocaleString('tr-TR')} sözcük, {result.signs.length} işaret
        </p>
      </div>
      {stale && (
        <p className="flex flex-wrap items-center gap-2">
          Metin değişti.
          <button type="button" className="underline" onClick={rescan}>
            Aynı bölümü yeniden tara
          </button>
        </p>
      )}
      {!stale &&
        groups.map(([kind, places]) => {
          const { title, why, advice } = AI_SIGNS[kind];
          const shown = wide === kind ? places : places.slice(0, SHOWN);
          return (
            <section key={kind} className="space-y-1.5 border-t border-[var(--border)] pt-3">
              <h3 className="font-semibold">
                {title} <span className="font-normal text-[var(--secondary)]">({places.length})</span>
              </h3>
              <p className="text-xs leading-5 text-[var(--secondary)]">
                {why} {advice}
              </p>
              <ul className="flex flex-wrap gap-1.5">
                {shown.map((place) => (
                  <li key={place.from} className="max-w-full">
                    <button type="button" title="Belgede göster" className="!h-auto max-w-full rounded-md border border-[var(--border)] px-2 py-1 text-left text-xs hover:bg-[var(--muted)]" onClick={() => showComment(editor, place)}>
                      {place.text.length > 90 ? `${place.text.slice(0, 90)}...` : place.text}
                    </button>
                  </li>
                ))}
                {places.length > shown.length && (
                  <li>
                    <button type="button" className="px-1 py-1 text-xs underline" onClick={() => setWide(kind)}>
                      {places.length - shown.length} yer daha
                    </button>
                  </li>
                )}
              </ul>
            </section>
          );
        })}
      <p className="border-t border-[var(--border)] pt-3 text-xs leading-5 text-[var(--secondary)]">
        Bu bir kanıt değildir. İnsan da bu sözleri kullanır; düzgün ve resmî yazılmış yapay zekâ metni ise çoğu kez fark edilmez. Tarama yapay zekâya sorulmadan, kurallarla yapılır: metin tarayıcınızdan çıkmaz, Noblerai hakkınız azalmaz.
      </p>
    </SideCard>
  );
}
