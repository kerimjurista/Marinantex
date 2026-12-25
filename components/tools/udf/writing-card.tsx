'use client';

import { useEffect, useMemo, useState } from 'react';
import type { Editor } from '@tiptap/react';
import { Gauge, X } from 'lucide-react';
import { showComment } from '@/apps/web/lib/editor/comment-mark';
import { applyFixes, listIssues, listTextBlocks } from '@/apps/web/lib/editor/proofing';
import { clearHighlight, highlightText } from '@/apps/web/lib/editor/text-highlight';
import { textStats } from '@/apps/web/lib/editor/word-tools';
import { readReader, saveReader } from '@/lib/udf/proofing/preferences';
import { findMismatches, type Mismatch, type Variant } from '@/lib/udf/writing/consistency';
import { HINTS, LONG, readWriting, type Ease, type HintKind, type Reader } from '@/lib/udf/writing/report';
import { readIdioms, type Idioms } from '@/lib/udf/writing/idioms';
import { ReviewSection } from './review-section';
import { SideCard } from './side-card';

const READERS: Array<[Reader, string]> = [
  ['court', 'Mahkeme veya kurum'],
  ['client', 'Müvekkil'],
];
const EASE: Record<Ease, string> = { veryEasy: 'Çok kolay', easy: 'Kolay', medium: 'Orta', hard: 'Zor', veryHard: 'Çok zor' };
const ORDER: HintKind[] = ['harsh', 'unsure', 'vague', 'chatty', 'idiom', 'echo', 'person', 'long', 'block', 'crowd', 'repeat', 'jargon'];
const SHOWN = 6;
const PAUSE_MS = 400;
const NUMBER = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 });
const minutes = (value: number) => (value < 1 ? '1 dakikadan az' : `yaklaşık ${NUMBER.format(value)} dk`);
const PLACE = '!h-auto !min-h-0 rounded-md border border-[var(--border)] px-2 py-1 text-left text-xs hover:bg-[var(--muted)]';

type Range = { from: number; to: number };
type Item = Range & { kind: HintKind; text: string; advice?: string; fix?: string; /** Yinelenen düşüncenin ilk geçtiği yer. */ other?: Range };

let idiomList: Promise<Idioms | null> | null = null;
/** Deyim listesi kart ilk açıldığında bir kez indirilir; indirilemezse öteki kurallar çalışır. */
function loadIdioms(): Promise<Idioms | null> {
  idiomList ??= fetch('/yazim/deyimler.txt')
    .then((response) => (response.ok ? response.text() : Promise.reject(new Error('Deyim listesi alınamadı.'))))
    .then(readIdioms)
    .catch(() => {
      idiomList = null;
      return null;
    });
  return idiomList;
}

