'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Copy, ExternalLink, FilePlus2, Quote, Search, Star } from 'lucide-react';
import { usePersonalization } from '@/components/personalization/provider';
import { MAX_LAW_FAVORITES } from '@/lib/personalization/settings';
import { LAWS, LAW_GROUPS, articleIndex, articleText, citeArticle, favoriteKey, findLaws, foldLaw, loadLaw, readFavorites, type FavoriteArticles, type Law, type LawArticle } from '@/lib/udf/laws';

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

/** Yıldızlanan kanun ve maddeler; üyede hesapta, misafirde bu tarayıcıda durur. */
function useFavorites(shown: boolean) {
  const { status, settings, save } = usePersonalization();
  const keys = settings.lawFavorites;
  const toggle = (key: string) => save({ lawFavorites: keys.includes(key) ? keys.filter((item) => item !== key) : [key, ...keys] });
  return { shown, keys, toggle, ready: status === 'ready', full: keys.length >= MAX_LAW_FAVORITES };
}
type Favorites = ReturnType<typeof useFavorites>;

function StarButton({ id, name, favorites }: { id: string; name: string; favorites: Favorites }) {
  if (!favorites.shown) return null;
  const on = favorites.keys.includes(id);
  const blocked = !on && favorites.full;
  const title = blocked ? `En çok ${MAX_LAW_FAVORITES} favori eklenebilir` : on ? 'Favorilerden çıkar' : 'Favorilere ekle';
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={`${name}: favori`}
      title={title}
      disabled={!favorites.ready || blocked}
      onClick={() => favorites.toggle(id)}
      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--secondary)] transition hover:bg-[var(--muted)] disabled:opacity-45"
    >
      <Star className={`h-4 w-4 ${on ? 'fill-amber-400 text-amber-600' : ''}`} aria-hidden />
    </button>
  );
}

