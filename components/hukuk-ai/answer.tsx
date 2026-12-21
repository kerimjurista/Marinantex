import {caution, sanitizeCitations, stripNotices, unverified} from '@/lib/hukuk-ai/guard';
import { renderAnswer, citations } from '@/lib/hukuk-ai/markdown';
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
export const Answer = memo(function Answer({ text, bare = false }: { text: string; bare?: boolean }) {
  const { body, found } = useMemo(() => stripNotices(sanitizeCitations(text)), [text]);
  const html = useMemo(() => renderAnswer(body), [body]);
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

import { readReview, sections } from '@/lib/hukuk-ai/review';
export function Review({text,items,documents}:{text:string;items:Source[];documents:string[]}){
 const [tab,setTab]=useState(0);
 const values=readReview(text);
 const found=citations(text);
 return <>
 <nav className="flex flex-wrap gap-2" aria-label="İnceleme bölümleri">{['Kaynaklar','Riskler','Tarihler','Eksikler'].map((name,i)=><button aria-pressed={tab===i} key={name} onClick={()=>setTab(i)}>{name}</button>)}</nav>
 {tab===0&&<>{documents.length>0&&<p>İncelenen belgeler · {documents.join(', ')}</p>}</>}
 {tab===0&&found.map(c=>{
   const law=laws.find(l=>c.label.replace(/\s+/g,' ').startsWith(l.title));
   return <p key={c.url}><a target="_blank" rel="noreferrer" title={law?.snippet} href={c.url}>{c.label} ↗</a> <b>{c.verified?'✓ Doğrulandı':'⚠ Doğrulanmadı'}</b></p>;
 })}
 {text.includes('[doğrulanmadı]') && <p>Karar veya alıntı · Doğrulanmadı</p>}
 {sections.map((name,i)=>i>0 && [0,2,1,3,0,0][i]===tab && (i<4||values[i])&&<section key={name}><h4>{name}</h4><Answer bare text={values[i]||'Bu yanıtta belirtilmedi.'}/></section>)}
 {tab===0&&<Sources items={items}/>}
 </>;
}

export function AnswerCard({text}:{text:string}){
 const [analysis,dates,risks,missing,law,rulings]=readReview(text);
 const structured=text.startsWith('### Hukuki değerlendirme');
 const [summary,...detail]=analysis.split(/\n\s*\n/);
 if(!structured)return <Answer text={text}/>;
 const notes=stripNotices(text).found||cited(sanitizeCitations(text));
 return <div className="space-y-3">
   {notes&&<Notice missing={!summary.trim()}/>}
   {summary.trim()&&<section><h4>Kısa cevap</h4><Answer bare text={summary}/>{detail.length>0&&<Answer bare text={detail.join('\n\n')}/>}</section>}
   {(law||rulings)&&<section><h4>Dayanak</h4><Answer bare text={[law,rulings].filter(Boolean).join('\n')}/></section>}
   <section><h4>Riskler</h4><Answer bare text={risks||'Bu yanıtta belirtilmedi.'}/></section>
   <section><h4>Sonraki adım</h4><Answer bare text={[missing&&'Eksik bilgileri tamamlayın.\n'+missing,dates&&'Tarihleri kontrol edin.\n'+dates].filter(Boolean).join('\n\n')||'Atıfları resmî kaynaklardan kontrol edin.'}/></section>
 </div>;
}