/** Metnin ölçüleri, tutarsız yazılışlar ve gözden geçirilecek yerler. Liste kurallarla hazırlanır; yapay zekâ yalnız istenirse çalışır. Puan verilmez. */
export function WritingCard({ editor, owner, guest, proofing, onFixes, onDone, close }: {
  editor: Editor;
  owner: string;
  guest: boolean;
  /** Yazım denetimi çalışıyor; değilse düzeltme sayısı gösterilmez. */
  proofing: boolean;
  onFixes: () => void;
  onDone: (message: string) => void;
  close: () => void;
}) {
  const [doc, setDoc] = useState(editor.state.doc);
  const [, refresh] = useState(0);
  const [reader, setReader] = useState<Reader>(() => readReader(window.localStorage));
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const [idioms, setIdioms] = useState<Idioms | null>(null);
  const [wide, setWide] = useState<HintKind | null>(null);

  useEffect(() => {
    let open = true;
    void loadIdioms().then((list) => {
      if (open) setIdioms(list);
    });
    return () => {
      open = false;
    };
  }, []);

  useEffect(() => {
    let timer = 0;
    const onChange = ({ transaction }: { transaction: { docChanged: boolean } }) => {
      refresh((value) => value + 1);
      if (!transaction.docChanged) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setDoc(editor.state.doc), PAUSE_MS);
    };
    editor.on('transaction', onChange);
    return () => {
      window.clearTimeout(timer);
      editor.off('transaction', onChange);
      clearHighlight(editor);
    };
  }, [editor]);

  const { stats, items, mismatches, words, blocks } = useMemo(() => {
    const blocks = listTextBlocks({ doc } as Editor['state']);
    const texts = blocks.map((block) => block.text);
    const { stats, hints } = readWriting(texts, reader, idioms);
    const rangeOf = ({ paragraph, from, to }: { paragraph: number; from: number; to: number }): Range => ({ from: blocks[paragraph]!.place(from, false), to: blocks[paragraph]!.place(to, true) });
    const items = hints.map((hint): Item => ({
      kind: hint.kind,
      advice: hint.advice,
      fix: hint.fix,
      text: blocks[hint.paragraph]!.text.slice(hint.from, hint.to),
      ...rangeOf(hint),
      ...(hint.other ? { other: rangeOf(hint.other) } : {}),
    }));
    return { stats, items, mismatches: findMismatches(texts), words: textStats(doc).words, blocks };
  }, [doc, reader, idioms]);

  const keyOf = (item: Item) => `${item.kind}:${item.text}`;
  const visible = items.filter((item) => !hidden.has(keyOf(item)));
  const issues = proofing ? listIssues(editor.state) : [];
  const count = (kind: string) => issues.filter((issue) => issue.kind === kind).length;
  /** Metin az önce değiştiyse yerler henüz eskidir. */
  const fresh = () => {
    if (editor.state.doc === doc) return true;
    setDoc(editor.state.doc);
    return false;
  };

  function show(place: Range) {
    if (!fresh()) return;
    highlightText(editor, [place]);
    showComment(editor, place);
  }

  const placeOf = ({ paragraph, from, to }: Variant['places'][number]): Range => ({ from: blocks[paragraph]!.place(from, false), to: blocks[paragraph]!.place(to, true) });

  function unify({ variants, rewrite }: Mismatch, chosen: Variant) {
    if (!fresh()) return;
    const fixes = variants
      .filter((variant) => variant !== chosen)
      .flatMap((variant) => variant.places)
      .map((place) => ({ ...placeOf(place), replacement: rewrite(blocks[place.paragraph]!.text.slice(place.from, place.to), chosen) }));
    clearHighlight(editor);
    if (applyFixes(editor, fixes)) {
      setDoc(editor.state.doc);
      onDone(`${fixes.length} yer aynı biçime getirildi. Ctrl+Z ile geri alabilirsiniz`);
    }
  }

  /** Yalnız karşılığı kesin olan yerler; hepsi tek geri alma adımıdır. */
  function correct(places: Item[]) {
    if (!fresh()) return;
    const fixes = places.flatMap(({ from, to, fix }) => (fix ? [{ from, to, replacement: fix }] : []));
    clearHighlight(editor);
    if (applyFixes(editor, fixes)) {
      setDoc(editor.state.doc);
      onDone(`${fixes.length === 1 ? `“${fixes[0]!.replacement}” yazıldı` : `${fixes.length} yer düzeltildi`}. Ctrl+Z ile geri alabilirsiniz`);
    }
  }

  function pickReader(next: Reader) {
    setReader(next);
    saveReader(window.localStorage, next);
  }

  const figures: Array<[string, string]> = [
    ['Sözcük', NUMBER.format(words)],
    ['Okuma süresi', minutes(stats.readMinutes)],
    ['Sesli okuma', minutes(stats.speakMinutes)],
    ...(stats.average === null
      ? []
      : ([
          ['Ortalama cümle', `${NUMBER.format(stats.average)} sözcük`],
          ['En uzun cümle', `${NUMBER.format(stats.longest)} sözcük`],
        ] as Array<[string, string]>)),
    // Ölçek ders kitapları için kuruldu; mahkeme kararları bile hep "çok zor" çıkar, dilekçede bir şey söylemez.
    ...(reader === 'client' && stats.ease ? ([['Okunma güçlüğü', EASE[stats.ease]]] as Array<[string, string]>) : []),
  ];

  return (
    <SideCard title="Yazı özeti" icon={Gauge} docked close={close}>
      <div className="space-y-1.5">
        <p id="udf-reader" className="text-xs text-[var(--secondary)]">
          Bu yazıyı kim okuyacak?
        </p>
        <div role="group" aria-labelledby="udf-reader" className="flex flex-wrap gap-1.5">
          {READERS.map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={reader === value}
              onClick={() => pickReader(value)}
              className={`h-8 rounded-full border px-3 text-xs font-medium ${reader === value ? 'border-transparent text-white [background:var(--ink-accent,#1a4447)]' : 'border-[var(--border)] hover:bg-[var(--muted)]'}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {!words ? (
        <p>Belge boş. Yazdıkça özeti burada görürsünüz.</p>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg bg-[var(--muted)] p-3">
            {figures.map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs text-[var(--secondary)]">{label}</dt>
                <dd className="font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          {issues.length > 0 && (
            <section className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <p className="min-w-0 flex-1">
                {(
                  [
                    ['spelling', 'yazım'],
                    ['punctuation', 'noktalama'],
                    ['style', 'üslup'],
                  ] as const
                )
                  .filter(([kind]) => count(kind))
                  .map(([kind, label]) => `${count(kind)} ${label}`)
                  .join(', ')}{' '}
                önerisi var.
              </p>
              <button type="button" className="text-xs font-medium underline" onClick={onFixes}>
                Önerileri göster
              </button>
            </section>
          )}
          <ReviewSection editor={editor} blocks={blocks} owner={owner} guest={guest} onShow={show} onDone={onDone} />
          {mismatches.map((mismatch) => (
            <section key={`${mismatch.title}:${mismatch.variants[0]!.sample}`} className="space-y-1.5 border-t border-[var(--border)] pt-3">
              <h3 className="font-semibold">{mismatch.title}</h3>
              <p className="text-xs leading-5 text-[var(--secondary)]">{editor.isEditable ? 'Hangisi kalsın? Seçtiğiniz biçim hepsine uygulanır.' : 'Değiştirmek için düzenleme moduna geçin.'}</p>
              <ul className="space-y-1.5">
                {mismatch.variants.map((variant) => (
                  <li key={variant.sample} className="flex items-center gap-2">
                    <button type="button" title="Belgede göster" className={`${PLACE} min-w-0 truncate`} onClick={() => show(placeOf(variant.places[0]!))}>
                      {variant.sample}
                    </button>
                    <span className="flex-1 text-xs text-[var(--secondary)]">{variant.places.length} yerde</span>
                    {editor.isEditable && (
                      <button type="button" className="text-xs font-medium underline" aria-label={`Hepsini “${variant.sample}” biçiminde yaz`} onClick={() => unify(mismatch, variant)}>
                        Hepsini böyle yaz
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {ORDER.map((kind) => {
            const places = visible.filter((item) => item.kind === kind);
            if (!places.length) return null;
            const sure = editor.isEditable ? places.filter((item) => item.fix) : [];
            const shown = wide === kind ? places : places.slice(0, SHOWN);
            return (
              <section key={kind} className="space-y-1.5 border-t border-[var(--border)] pt-3">
                <h3 className="font-semibold">
                  {HINTS[kind].title} <span className="font-normal text-[var(--secondary)]">({places.length})</span>
                </h3>
                <p className="text-xs leading-5 text-[var(--secondary)]">
                  {kind === 'long' && `${LONG[reader]} sözcükten uzun. `}
                  {HINTS[kind].why}
                </p>
                {sure.length > 1 && (
                  <button type="button" className="text-xs font-medium underline" onClick={() => correct(sure)}>
                    Kesin olan {sure.length} yeri düzelt
                  </button>
                )}
                <ul className="space-y-1.5">
                  {shown.map((item) => (
                    <li key={item.from} className="flex items-center gap-2">
                      <button type="button" title="Belgede göster" className={`${PLACE} min-w-0 flex-1`} onClick={() => show(item)}>
                        <span className="font-medium">{item.text.length > 70 ? `${item.text.slice(0, 70)}...` : item.text}</span>
                        {item.advice && <span className="text-[var(--secondary)]"> ({kind === 'harsh' || kind === 'chatty' ? `yerine: ${item.advice}` : item.advice})</span>}
                      </button>
                      {item.fix && editor.isEditable && (
                        <button type="button" className="shrink-0 text-xs font-medium underline" aria-label={`Uygula: ${item.text} yerine ${item.fix}`} onClick={() => correct([item])}>
                          Uygula
                        </button>
                      )}
                      {item.other && (
                        <button type="button" className="shrink-0 text-xs underline" onClick={() => show(item.other!)}>
                          İlk yeri
                        </button>
                      )}
                      <button type="button" aria-label={`Yoksay: ${item.text.slice(0, 40)}`} title="Yoksay" onClick={() => setHidden(new Set([...hidden, keyOf(item)]))}>
                        <X className="h-3.5 w-3.5" aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
                {places.length > shown.length && (
                  <button type="button" className="text-xs underline" onClick={() => setWide(kind)}>
                    {places.length - shown.length} yer daha
                  </button>
                )}
              </section>
            );
          })}
          {!visible.length && !mismatches.length && !issues.length && <p role="status">Gözden geçirilecek bir yer bulunmadı.</p>}
        </>
      )}
      <p className="border-t border-[var(--border)] pt-3 text-xs leading-5 text-[var(--secondary)]">Süreler tahminidir. Bu liste kurallarla, tarayıcınızda hazırlanır ve her sorunu bulamaz.</p>
    </SideCard>
  );
}
