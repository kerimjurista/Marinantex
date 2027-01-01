import {caution, sanitizeCitations, stripNotices, unverified} from '@/lib/hukuk-ai/guard';
import { renderAnswer, citations, rulings, type Citation } from '@/lib/hukuk-ai/markdown';
import { articleLabel, cites, goneArticle, missingArticle, type Cite } from '@/lib/mevzuat/cite';
import { ChevronDown } from 'lucide-react';
import { LawPanel, type LawTarget } from './law-panel';
import { legalSources } from '@/lib/legal-sources';
import { createContext, memo, useContext, useMemo, useState, type MouseEvent } from 'react';
import type { Vault } from '@/lib/hukuk-ai/pseudonyms';
import type { Source } from '@/lib/hukuk-ai/context';
import { columns, hasProposal, type Row } from '@/lib/hukuk-ai/contract';
import { restoreHtml, restoreText } from '@/lib/hukuk-ai/restore';
const { mevzuat, yargitay, danistay, anayasa, emsal, gazete, rekabet, kvkk } = legalSources;
const verify = [
  [mevzuat.name, mevzuat.url],
  [yargitay.name + ' Karar Arama', yargitay.url],
  [emsal.name, emsal.url],
  [gazete.name, gazete.url],
];
// Sistem notları yanıt metnine gömülmez; yanıtın sonunda tek satırda durur, açılınca resmî kaynaklar gelir.
export function Notice({ missing = false }: { missing?: boolean }) {
  return <div role="note" className="hai-notice">
    {missing && <p>Bu konuda sistemde doğrulanmış bir kaynak yok.</p>}
    <details>
      <summary title={caution}>Atıfları doğrulayın<ChevronDown aria-hidden="true" /></summary>
      <p>{verify.map(([label, url]) => <a key={url} href={url} target="_blank" rel="noopener noreferrer">{label} ↗</a>)}</p>
    </details>
  </div>;
}
const cited = (text: string) => text.includes(unverified) || /(?:\bm\.|\bmd\.|madde)\s*\d|\d+\.\s*madde|yargıtay|danıştay|dairesi/iu.test(text);
/** Verildiğinde yalnız ekrandaki görünüm değişir; yanıt metni etiketli kalır. */
export const RealValues = createContext<Vault | null>(null);
/** limit: kademeli açılırken gösterilecek birim sayısı; verilmezse metnin tamamı gösterilir. */
export const Answer = memo(function Answer({ text, bare = false, labels = false, limit, blocks = false, paper = false }: { text: string; bare?: boolean; labels?: boolean; limit?: number; blocks?: boolean; paper?: boolean }) {
  const { body, found } = useMemo(() => stripNotices(sanitizeCitations(text)), [text]);
  const vault = useContext(RealValues);
  const [law, setLaw] = useState<LawTarget | null>(null);
  // Yanıttaki madde düğmeleri tek yerden dinlenir; düğme olduğu için klavyeyle de çalışır.
  const openLaw = (event: MouseEvent) => {
    const key = (event.target as Element).closest<HTMLElement>('[data-law]')?.dataset.law;
    if (!key) return;
    const [no, article, paragraph] = key.split(':');
    setLaw({ no, article, paragraph });
  };
  const html = useMemo(() => {
    const plain = renderAnswer(body, labels), rendered = paper ? paperHtml(plain) : plain;
    // Nesne sabit kalır; yoksa panel açılınca metin yeniden yazılır ve odak, açan düğmeye dönemez.
    return { __html: vault ? restoreHtml(rendered, vault) : rendered };
  }, [body, labels, paper, vault]);
  const visible = useMemo(() => (limit === undefined ? html : { __html: clip(html.__html, limit, blocks) }), [html, limit, blocks]);
  const complete = visible.__html === html.__html;
  return <>{body && <div className={paper ? 'hai-markdown hai-paper' : 'hai-markdown'} onClick={openLaw} dangerouslySetInnerHTML={visible} />}{!bare && complete && (found || cited(body)) && <Notice missing={found && !body} />}{law && <LawPanel target={law} close={() => setLaw(null)} />}</>;
});
/** Listelerde madde satırı: metni varsa paneli açar, yoksa resmî adrese gider. */
function LawRow({ label, url, law }: { label: string; url: string; law: Cite }) {
  const [open, setOpen] = useState(false);
  if (law.state === 'dış') return <><a target="_blank" rel="noreferrer" href={url}>{label} ↗</a> <b>⚠ Doğrulanmadı</b></>;
  if (law.state === 'yok') return <>{label} <b>⚠ {missingArticle}</b></>;
  return <>
    <button type="button" className="underline" aria-haspopup="dialog" onClick={() => setOpen(true)}>{label} · {articleLabel}</button>
    {law.state === 'mülga' && <b> ⚠ {goneArticle}</b>}
    {open && <LawPanel target={law} close={() => setOpen(false)} />}
  </>;
}
const sourceLaw = (item: Source) => (item.url.startsWith('https://www.mevzuat.gov.tr/') ? cites(item.title)[0] : undefined);
export function Sources({ items }: { items: Source[] }) {
  return (
    <>
      {items.length ? (
        items.map((s) => (
          <div key={s.url + s.title}>
            {sourceLaw(s) && <LawRow label={s.title} url={s.url} law={sourceLaw(s)!} />}
            {s.url.startsWith('https://jurisupra.vercel.app/laws/') && (
              <a rel="noreferrer" target="_blank" href={s.url}>
                {s.title} · Arama sonucu · Doğrulanmadı ↗
              </a>
            )}
            <p>{s.snippet}</p>
          </div>
        ))
      ) : (
        <p>Arama sonucu tek başına doğrulama değildir.</p>
      )}
      <h2 className="hai-h">Bağımsız doğrulama</h2>
      {[mevzuat, gazete, yargitay, danistay, anayasa, emsal, rekabet, kvkk].map(({ name: label, url }) => (
        <a key={url} href={url} target="_blank" rel="noreferrer">
          {label} ↗
        </a>
      ))}
    </>
  );
}

