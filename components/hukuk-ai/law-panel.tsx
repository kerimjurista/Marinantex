'use client';
import { createContext, useContext, useEffect, useState } from 'react';
import { articleLabel, articleTitle, goneArticle, lawUrl, missingArticle, oldText, outdated, staleText } from '@/lib/mevzuat/cite';
import type { Article } from '@/lib/mevzuat/articles.server';
import { todayKey } from '@/lib/date';
import { Sheet } from './sheet';

/** Madde metninin istendiği yol; misafir ve üye kendi yolunu kullanır, middleware kuralları değişmez. */
export const LawSource = createContext('/api/hukuk-ai/workspace');
export type LawTarget = { no: string; article: string; paragraph?: string };
const read = new Map<string, Article>();
const day = (value: string) => value.split('-').reverse().join('.');

/** Bir kez okunan madde sekme açık kaldıkça yeniden istenmez. */
export function useArticle(no: string, article: string) {
  const source = useContext(LawSource);
  const key = no + ':' + article;
  const [data, setData] = useState<Article | undefined>(read.get(key));
  const [problem, setProblem] = useState('');
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (read.has(key)) return setData(read.get(key));
    const stop = new AbortController();
    setProblem('');
    void fetch(source + '?' + new URLSearchParams({ kanun: no, madde: article }), { signal: stop.signal })
      .then(async (response) => {
        const body = (await response.json().catch(() => null)) as { article?: Article; error?: string } | null;
        if (body?.article) {
          read.set(key, body.article);
          setData(body.article);
        } else setProblem(response.status === 404 ? body?.error || missingArticle : 'Madde metni açılamadı. Tekrar deneyin.');
      })
      .catch(() => stop.signal.aborted || setProblem('Madde metni açılamadı. Bağlantınızı kontrol edin.'));
    return () => stop.abort();
  }, [article, key, no, round, source]);
  return { data, problem, retry: () => setRound((value) => value + 1) };
}

export function LawPanel({ target, close }: { target: LawTarget; close: () => void }) {
  const { no, article, paragraph } = target;
  const { data, problem, retry } = useArticle(no, article);
  const lines = data?.text.split('\n') ?? [];
  // "(2) …" yazılan kanunlarda fıkra numarasıyla, diğerlerinde satır sırasıyla bulunur.
  const numbered = lines.some((line) => /^\(\d+\)/.test(line));
  const marked = (line: string, index: number) => !!paragraph && (numbered ? line.startsWith('(' + paragraph + ')') : !lines.some((item) => /^(?:[a-zçğıöşü]|\d+)[).]/u.test(item)) && index + 1 === Number(paragraph));
  const future = data?.annulments?.filter(({ date }) => date > data.copy) ?? [];
  const stale = !!data && outdated(future, data.copy, todayKey());
  const court = data?.notes.filter((note) => !note.startsWith('(') && !future.some((item) => item.note === note)) ?? [];
  const changes = data?.notes.filter((note) => note.startsWith('(')) ?? [];
  return (
    <Sheet title={articleTitle(no, article)} close={close} side>
      <p className="hai-law-tag">{articleLabel}{data ? ' · ' + data.law : ''}</p>
      {!data && !problem && <p role="status">Madde metni açılıyor…</p>}
      {problem && (
        <div role="alert">
          <p>{problem}</p>
          {problem !== missingArticle && <button type="button" onClick={retry}>Tekrar dene</button>}
        </div>
      )}
      {data && (
        <>
          {data.title && <h3>{data.title}</h3>}
          {data.state === 'mülga' && <p className="hai-alert">{goneArticle}</p>}
          {stale && <p className="hai-alert">{staleText}</p>}
          {future.map(({ date, note }) => (
            <p key={note} className="hai-law-future"><b>{date > todayKey() ? 'İleri tarihli iptal: ' : 'İptal yürürlüğe girdi: '}{day(date)}</b> {note}</p>
          ))}
          <div className="hai-law-text" tabIndex={0} role="group" aria-label="Madde metni">
            {data.text && lines.map((line, index) => <p key={index} className={marked(line, index) ? 'hai-law-mark' : undefined}>{line}</p>)}
            {data.old && <><h3>{oldText}</h3>{data.old.split('\n').map((line, index) => <p key={index}>{line}</p>)}</>}
            {court.length > 0 && <><h3>Metne ilişkin notlar</h3>{court.map((note) => <p key={note}>{note}</p>)}</>}
            {changes.length > 0 && <details><summary>Değişiklik kayıtları ({changes.length})</summary>{changes.map((note, index) => <p key={index}>{note}</p>)}</details>}
          </div>
          <p className="hai-count">Kopya tarihi: {day(data.copy)}. Bu tarihten sonraki değişiklikler görünmeyebilir. Maddenin var olması, yanıtın doğru olduğunu göstermez.</p>
        </>
      )}
      <footer>
        <a className="underline" href={data?.url ?? lawUrl(no)} target="_blank" rel="noopener noreferrer">Resmî metin (mevzuat.gov.tr) ↗</a>
        <button type="button" onClick={close}>Kapat</button>
      </footer>
    </Sheet>
  );
}
