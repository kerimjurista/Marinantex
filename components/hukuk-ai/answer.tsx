import {caution, sanitizeCitations, stripNotices, unverified} from '@/lib/hukuk-ai/guard';
import { renderAnswer, citations, rulings, type Citation } from '@/lib/hukuk-ai/markdown';
import {appealLaw,laws} from '@/lib/hukuk-ai/laws';
import { memo, useMemo, useState } from 'react';
import type { Source } from '@/lib/hukuk-ai/context';
const verify = [
  ['Mevzuat Bilgi Sistemi', 'https://www.mevzuat.gov.tr/'],
  ['Yargıtay Karar Arama', 'https://karararama.yargitay.gov.tr/'],
  ['UYAP Emsal', 'https://emsal.uyap.gov.tr/'],
  ['Resmî Gazete', 'https://www.resmigazete.gov.tr/'],
];
// Sistem notları yanıt metnine gömülmez; bu ayrı bilgi kutusunda gösterilir.
export function Notice({ missing = false }: { missing?: boolean }) {
  return <aside role="note" className="hai-notice mb-3 rounded-lg border border-sky-300 bg-sky-50 p-3 text-sm text-sky-950">
    <p>ⓘ {missing ? 'Bu konuda sistemde doğrulanmış bir kaynak yok. ' : ''}{caution}</p>
    <p className="mt-1 flex flex-wrap gap-x-3">{verify.map(([label, url]) => <a key={url} className="underline" href={url} target="_blank" rel="noopener noreferrer">{label} ↗</a>)}</p>
  </aside>;
}
const cited = (text: string) => text.includes(unverified) || /(?:\bm\.|\bmd\.|madde)\s*\d|\d+\.\s*madde|yargıtay|danıştay|dairesi/iu.test(text);
export const Answer = memo(function Answer({ text, bare = false, labels = false }: { text: string; bare?: boolean; labels?: boolean }) {
  const { body, found } = useMemo(() => stripNotices(sanitizeCitations(text)), [text]);
  const html = useMemo(() => renderAnswer(body, labels), [body, labels]);
  return <>{!bare && (found || cited(body)) && <Notice missing={found && !body} />}{body && <div className="hai-markdown" dangerouslySetInnerHTML={{ __html: html }} />}</>;
});
export function Sources({ items }: { items: Source[] }) {
  return (
    <>
      {items.length ? (
        items.map((s) => (
          <div key={s.url}>
            {[...laws,appealLaw].filter(l=>l.url===s.url && l.snippet===s.snippet).map(l=><a key={l.title} href={l.url} target="_blank" rel="noreferrer">{l.title} · Doğrulandı · Kesit ↗</a>)}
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
      <h4>Bağımsız doğrulama</h4>
      {Object.entries({
        'Mevzuat Bilgi Sistemi': 'https://www.mevzuat.gov.tr/',
        'Resmî Gazete': 'https://www.resmigazete.gov.tr/',
        Yargıtay: 'https://karararama.yargitay.gov.tr/',
        Danıştay: 'https://karararama.danistay.gov.tr/',
        'Anayasa Mahkemesi': 'https://kararlarbilgibankasi.anayasa.gov.tr/',
        'UYAP Emsal': 'https://emsal.uyap.gov.tr/',
        'Rekabet Kurumu': 'https://www.rekabet.gov.tr/',
        KVKK: 'https://www.kvkk.gov.tr/',

      }).map(([label, url]) => (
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
 const row=(c:Citation)=><li key={c.url+c.label}><a target="_blank" rel="noreferrer" title={laws.find(l=>c.label.replace(/\s+/g,' ').startsWith(l.title))?.snippet} href={c.url}>{c.label} ↗</a> <b>{c.verified?'✓ Doğrulandı':'⚠ Doğrulanmadı'}</b></li>;
 return <>
 <nav className="flex flex-wrap gap-2" aria-label="İnceleme bölümleri">{[basisName,nextName].map(name=><button type="button" aria-pressed={tab===name} key={name} onClick={()=>setTab(name)}>{name}</button>)}</nav>
 {tab===basisName?<section aria-label={basisName}>
   <h4>Mevzuat</h4>{statutes.length?<ul>{statutes.map(row)}</ul>:<p>Bu yanıtta madde atfı yok.</p>}
   <h4>İçtihat</h4>{decisions.length?<ul>{decisions.map(row)}</ul>:<p>Bu yanıtta karar atfı yok.</p>}
   {documents.length>0&&<><h4>İncelenen belgeler</h4><ul>{documents.map((name,i)=><li key={i}>{name}</li>)}</ul></>}
   <Sources items={items}/>
 </section>:<section aria-label={nextName}>
   <h4>Tespit edilen tarih ve süreler</h4>{dates.length?<ul>{dates.map(d=><li key={d}>{d}</li>)}</ul>:<p>Bu yanıtta tarih veya süre yok.</p>}
 </section>}
 </>;
}

export function AnswerCard({text}:{text:string}){
 const [analysis,dates,risks,missing,law,decisions]=readReview(text);
 const [summary,...detail]=analysis.split(/\n\s*\n/);
 if(!structuredReview(text))return <Answer text={text}/>;
 const notes=stripNotices(text).found||cited(sanitizeCitations(text));
 return <div className="space-y-3">
   {notes&&<Notice missing={!summary.trim()}/>}
   {summary.trim()&&<section><h4>{shortName}</h4><Answer bare text={summary}/>{detail.length>0&&<Answer bare text={detail.join('\n\n')}/>}</section>}
   {(law||decisions)&&<section><h4>{basisName}</h4><Answer bare labels text={[law,decisions].filter(Boolean).join('\n')}/></section>}
   <section><h4>{riskName}</h4><Answer bare text={risks||'Bu yanıtta belirtilmedi.'}/></section>
   <section><h4>{nextName}</h4><Answer bare text={[missing&&'Eksik bilgileri tamamlayın.\n'+missing,dates&&'Tarihleri kontrol edin.\n'+dates].filter(Boolean).join('\n\n')||'Atıfları resmî kaynaklardan kontrol edin.'}/></section>
 </div>;
}