import { answerSections, detectedDates, structuredReview, type Ask } from '@/lib/hukuk-ai/review';
import { paperHtml } from '@/lib/hukuk-ai/paper';
import { clip, inBlocks, pieces, pieceSizes, rowSize } from '@/lib/hukuk-ai/reveal';
const [shortName,,basisName,,nextName]=answerSections;
// Panel sohbetteki cümleleri tekrarlamaz: kaynak listesi, doğrulama bağlantıları, belgeler ve tarihler.
export function Review({text,items,documents}:{text:string;items:Source[];documents:string[]}){
 const [tab,setTab]=useState<string>(basisName);
 const statutes=citations(text),decisions=rulings(text),dates=detectedDates(text);
 const row=(c:Citation)=><li key={c.url+c.label}>{c.law?<LawRow label={c.label} url={c.url} law={c.law}/>:<><a target="_blank" rel="noreferrer" href={c.url}>{c.label} ↗</a> <b>⚠ Doğrulanmadı</b></>}</li>;
 return <>
 <nav className="flex flex-wrap gap-2" aria-label="İnceleme bölümleri">{[basisName,nextName].map(name=><button type="button" aria-pressed={tab===name} key={name} onClick={()=>setTab(name)}>{name}</button>)}</nav>
 {tab===basisName?<section aria-label={basisName}>
   <h2 className="hai-h">Mevzuat</h2>{statutes.length?<ul>{statutes.map(row)}</ul>:<p>Bu yanıtta madde atfı yok.</p>}
   <h2 className="hai-h">İçtihat</h2>{decisions.length?<ul>{decisions.map(row)}</ul>:<p>Bu yanıtta karar atfı yok.</p>}
   {documents.length>0&&<><h2 className="hai-h">İncelenen belgeler</h2><ul>{documents.map((name,i)=><li key={i}>{name}</li>)}</ul></>}
   <Sources items={items}/>
 </section>:<section aria-label={nextName}>
   <h2 className="hai-h">Tespit edilen tarih ve süreler</h2>{dates.length?<ul>{dates.map(d=><li key={d}>{d}</li>)}</ul>:<p>Bu yanıtta tarih veya süre yok.</p>}
 </section>}
 </>;
}

