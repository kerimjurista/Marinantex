import { sanitizeCitations, directions } from './guard';
export const sections = ['Hukuki değerlendirme','Önemli tarihler','Riskler','Eksik bilgiler','Mevzuat','İçtihat'];
export const reviewSchema={
  type:'OBJECT', required:sections,
  properties:Object.fromEntries(sections.map((heading,i)=>[heading,i?{type:'ARRAY',items:{type:'STRING'}}:{type:'STRING'}]))
};
export function formatReview(raw:string){
  const clean=raw.trim().replace(/^```(?:json)?\s*|\s*```$/gi,'');
  if(!clean.startsWith('{')){
    const text=sanitizeCitations(raw);
    return text.trim()===directions ? text : text.replaceAll(directions,'').trim()||directions;
  }
  try{
    const obj=JSON.parse(clean);
    if(typeof obj[sections[0]]!=='string'||!obj[sections[0]].trim())return directions;
    return sections.map((h,i)=>{
      const value=obj[h];
      const text=i===0?value:Array.isArray(value)?value.filter(v=>typeof v==='string').map(v=>'- '+v).join('\n'):'';
      return text?'### '+h+'\n'+sanitizeCitations(text):'';
    }).filter(Boolean).join('\n\n');
  }catch{return directions;}
}
export function readReview(text:string){
 const values=sections.map(()=>[] as string[]);
 let current=0;
 for(const line of sanitizeCitations(text).split('\n')){
   const index=sections.indexOf(line.replace(/^#{2,4}\s+/,'').trim());
   if(index>=0 && line.startsWith('#')) current=index;
   else {
     const clean=line.replaceAll(directions,'').replace(/Bu konuda doğrulanmış bilgim yok\.?/giu,'').trimEnd();
     if(current>=4 && (!clean.replace(/[-*\s]/g,'') || clean.includes('[doğrulanmadı]')))continue;
     if(current===0 && !clean.trim() && line.trim() && !values[0].length)continue;
     values[current].push(clean);
   }
 }
 if(!values[0].join('').trim())values[0]=['Bu konuda doğrulanmış bilgim yok.'];
 return values.map(lines=>lines.join('\n').trim());
}

// Never put a raw question or a document fragment into a URL.
export function caseSearchUrl(question:string){
 const q=question.toLocaleLowerCase('tr-TR');
 const topic=['iki haklı ihtar','kira artışı','kira tespiti','işe iade','kıdem tazminatı','kira','tahliye','boşanma','nafaka','zamanaşımı','tazminat','miras','sözleşme'].find(t=>q.includes(t));
 return '/tools/kaynak-ictihat-arama?tab=ictihat'+(topic?'&q='+encodeURIComponent(topic):'');
}
