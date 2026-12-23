'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Copy, ExternalLink, FilePlus2, Quote, Search } from 'lucide-react';
import { LAWS, LAW_GROUPS, articleIndex, articleText, citeArticle, findLaws, foldLaw, loadLaw, type Law, type LawArticle } from '@/lib/udf/laws';

/** Uzun kanunlarda sayfa ağırlaşmasın diye maddeler bölüm bölüm çizilir. */
const STEP = 40;
const DAY = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'long', timeZone: 'Europe/Istanbul' });
const INPUT = '!h-11 w-full !rounded-xl !border !border-[var(--border)] !bg-[var(--surface)] !pl-10 !pr-3 text-sm text-[var(--text)]';
const BUTTON =
  'inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] transition hover:bg-[var(--muted)]';

export type LawInsert = { law: Law; article: LawArticle; what: 'text' | 'cite' };

function SearchBox({ label, placeholder, value, onChange, onEnter, focus }: { label: string; placeholder: string; value: string; onChange: (value: string) => void; onEnter?: () => void; focus?: boolean }) {
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focus) field.current?.focus();
  }, [focus]);
  return (
    <label className="relative block">
      <span className="sr-only">{label}</span>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--secondary)]" aria-hidden />
      <input
        ref={field}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
          event.preventDefault();
          onEnter?.();
        }}
        placeholder={placeholder}
        className={INPUT}
      />
    </label>
  );
}