/** Sözleşme inceleme tablosu. Telefonda her satır kart olur; roller, görünüm değişse de tabloyu korur. */
function ContractTable({ rows }: { rows: Row[] }) {
  const vault = useContext(RealValues);
  const [copied, setCopied] = useState<{ row: number; ok: boolean } | null>(null);
  async function copy(row: number) {
    const text = rows[row][3].replaceAll(unverified, '').replace(/\*\*/g, '').trim();
    try {
      await navigator.clipboard.writeText(vault ? restoreText(text, vault) : text);
      setCopied({ row, ok: true });
    } catch {
      setCopied({ row, ok: false });
    }
  }
  return (
    <div className="hai-contract">
      <table role="table" aria-label="Sözleşme inceleme tablosu">
        <thead role="rowgroup">
          <tr role="row">{columns.map((name) => <th key={name} role="columnheader" scope="col">{name}</th>)}</tr>
        </thead>
        <tbody role="rowgroup">
          {rows.map((row, i) => (
            <tr key={i} role="row">
              {row.map((cell, at) => (
                <td key={at} role="cell">
                  <span className="hai-contract-name" aria-hidden="true">{columns[at]}</span>
                  <Answer bare text={cell} />
                  {at === 3 && hasProposal(row) && (
                    <button type="button" onClick={() => void copy(i)}>
                      {copied?.row === i ? (copied.ok ? 'Kopyalandı' : 'Kopyalanamadı') : 'Metni kopyala'}
                      <span className="sr-only">: {row[0]} için önerilen metin</span>
                    </button>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="sr-only" role="status">{copied && (copied.ok ? 'Önerilen metin kopyalandı.' : 'Kopyalama izni verilmedi.')}</p>
    </div>
  );
}

/** Verildiğinde eksik bilgi soruları düğme olur; tıklanan soru, soru kutusuna yazılır. */
export const AskMissing = createContext<{ ask: (draft: string) => void; disabled: boolean } | null>(null);
function Asks({ items }: { items: Ask[] }) {
  const target = useContext(AskMissing), vault = useContext(RealValues);
  const label = (ask: Ask) => (vault ? restoreText(ask.label, vault) : ask.label);
  return <div className="hai-asks">
    <p>Bu bilgiler yanıtı değiştirebilir:</p>
    <ul>{items.map((ask) => <li key={ask.label}>{target
      ? <button type="button" disabled={target.disabled} title="Soru kutusunda yanıtla" onClick={() => target.ask(ask.draft)}>{label(ask)}</button>
      : label(ask)}</li>)}</ul>
  </div>;
}

/** shown: kademeli açılırken gösterilecek toplam birim; verilmezse yanıtın tamamı gösterilir. */
export function AnswerCard({text,shown}:{text:string;shown?:number}){
 const list=useMemo(()=>pieces(text),[text]);
 const sizes=useMemo(()=>shown===undefined?null:pieceSizes(text),[text,shown===undefined]); // eslint-disable-line react-hooks/exhaustive-deps
 const starts=sizes?.map((_,i)=>sizes.slice(0,i).reduce((sum,n)=>sum+n,0));
 const left=(i:number)=>starts&&shown!==undefined?shown-starts[i]:undefined;
 const hidden=(i:number)=>(left(i)??1)<=0;
 // Uyarı satırı yanıtın sonundadır; yanıt açılırken yerinden oynamaz.
 const done=!sizes||shown===undefined||shown>=sizes.reduce((sum,n)=>sum+n,0);
 const table=list.some(piece=>piece.rows);
 if(!table&&!structuredReview(text))return <Answer text={text} limit={shown} blocks={shown!==undefined&&inBlocks(text)} paper={inBlocks(text)}/>;
 const notes=table||stripNotices(text).found||cited(sanitizeCitations(text));
 return <div className="space-y-3">
   {list.map((piece,i)=>{
     if(hidden(i))return null;
     if(piece.rows){
       let rest=left(i)??Infinity;
       return <ContractTable key={i} rows={piece.rows.filter(row=>{const open=rest>0;rest-=rowSize(row);return open;})}/>;
     }
     if(table)return <Answer key={i} bare text={piece.text} limit={left(i)}/>;
     return <section key={i} className={piece.title===shortName?'hai-short':undefined}><h2 className="hai-h">{piece.title}</h2>{!!piece.asks?.length&&<Asks items={piece.asks}/>}<Answer bare labels={piece.labels} text={piece.text} limit={left(i)}/></section>;
   })}
   {notes&&done&&<Notice missing={!table&&list[0]?.title!==shortName}/>}
 </div>;
}
