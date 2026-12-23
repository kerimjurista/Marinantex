import {caution, sanitizeCitations, stripNotices, unverified} from '@/lib/hukuk-ai/guard';
import { renderAnswer, citations, rulings, type Citation } from '@/lib/hukuk-ai/markdown';
import { articleLabel, cites, goneArticle, missingArticle, type Cite } from '@/lib/mevzuat/cite';
import { LawPanel, type LawTarget } from './law-panel';
import { legalSources } from '@/lib/legal-sources';
import { createContext, memo, useContext, useMemo, useState, type MouseEvent } from 'react';
import type { Vault } from '@/lib/hukuk-ai/pseudonyms';
import type { Source } from '@/lib/hukuk-ai/context';
import { columns, hasProposal, readTable, type Row } from '@/lib/hukuk-ai/contract';
import { restoreHtml, restoreText } from '@/lib/hukuk-ai/restore';
const { mevzuat, yargitay, danistay, anayasa, emsal, gazete, rekabet, kvkk } = legalSources;
const verify = [
  [mevzuat.name, mevzuat.url],
  [yargitay.name + ' Karar Arama', yargitay.url],
  [emsal.name, emsal.url],
  [gazete.name, gazete.url],
];
// Sistem notları yanıt metnine gömülmez; bu ayrı bilgi kutusunda gösterilir.
export function Notice({ missing = false }: { missing?: boolean }) {
  return <aside role="note" className="hai-notice mb-3 rounded-lg border border-sky-300 bg-sky-50 p-3 text-sm text-sky-950">
    <p>ⓘ {missing ? 'Bu konuda sistemde doğrulanmış bir kaynak yok. ' : ''}{caution}</p>
    <p className="mt-1 flex flex-wrap gap-x-3">{verify.map(([label, url]) => <a key={url} className="underline" href={url} target="_blank" rel="noopener noreferrer">{label} ↗</a>)}</p>
  </aside>;
}
const cited = (text: string) => text.includes(unverified) || /(?:\bm\.|\bmd\.|madde)\s*\d|\d+\.\s*madde|yargıtay|danıştay|dairesi/iu.test(text);
/** Verildiğinde yalnız ekrandaki görünüm değişir; yanıt metni etiketli kalır. */
export const RealValues = createContext<Vault | null>(null);
export const Answer = memo(function Answer({ text, bare = false, labels = false }: { text: string; bare?: boolean; labels?: boolean }) {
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
    const rendered = renderAnswer(body, labels);
    // Nesne sabit kalır; yoksa panel açılınca metin yeniden yazılır ve odak, açan düğmeye dönemez.
    return { __html: vault ? restoreHtml(rendered, vault) : rendered };
  }, [body, labels, vault]);
  return <>{!bare && (found || cited(body)) && <Notice missing={found && !body} />}{body && <div className="hai-markdown" onClick={openLaw} dangerouslySetInnerHTML={html} />}{law && <LawPanel target={law} close={() => setLaw(null)} />}</>;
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

import { answerSections, detectedDates, readReview, structuredReview } from '@/lib/hukuk-ai/review';
const [shortName,basisName,riskName,nextName]=answerSections;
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

export function AnswerCard({text}:{text:string}){
 const table=useMemo(()=>readTable(text),[text]);
 if(table)return <div className="space-y-3">
   <Notice/>
   {table.before&&<Answer bare text={table.before}/>}
   <ContractTable rows={table.rows}/>
   {table.after&&<Answer bare text={table.after}/>}
 </div>;
 return <SectionCard text={text}/>;
}
function SectionCard({text}:{text:string}){
 const [analysis,dates,risks,missing,law,decisions]=readReview(text);
 const [summary,...detail]=analysis.split(/\n\s*\n/);
 if(!structuredReview(text))return <Answer text={text}/>;
 const notes=stripNotices(text).found||cited(sanitizeCitations(text));
 return <div className="space-y-3">
   {notes&&<Notice missing={!summary.trim()}/>}
   {summary.trim()&&<section><h2 className="hai-h">{shortName}</h2><Answer bare text={summary}/>{detail.length>0&&<Answer bare text={detail.join('\n\n')}/>}</section>}
   {(law||decisions)&&<section><h2 className="hai-h">{basisName}</h2><Answer bare labels text={[law,decisions].filter(Boolean).join('\n')}/></section>}
   <section><h2 className="hai-h">{riskName}</h2><Answer bare text={risks||'Bu yanıtta belirtilmedi.'}/></section>
   <section><h2 className="hai-h">{nextName}</h2><Answer bare text={[missing&&'Eksik bilgileri tamamlayın.\n'+missing,dates&&'Tarihleri kontrol edin.\n'+dates].filter(Boolean).join('\n\n')||'Atıfları resmî kaynaklardan kontrol edin.'}/></section>
 </div>;
}
