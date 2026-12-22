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
// Yanıtın bütün görünümlerinde aynı bölüm adları aynı sırayla kullanılır.
export const answerSections = ['Kısa cevap','Dayanak','Riskler','Sonraki adım'] as const;
export function structuredReview(text:string){
 return text.split('\n').some(line=>/^#{2,4}\s/.test(line)&&sections.includes(line.replace(/^#{2,4}\s+/,'').trim()));
}
// Yanıtta geçen tarih ve süreler; cümle tekrarlanmaz, yalnız ifadenin kendisi listelenir.
const months='Ocak|Şubat|Mart|Nisan|Mayıs|Haziran|Temmuz|Ağustos|Eylül|Ekim|Kasım|Aralık';
const count='\\d+|bir|iki|üç|dört|beş|altı|yedi|sekiz|dokuz|on(?:\\s?(?:bir|iki|üç|dört|beş))?|yirmi|otuz|kırk|altmış|doksan';
const moment=new RegExp('(?<![\\p{L}\\d])(?:\\d{1,2}[./]\\d{1,2}[./]\\d{4}|\\d{1,2}\\s+(?:'+months+')(?:\\s+\\d{4})?|(?:'+count+')\\s+(?:iş günü|gün|hafta|ay|yıl)(?=(?:l[iıuü]k|d[ıiuü]r|[ıiuü]n?|d[ae]n?|[ae])?(?:\\P{L}|$)))','giu');
export function detectedDates(text:string){
 const seen=new Map<string,string>();
 for(const m of text.matchAll(moment)){
   const value=m[0].replace(/\s+/g,' ').trim(),key=value.toLocaleLowerCase('tr-TR');
   if(!seen.has(key))seen.set(key,value);
 }
 return [...seen.values()];
}
export function readReview(text:string){
 const values=sections.map(()=>[] as string[]);
 let current=0;
 for(const line of sanitizeCitations(text).split('\n')){
   const index=sections.indexOf(line.replace(/^#{2,4}\s+/,'').trim());
   if(index>=0 && line.startsWith('#')) current=index;
   else {
     const clean=line.replaceAll(directions,'').replace(/Bu konuda doğrulanmış bilgim yok\.?/giu,'').trimEnd();
     // Doğrulanmamış atıf satırı atılmaz; arayüzde etiketle gösterilir.
     if(current>=4 && !clean.replace(/[-*\s]/g,''))continue;
     if(current===0 && !clean.trim() && line.trim() && !values[0].length)continue;
     values[current].push(clean);
   }
 }
 return values.map(lines=>lines.join('\n').trim());
}

// Never put a raw question or a document fragment into a URL.
export function caseSearchUrl(question:string){
 const q=question.toLocaleLowerCase('tr-TR');
 const topic=['iki haklı ihtar','kira artışı','kira tespiti','işe iade','kıdem tazminatı','kira','tahliye','boşanma','nafaka','zamanaşımı','tazminat','miras','sözleşme'].find(t=>q.includes(t));
 return '/tools/kaynak-ictihat-arama?tab=ictihat'+(topic?'&q='+encodeURIComponent(topic):'');
}