/** Kanunlar: liste, kanun içinde arama, maddeyi kopyalama ve `onInsert` verilirse belgeye ekleme. `start` ilk aramadır. */
export function LawLibrary({ start = '', onInsert }: { start?: string; onInsert?: (item: LawInsert) => void }) {
  const [query, setQuery] = useState(start);
  const [group, setGroup] = useState<string | null>(null);
  const [open, setOpen] = useState<{ law: Law; article: string } | null>(null);
  if (open) return <LawText key={open.law.no} law={open.law} article={open.article} onInsert={onInsert} back={() => setOpen(null)} />;

  const { laws, article } = query.trim() ? findLaws(query) : { laws: LAWS, article: '' };
  const visible = group ? laws.filter((law) => law.group === group) : laws;
  return (
    <div className="space-y-4" data-law-library>
      <SearchBox label="Kanun ara" placeholder="Kanun veya madde ara: HMK 119, kat mülkiyeti, 6098..." value={query} onChange={setQuery} focus={Boolean(onInsert)} onEnter={() => query.trim() && visible[0] && setOpen({ law: visible[0], article })} />
      <div role="group" aria-label="Kanun konusu" className="flex flex-wrap gap-2">
        {[null, ...LAW_GROUPS].map((name) => (
          <button
            key={name ?? 'all'}
            type="button"
            aria-pressed={group === name}
            onClick={() => setGroup(name)}
            className={`inline-flex h-8 items-center rounded-full border px-3 text-xs font-medium transition ${
              group === name ? 'border-transparent text-white [background:var(--ink-accent,#1a4447)]' : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--muted)]'
            }`}
          >
            {name ?? 'Tümü'}
          </button>
        ))}
      </div>
      {visible.length === 0 ? (
        <p role="status" className="rounded-2xl bg-[var(--muted)] p-6 text-center text-sm">
          Bu aramaya uygun kanun burada yok.{' '}
          <a className="underline" href="https://www.mevzuat.gov.tr" target="_blank" rel="noreferrer">
            mevzuat.gov.tr’de arayın
          </a>
        </p>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((law) => (
            <li key={law.no}>
              <button
                type="button"
                onClick={() => setOpen({ law, article })}
                className="flex h-full w-full items-start justify-start gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-left transition hover:bg-[var(--muted)]"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-[var(--text)]">{law.name}</span>
                  <span className="mt-1 block text-xs text-[var(--secondary)]">
                    {law.no} sayılı · {law.short}
                    {article ? ` · Madde ${article.toLocaleUpperCase('tr-TR')}` : ''}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs leading-5 text-[var(--secondary)]">
        Metinler Adalet Bakanlığı mevzuat arşivinden alınmıştır. Sonradan değişmiş olabilir, dilekçeye eklemeden önce güncel hâlini resmî sayfadan kontrol edin.
      </p>
    </div>
  );
}

function LawText({ law, article, onInsert, back }: { law: Law; article: string; onInsert?: (item: LawInsert) => void; back: () => void }) {
  const [articles, setArticles] = useState<LawArticle[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [round, setRound] = useState(0);
  const [query, setQuery] = useState(article);
  const [from, setFrom] = useState(0);
  const [count, setCount] = useState(STEP);
  const [copied, setCopied] = useState<LawArticle | null>(null);
  const [problem, setProblem] = useState('');
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    setFailed(false);
    loadLaw(law.no).then(
      (items) => active && setArticles(items),
      () => active && setFailed(true),
    );
    return () => {
      active = false;
    };
  }, [law.no, round]);
  // Yeni tarayıcılarda scrollIntoView bir söz (Promise) döndürür; temizleme işlevi sanılmasın diye değeri döndürülmez.
  useEffect(() => {
    top.current?.scrollIntoView({ block: 'nearest' });
  }, []);

  function search(value: string) {
    setQuery(value);
    setFrom(0);
    setCount(STEP);
  }
  // Numara yazılınca liste o maddeden başlar; komşu maddeler de okunabilir. Söz yazılınca yalnız geçtiği maddeler kalır.
  const wanted = foldLaw(query);
  const at = articles ? articleIndex(articles, query) : -1;
  const found = !articles ? [] : !wanted || at >= 0 ? articles : articles.filter((item) => foldLaw(`${item.label} ${item.title} ${item.text}`).includes(wanted));
  const start = Math.max(0, (at >= 0 ? at : 0) - from);
  const visible = found.slice(start, start + from + count);

  async function copy(item: LawArticle) {
    setProblem('');
    try {
      await navigator.clipboard.writeText(articleText(law, item));
      setCopied(item);
    } catch {
      setProblem('Tarayıcı kopyalamaya izin vermedi. Metni seçip kopyalayın.');
    }
  }

  return (
    <div ref={top} className="space-y-4" data-law-text={law.no}>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={BUTTON} onClick={back}>
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Kanunlar
        </button>
        <div className="min-w-0 flex-1 basis-60">
          <h3 className="text-base font-semibold text-[var(--text)]">{law.name}</h3>
          <p className="text-xs text-[var(--secondary)]">
            {law.no} sayılı · {DAY.format(new Date(law.day))} tarihli metin
          </p>
        </div>
        <a className={BUTTON} href={law.url} target="_blank" rel="noreferrer">
          <ExternalLink className="h-4 w-4" aria-hidden />
          Resmî sayfa
        </a>
      </div>
      <SearchBox label="Bu kanunda ara" placeholder="Madde numarası veya metinde geçen söz" value={query} onChange={search} />
      {problem && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {problem}
        </p>
      )}
      {failed && (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
          <p>Kanun metni açılamadı. Bağlantınızı kontrol edin.</p>
          <button type="button" className={BUTTON} onClick={() => setRound((value) => value + 1)}>
            Tekrar dene
          </button>
        </div>
      )}
      {!articles && !failed && (
        <p role="status" className="text-sm text-[var(--secondary)]">
          Kanun metni açılıyor...
        </p>
      )}
      {articles && wanted && at < 0 && (
        <p role="status" className="text-sm text-[var(--secondary)]">
          {found.length ? `${found.length} maddede geçiyor.` : 'Bu kanunda bulunamadı. Daha kısa bir söz veya madde numarası deneyin.'}
        </p>
      )}
      {start > 0 && (
        <button type="button" className={BUTTON} onClick={() => setFrom(from + STEP)}>
          Önceki maddeleri göster
        </button>
      )}
      <ol className="space-y-3">
        {visible.map((item, order) => (
          <li key={`${start + order}:${item.label}`} className={`rounded-2xl border bg-[var(--surface)] p-4 ${at >= 0 && item === articles?.[at] ? 'border-[var(--ink-accent,#1a4447)] ring-1 ring-[var(--ink-accent,#1a4447)]' : 'border-[var(--border)]'}`}>
            <h4 className="text-sm font-semibold text-[var(--text)]">
              {item.label}
              {item.title ? <span className="font-medium"> · {item.title}</span> : null}
            </h4>
            {item.text ? (
              <>
                <div className="mt-2 space-y-1.5 text-sm leading-6 text-[var(--text)]">
                  {item.text.split('\n').map((line, index) => (
                    <p key={index} className="break-words">
                      {line}
                    </p>
                  ))}
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {onInsert && (
                    <>
                      <button type="button" className={BUTTON} aria-label={`${item.label} metnini belgeye ekle`} onClick={() => onInsert({ law, article: item, what: 'text' })}>
                        <FilePlus2 className="h-4 w-4" aria-hidden />
                        Metni belgeye ekle
                      </button>
                      <button type="button" className={BUTTON} title={citeArticle(law, item)} aria-label={`${item.label} atfını belgeye ekle`} onClick={() => onInsert({ law, article: item, what: 'cite' })}>
                        <Quote className="h-4 w-4" aria-hidden />
                        Yalnız atfı ekle
                      </button>
                    </>
                  )}
                  <button type="button" className={BUTTON} aria-label={`${item.label} metnini kopyala`} onClick={() => void copy(item)}>
                    {copied === item ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
                    {copied === item ? 'Kopyalandı' : 'Kopyala'}
                  </button>
                </div>
              </>
            ) : (
              <p className="mt-2 text-sm text-[var(--secondary)]">Bu madde yürürlükte değil. {item.gone}</p>
            )}
          </li>
        ))}
      </ol>
      {start + visible.length < found.length && (
        <button type="button" className={BUTTON} onClick={() => setCount(count + STEP)}>
          Sonraki maddeleri göster
        </button>
      )}
    </div>
  );
}
