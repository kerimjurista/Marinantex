'use client';

import { useEffect, useState, type ReactNode } from 'react';
import type { Editor } from '@tiptap/react';
import { SpellCheck } from 'lucide-react';
import { applyFixes, listProofBlocks, type ProofBlock } from '@/apps/web/lib/editor/proofing';
import { Button } from '@/components/ui/button';
import { SideCard } from './side-card';

const MANY = 60;
type Fix = ProofBlock['issues'][number];
const keyOf = (fix: Fix) => `${fix.from}:${fix.kind}:${fix.text}`;
const readable = (text: string) => text.replace(/[\uE000-\uF8FF\uFFFC]+/g, ' ▫ ');
/** Boşluk değişikliği gözle görülsün. */
const visible = (text: string) => readable(text).replace(/ /g, text.trim() ? ' ' : '␣');

/** Paragraftaki bütün düzeltmeler tek yerde: eskisi üstü çizili, yenisi yanında. Yapay zekâ kullanılmaz. */
export function FixesCard({ editor, startAll, on, turnOn, askAi, close, onDone }: {
  editor: Editor;
  /** Bütün belgeyle açılır. */
  startAll: boolean;
  /** Yazım denetimi açık. */
  on: boolean;
  turnOn: () => void;
  askAi: () => void;
  close: () => void;
  onDone: (message: string) => void;
}) {
  const [, refresh] = useState(0);
  const [all, setAll] = useState(startAll);
  const [refused, setRefused] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    const update = ({ transaction }: { transaction: { docChanged: boolean } }) => {
      // Yazı kayınca geri çevrilen değişikliklerin yeri artık tutmaz.
      if (transaction.docChanged) setRefused(new Set());
      refresh((value) => value + 1);
    };
    editor.on('transaction', update);
    return () => void editor.off('transaction', update);
  }, [editor]);

  const blocks = listProofBlocks(editor.state, all);
  const waiting = blocks.some((block) => block.waiting);
  const fixes = blocks.flatMap((block) => block.issues.filter((issue) => issue.suggestions.length));
  const unsolved = blocks.reduce((sum, block) => sum + block.issues.length, 0) - fixes.length;
  const chosen = fixes.filter((fix) => !refused.has(keyOf(fix)));
  const changed = blocks.filter((block) => block.issues.some((issue) => issue.suggestions.length));
  const shown = (all || blocks.length > MANY ? changed : blocks).slice(0, MANY);

  function toggle(fix: Fix) {
    const next = new Set(refused);
    if (!next.delete(keyOf(fix))) next.add(keyOf(fix));
    setRefused(next);
  }

  function accept() {
    if (applyFixes(editor, chosen.map(({ from, to, suggestions }) => ({ from, to, replacement: suggestions[0]! })))) {
      editor.view.focus();
      onDone(`${chosen.length} değişiklik yapıldı. Ctrl+Z ile geri alabilirsiniz`);
    }
  }

  const paragraph = (block: ProofBlock) => {
    const parts: ReactNode[] = [];
    let at = 0;
    for (const fix of block.issues) {
      if (!fix.suggestions.length) continue;
      parts.push(readable(block.text.slice(at, fix.start)));
      const taken = !refused.has(keyOf(fix));
      parts.push(
        <button
          key={fix.start}
          type="button"
          aria-pressed={taken}
          title={`${fix.message} ${taken ? 'Almamak' : 'Almak'} için tıklayın.`}
          onClick={() => toggle(fix)}
          className={`mx-px !inline !h-auto !min-h-0 rounded-sm !p-0 text-left !font-[inherit] outline-offset-2 ${taken ? '' : 'border-b border-dashed border-slate-500'}`}
        >
          {taken ? (
            <>
              <del className="rounded-sm bg-red-100 px-0.5 text-red-900">{visible(fix.text)}</del>
              <ins className="rounded-sm bg-green-100 px-0.5 font-semibold text-green-900 no-underline">{visible(fix.suggestions[0]!)}</ins>
            </>
          ) : (
            readable(fix.text)
          )}
        </button>,
      );
      at = fix.end;
    }
    parts.push(readable(block.text.slice(at)));
    return (
      <p key={block.from} className="whitespace-pre-wrap break-words leading-6">
        {parts}
      </p>
    );
  };

  return (
    <SideCard
      title="Metni düzelt"
      icon={SpellCheck}
      close={close}
      footer={
        on && (
          <>
            <button type="button" className="mr-auto text-xs underline" onClick={askAi}>
              Yapay zekâ ile yeniden yaz
            </button>
            <Button size="sm" variant="outline" onClick={close}>
              Vazgeç
            </Button>
            <Button size="sm" disabled={!chosen.length} onMouseDown={(event) => event.preventDefault()} onClick={accept}>
              {chosen.length > 1 ? `${chosen.length} değişikliği kabul et` : 'Kabul et'}
            </Button>
          </>
        )
      }
    >
      {!on ? (
        <>
          <p>Yazım denetimi kapalı. Öneriler için açın.</p>
          <Button size="sm" onClick={turnOn}>
            Yazım denetimini aç
          </Button>
        </>
      ) : (
        <>
          <div role="group" aria-label="Kapsam" className="flex gap-1.5">
            {([[false, editor.state.selection.empty ? 'Bu paragraf' : 'Seçili metin'], [true, 'Bütün belge']] as const).map(([value, label]) => (
              <button
                key={label}
                type="button"
                aria-pressed={all === value}
                onClick={() => setAll(value)}
                className={`h-8 rounded-full border px-3 text-xs font-medium ${all === value ? 'border-transparent text-white [background:var(--ink-accent,#1a4447)]' : 'border-[var(--border)] hover:bg-[var(--muted)]'}`}
              >
                {label}
              </button>
            ))}
          </div>
          {!blocks.length && <p>İmlecin olduğu yer boş. Dolu bir paragrafa tıklayın.</p>}
          {waiting && <p role="status">Metin denetleniyor...</p>}
          {!waiting && blocks.length > 0 && !fixes.length && <p role="status">Değiştirilecek bir yer bulunmadı.</p>}
          {shown.length > 0 && (fixes.length > 0 || !all) && <div className="space-y-2 rounded-md border border-slate-200 bg-white p-3 text-black">{shown.map(paragraph)}</div>}
          {all && changed.length > MANY && <p className="text-xs text-[var(--secondary)]">İlk {MANY} paragraf gösteriliyor. Kabul edince bütün belgedeki değişiklikler yapılır.</p>}
          {unsolved > 0 && <p className="text-xs text-[var(--secondary)]">Önerisi olmayan {unsolved} yer belgede altı çizili duruyor.</p>}
          <p className="text-xs text-[var(--secondary)]">İstemediğiniz değişikliğe tıklayın, eski hâli kalır. Yapay zekâ kullanılmaz, metin tarayıcınızdan çıkmaz.</p>
        </>
      )}
    </SideCard>
  );
}
