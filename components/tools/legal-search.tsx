'use client';

import { useDeferredValue, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useGuest } from '@/components/guest/context';
import { LawSource, useArticle } from '@/components/hukuk-ai/law-panel';
import { googleSearchUrl, legalSources, type LegalSource } from '@/lib/legal-sources';
import { articleTitle, cites, lawUrl } from '@/lib/mevzuat/cite';
import { topicList } from '@/lib/mevzuat/topics';
import { LAWS, citeArticle, loadLaw, searchArticles, type Law, type LawArticle } from '@/lib/udf/laws';

const portals = Object.values(legalSources);
const excerpts = topicList.flatMap(({topic,articles})=>articles.map(key=>{const [no,article]=key.split(':');return {key,no,article,topic,title:articleTitle(no,article),url:lawUrl(no)}}));
const examples = ['6098:344','6100:317','5326:27'].flatMap(key=>excerpts.find(item=>item.key===key)??[]);
/** Arama sayfasındaki madde satırı; metnin başı sunucudaki tek kaynaktan okunur. */
function LawExcerpt({ item }: { item: (typeof excerpts)[number] }) {
  const { data } = useArticle(item.no, item.article);
  const text = data?.text.replace(/\s+/g, ' ') ?? '';
  return <a target="_blank" rel="noopener noreferrer" href={item.url}>{item.title} · {text ? text.slice(0, 200) + (text.length > 200 ? ' …' : '') : item.topic} ↗</a>;
}
const SHOWN = 20;
type Books = { law: Law; articles: LawArticle[] }[];
/** Bütün kanunların tam metninde arama; metinler (yaklaşık 3 MB) ancak düğmeye basılınca indirilir. */
function AllLaws({ term }: { term: string }) {
  const [books, setBooks] = useState<Books>([]);
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const query = useDeferredValue(term);
  const hits = useMemo(() => (books.length ? searchArticles(books, query) : []), [books, query]);
  async function open() {
    setState('loading');
    try {
      setBooks(await Promise.all(LAWS.map(async (law) => ({ law, articles: await loadLaw(law.no) }))));
      setState('ready');
    } catch {
      setState('error');
    }
  }
  if (state !== 'ready')
    return (
      <div className="py-3">
        <button type="button" className="folio-secondary" disabled={state === 'loading'} onClick={open}>
          {state === 'loading' ? 'Kanunlar açılıyor…' : `${LAWS.length} kanunun bütün maddelerinde ara`}
        </button>
        {state === 'error' && <p role="alert">Kanun metinleri açılamadı. Bağlantınızı kontrol edip yeniden deneyin.</p>}
      </div>
    );
  return (
    <>
      <h2 className="folio-sub mt-6 font-semibold" role="status">{LAWS.length} kanunun tam metninde · {hits.length} madde</h2>
      {!hits.length && <p>Bu sözcüklerin hepsinin geçtiği madde bulunamadı.</p>}
      {hits.slice(0, SHOWN).map(({ law, article }) => (
        <details key={law.no + article.label} className="border-b py-3">
          <summary className="cursor-pointer">{citeArticle(law, article)}{article.title && ' · ' + article.title.split(' / ').at(-1)}</summary>
          <p className="whitespace-pre-line py-2">{article.text || article.gone}</p>
          <a target="_blank" rel="noopener noreferrer" href={law.url}>{law.name} ↗</a>
        </details>
      ))}
      {hits.length > SHOWN && <p>İlk {SHOWN} madde gösteriliyor. Daraltmak için bir sözcük daha ekleyin.</p>}
    </>
  );
}
/** Kaynak / İçtihat Arama: yerel madde metinleri ve resmî kurum aramaları. Büro, üye ve misafir aynı sayfayı kullanır. */
export function LegalSearch() {
  const guest = useGuest();
  const visitor = !!guest && !guest.memberId;
  const [query,setQuery] = useState(useSearchParams()?.get('q')?.slice(0,180) || '');
  const [portal,setPortal] = useState<string>(portals[0].url);
  const term=query.trim();
  const link=(site:LegalSource)=>googleSearchUrl(site,term);
  const lowered=term.toLocaleLowerCase('tr-TR');
  const named=cites(term).filter(item=>item.state==='var').map(({no,article})=>({key:no+':'+article,no,article,topic:'Madde metni',title:articleTitle(no,article),url:lawUrl(no)}));
  const matches=[...new Map([...named,...excerpts.filter(item=>term && (item.title+' '+item.topic).toLocaleLowerCase('tr-TR').includes(lowered))].map(item=>[item.key,item])).values()].slice(0,8);
  return (
    <section className="folio">
      <p>Seçtiğiniz kurumun Google tarafından dizine eklenen sayfalarında arama yapılır. Arama ifadesi Google’a iletilir. Kişisel bilgi girmeyin.</p>
      <form onSubmit={e=>{e.preventDefault(); if(term) window.open(link(portals.find(site=>site.url===portal)||portals[0]),'_blank','noopener,noreferrer')}}>
        <label>Aranacak ifade<input type="search" placeholder="Örn. kira bedelinin tespiti" required maxLength={180} aria-describedby={term?undefined:"arama-ipucu"} value={query} onChange={e=>setQuery(e.target.value)}/></label>
        <div className="flex flex-wrap items-center gap-3 py-4">
          <select className="rounded-lg border bg-[var(--surface)] p-3" value={portal} aria-label="Kurum" onChange={e=>setPortal(e.target.value)}>
            {portals.map(site=><option key={site.url} value={site.url}>{site.name}</option>)}
          </select>
          <button disabled={!term} aria-describedby={term?undefined:"arama-ipucu"} type="submit">Ara ↗</button>
          {!term&&<span id="arama-ipucu" className="text-sm">Aramak için bir ifade yazın</span>}
        </div>
      </form>
      {!term&&<div className="flex flex-wrap items-center gap-2 py-3"><span className="text-sm">Örnek aramalar:</span>{examples.map(item=><button type="button" className="folio-secondary" key={item.key} onClick={()=>setQuery(item.title)}>{item.title}</button>)}</div>}
      {term && <>
        <h2 className="folio-sub font-semibold">Yerel mevzuat kesitleri · {matches.length} sonuç</h2>
        {!matches.length && <p>Yerel kesitlerde eşleşme bulunamadı. Kurum aramasını deneyin.</p>}
        <LawSource.Provider value={visitor?'/api/visitor/noblerai':'/api/hukuk-ai/workspace'}>{matches.map(item=><LawExcerpt key={item.key} item={item}/>)}</LawSource.Provider>
        <AllLaws term={term}/>
        <h2 className="folio-sub mt-6 font-semibold">Kurum sitelerinde ara</h2>
        {portals.map(site=><a key={site.url} target="_blank" rel="noopener noreferrer" href={link(site)}>{site.name} · “{term}” ↗</a>)}
      </>}
    </section>
  );
}