/** Kanunlar: liste, kanun içinde arama, maddeyi kopyalama ve `onInsert` verilirse belgeye ekleme. `start` ilk aramadır. Favoriler yalnız editördeki pencerede, yani `onInsert` varken görünür. */
export function LawLibrary({ start = '', onInsert }: { start?: string; onInsert?: (item: LawInsert) => void }) {
  const [query, setQuery] = useState(start);
  const [group, setGroup] = useState<string | null>(null);
  const [open, setOpen] = useState<{ law: Law; article: string } | null>(null);
  const favorites = useFavorites(Boolean(onInsert));
  const [starred, setStarred] = useState(false);
  if (open) return <LawText key={open.law.no} law={open.law} article={open.article} favorites={favorites} onInsert={onInsert} back={() => setOpen(null)} />;

  // Arama yazılınca bütün kanunlarda aranır, favori görünümü geri planda kalır.
  const onlyStarred = starred && !query.trim();
  const mine = readFavorites(favorites.keys);
  const { laws, article } = query.trim() ? findLaws(query) : { laws: LAWS, article: '' };
  const visible = group ? laws.filter((law) => law.group === group) : laws;
  const browsing = !query.trim() && !group;
  return (
    <div className="space-y-4" data-law-library>
      <SearchBox label="Kanun ara" placeholder="Kanun veya madde ara: HMK 119, kat mülkiyeti, 6098..." value={query} onChange={setQuery} focus={Boolean(onInsert)} onEnter={() => query.trim() && visible[0] && setOpen({ law: visible[0], article })} />
      <div role="group" aria-label="Kanun konusu" className="flex flex-wrap gap-2">
        {[null, ...(favorites.shown ? ['starred'] : []), ...LAW_GROUPS].map((name) => name === 'starred' ? (
          <button
            key="starred"
            type="button"
            aria-pressed={onlyStarred}
            onClick={() => {
              setStarred(!onlyStarred);
              setQuery('');
            }}
            className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition ${
              onlyStarred ? 'border-transparent text-white [background:var(--ink-accent,#1a4447)]' : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--muted)]'
            }`}
          >
            <Star className="h-3.5 w-3.5" aria-hidden />
            Favorilerim{favorites.keys.length ? ` (${favorites.keys.length})` : ''}
          </button>
        ) : (
          <button
            key={name ?? 'all'}
            type="button"
            aria-pressed={!onlyStarred && group === name}
            onClick={() => {
              setGroup(name);
              setStarred(false);
            }}
            className={`inline-flex h-8 items-center rounded-full border px-3 text-xs font-medium transition ${
              !onlyStarred && group === name ? 'border-transparent text-white [background:var(--ink-accent,#1a4447)]' : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--muted)]'
            }`}
          >
            {name ?? 'Tümü'}
          </button>
        ))}
      </div>
      {onlyStarred ? (
        <div className="space-y-4" data-law-favorites>
          {!favorites.keys.length && (
            <p role="status" className="rounded-2xl bg-[var(--muted)] p-6 text-center text-sm">
              Henüz favoriniz yok. Kanunun veya maddenin yanındaki yıldıza tıklayın.
            </p>
          )}
          {mine.laws.length > 0 && <LawList laws={mine.laws} article="" favorites={favorites} onOpen={(law) => setOpen({ law, article: '' })} />}
          {mine.articles.map((item) => (
            <StarredArticles key={item.law.no} item={item} favorites={favorites} onInsert={onInsert} onOpen={(label) => setOpen({ law: item.law, article: label })} />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <p role="status" className="rounded-2xl bg-[var(--muted)] p-6 text-center text-sm">
          Bu aramaya uygun kanun burada yok.{' '}
          <a className="underline" href="https://www.mevzuat.gov.tr" target="_blank" rel="noreferrer">
            mevzuat.gov.tr’de arayın
          </a>
        </p>
      ) : (
        <>
          {favorites.shown && browsing && (
            <section aria-label="Favorilerim" className="space-y-2 border-b border-[var(--border)] pb-4" data-law-favorites-top>
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text)]">
                <Star className="h-4 w-4 fill-amber-400 text-amber-600" aria-hidden />
                Favorilerim
              </h3>
              {favorites.keys.length ? (
                <>
                  {mine.laws.length > 0 && <LawList laws={mine.laws} article="" favorites={favorites} onOpen={(law) => setOpen({ law, article: '' })} />}
                  {mine.articles.length > 0 && <StarredArticleLinks items={mine.articles} favorites={favorites} onOpen={(law, label) => setOpen({ law, article: label })} />}
                </>
              ) : (
                <p className="text-sm text-[var(--secondary)]">Yıldızına tıkladığınız kanun ve maddeler burada durur.</p>
              )}
            </section>
          )}
          <LawList laws={visible} article={article} favorites={favorites} onOpen={(law) => setOpen({ law, article })} />
        </>
      )}
      <p className="text-xs leading-5 text-[var(--secondary)]">
        Metinler Adalet Bakanlığı mevzuat arşivinden alınmıştır. Sonradan değişmiş olabilir, dilekçeye eklemeden önce güncel hâlini resmî sayfadan kontrol edin.
      </p>
    </div>
  );
}

function LawList({ laws, article, favorites, onOpen }: { laws: readonly Law[]; article: string; favorites: Favorites; onOpen: (law: Law) => void }) {
  return (
    <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
      {laws.map((law) => (
        <li key={law.no} className="flex items-start rounded-2xl border border-[var(--border)] bg-[var(--surface)] pr-2 pt-2 transition hover:bg-[var(--muted)]">
          <button type="button" onClick={() => onOpen(law)} className="flex h-full min-w-0 flex-1 items-start justify-start px-4 pb-4 pt-2 text-left">
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-[var(--text)]">{law.name}</span>
              <span className="mt-1 block text-xs text-[var(--secondary)]">
                {law.no} sayılı · {law.short}
                {article ? ` · Madde ${article.toLocaleUpperCase('tr-TR')}` : ''}
              </span>
            </span>
          </button>
          <StarButton id={favoriteKey(law)} name={law.name} favorites={favorites} />
        </li>
      ))}
    </ul>
  );
}

/** Yıldızlı maddeler, kısa kartlar hâlinde; tıklanınca madde kanunun içinde açılır. */
function StarredArticleLinks({ items, favorites, onOpen }: { items: readonly FavoriteArticles[]; favorites: Favorites; onOpen: (law: Law, label: string) => void }) {
  return (
    <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
      {items.flatMap(({ law, labels }) =>
        labels.map((label) => (
          <li key={`${law.no}:${label}`} className="flex items-start rounded-2xl border border-[var(--border)] bg-[var(--surface)] pr-2 pt-2 transition hover:bg-[var(--muted)]">
            <button type="button" onClick={() => onOpen(law, label)} className="flex h-full min-w-0 flex-1 items-start justify-start px-4 pb-4 pt-2 text-left">
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-[var(--text)]">
                  {law.short} · {label}
                </span>
                <span className="mt-1 block text-xs text-[var(--secondary)]">{law.name}</span>
              </span>
            </button>
            <StarButton id={`${law.no}:${label}`} name={`${law.short} ${label}`} favorites={favorites} />
          </li>
        )),
      )}
    </ul>
  );
}

function useCopy() {
  const [copied, setCopied] = useState<LawArticle | null>(null);
  const [problem, setProblem] = useState('');
  async function copy(law: Law, item: LawArticle) {
    setProblem('');
    try {
      await navigator.clipboard.writeText(articleText(law, item));
      setCopied(item);
    } catch {
      setProblem('Tarayıcı kopyalamaya izin vermedi. Metni seçip kopyalayın.');
    }
  }
  return { copied, problem, copy };
}

/** Bir kanunun yıldızlı maddeleri, metinleriyle. */
function StarredArticles({ item, favorites, onInsert, onOpen }: { item: FavoriteArticles; favorites: Favorites; onInsert?: (item: LawInsert) => void; onOpen: (label: string) => void }) {
  const { law, labels } = item;
  const [articles, setArticles] = useState<LawArticle[] | null>(null);
  const [failed, setFailed] = useState(false);
  const { copied, problem, copy } = useCopy();
  useEffect(() => {
    let active = true;
    loadLaw(law.no).then(
      (items) => active && setArticles(items),
      () => active && setFailed(true),
    );
    return () => {
      active = false;
    };
  }, [law.no]);
  return (
    <section aria-label={law.name} className="space-y-2">
      <h3 className="text-sm font-semibold text-[var(--text)]">
        {law.name} <span className="font-normal text-[var(--secondary)]">({law.short})</span>
      </h3>
      {problem && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {problem}
        </p>
      )}
      <ol className="space-y-2">
        {labels.map((label) => {
          const article = articles?.find((candidate) => candidate.label === label);
          if (article) return <ArticleCard key={label} law={law} item={article} favorites={favorites} copied={copied === article} onCopy={() => void copy(law, article)} onInsert={onInsert} onOpen={() => onOpen(label)} />;
          return (
            <li key={label} className="flex items-center gap-2 rounded-2xl border border-[var(--border)] p-4 text-sm">
              <span className="min-w-0 flex-1">
                {label} · {failed ? 'Metin açılamadı, bağlantınızı kontrol edin.' : articles ? 'Bu madde güncel metinde bulunamadı.' : 'Açılıyor...'}
              </span>
              <StarButton id={`${law.no}:${label}`} name={label} favorites={favorites} />
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function ArticleCard({ law, item, active = false, favorites, copied, onCopy, onInsert, onOpen }: {
  law: Law;
  item: LawArticle;
  /** Aranan madde. */
  active?: boolean;
  favorites: Favorites;
  copied: boolean;
  onCopy: () => void;
  onInsert?: (item: LawInsert) => void;
  /** Verilirse maddeyi kanunun içinde açar. */
  onOpen?: () => void;
}) {
  return (
    <li className={`rounded-2xl border bg-[var(--surface)] p-4 ${active ? 'border-[var(--ink-accent,#1a4447)] ring-1 ring-[var(--ink-accent,#1a4447)]' : 'border-[var(--border)]'}`}>
      <div className="flex items-start gap-2">
        <h4 className="min-w-0 flex-1 text-sm font-semibold text-[var(--text)]">
          {item.label}
          {item.title ? <span className="font-medium"> · {item.title}</span> : null}
        </h4>
        <span className="-mr-2 -mt-2">
          <StarButton id={favoriteKey(law, item)} name={item.label} favorites={favorites} />
        </span>
      </div>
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
            <button type="button" className={BUTTON} aria-label={`${item.label} metnini kopyala`} onClick={onCopy}>
              {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
              {copied ? 'Kopyalandı' : 'Kopyala'}
            </button>
            {onOpen && (
              <button type="button" className={BUTTON} onClick={onOpen}>
                <Search className="h-4 w-4" aria-hidden />
                Kanunda aç
              </button>
            )}
          </div>
        </>
      ) : (
        <p className="mt-2 text-sm text-[var(--secondary)]">Bu madde yürürlükte değil. {item.gone}</p>
      )}
    </li>
  );
}

function LawText({ law, article, favorites, onInsert, back }: { law: Law; article: string; favorites: Favorites; onInsert?: (item: LawInsert) => void; back: () => void }) {
  const [articles, setArticles] = useState<LawArticle[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [round, setRound] = useState(0);
  const [query, setQuery] = useState(article);
  const [from, setFrom] = useState(0);
  const [count, setCount] = useState(STEP);
  const { copied, problem, copy } = useCopy();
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
        <StarButton id={favoriteKey(law)} name={law.name} favorites={favorites} />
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
          <ArticleCard key={`${start + order}:${item.label}`} law={law} item={item} active={at >= 0 && item === articles?.[at]} favorites={favorites} copied={copied === item} onCopy={() => void copy(law, item)} onInsert={onInsert} />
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
