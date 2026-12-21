import {caution, sanitizeCitations} from '@/lib/hukuk-ai/guard';
import { renderAnswer } from '@/lib/hukuk-ai/markdown';
import {appealLaw,laws} from '@/lib/hukuk-ai/laws';
import { memo, useMemo, useState } from 'react';
import type { Source } from '@/lib/hukuk-ai/context';
export const Answer = memo(function Answer({ text }: { text: string }) {
  const html = useMemo(() => renderAnswer(sanitizeCitations(text)), [text]);
  return <>{/doğrulanmadı|doğrulanmış bilgim yok|\bm\.\s*\d|madde|[0-9]{4}\//i.test(text) && <p role="note" className="mb-3 rounded-lg border border-amber-400 bg-amber-50 p-3 text-sm text-amber-950">{caution}</p>}<div className="hai-markdown" dangerouslySetInnerHTML={{ __html: html }} /></>;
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

import { readReview, sections } from '@/lib/hukuk-ai/review';
import { tbk, localAnswer } from '@/lib/hukuk-ai/guard';
export function Review({text,items,documents}:{text:string;items:Source[];documents:string[]}){
 const [tab,setTab]=useState(0);
 const values=readReview(text);
 const citations=Array.from(new Set(text.match(/(?:TBK|HMK|TMK|TCK|İİK|KVKK)\s*(?:madde|m\.?)?\s*\d+(?:\/\d+)?/giu)||[]));
 return <>
 <nav className="flex flex-wrap gap-2" aria-label="İnceleme bölümleri">{['Kaynaklar','Riskler','Tarihler','Eksikler'].map((name,i)=><button aria-pressed={tab===i} key={name} onClick={()=>setTab(i)}>{name}</button>)}</nav>
 {tab===0&&<>{documents.length>0&&<p>İncelenen belgeler · {documents.join(', ')}</p>}</>}
 {tab===0&&citations.map(c=>{
   const trusted=text===localAnswer('TBK 344') && c==='TBK m. 344';
   const law=laws.find(l=>l.title===c);
   const url=law?law.url:trusted?tbk+'#:~:text=MADDE%20344':'https://www.google.com/search?q='+encodeURIComponent('site:mevzuat.gov.tr '+c);
   return <p key={c}><a target="_blank" rel="noreferrer" title={law?.snippet} href={url}>{c} ↗</a> <b>{trusted?'Doğrulandı':'Doğrulanmadı'}</b></p>;
 })}
 {text.includes('[doğrulanmadı]') && <p>Karar veya alıntı · Doğrulanmadı</p>}
 {sections.map((name,i)=>i>0 && [0,2,1,3,0,0][i]===tab && (i<4||values[i])&&<section key={name}><h4>{name}</h4><Answer text={values[i]||'Bu yanıtta belirtilmedi.'}/></section>)}
 {tab===0&&<Sources items={items}/>}
 </>;
}

export function AnswerCard({text}:{text:string}){
 const [analysis,dates,risks,missing,law,rulings]=readReview(text);
 const structured=text.startsWith('### Hukuki değerlendirme');
 const [summary,...detail]=analysis.split(/\n\s*\n/);
 if(!structured)return <Answer text={text}/>;
 return <div className="space-y-3">
   {text.includes("[doğrulanmadı]")&&<p role="note">{caution}</p>}
   <section><h4>Kısa cevap</h4><Answer text={summary}/>{detail.length>0&&<Answer text={detail.join('\n\n')}/>}</section>
   {(law||rulings)&&<section><h4>Dayanak</h4><Answer text={[law,rulings].filter(Boolean).join('\n')}/></section>}
   <section><h4>Riskler</h4><Answer text={risks||'Bu yanıtta belirtilmedi.'}/></section>
   <section><h4>Sonraki adım</h4><Answer text={[missing&&'Eksik bilgileri tamamlayın.\n'+missing,dates&&'Tarihleri kontrol edin.\n'+dates].filter(Boolean).join('\n\n')||'Atıfları resmî kaynaklardan kontrol edin.'}/></section>
 </div>;
}
