import { caseTopics, sanitizeCitations, directions, unverified } from './guard';
import { lawNote } from '@/lib/mevzuat/cite';
export const sections = ['Hukuki değerlendirme','Önemli tarihler','Riskler','Eksik bilgiler','Mevzuat','İçtihat'];
/** Bölüm yalnız yanıtı değiştirecek bilgiyi sorar; ekranda her madde tıklanabilir bir sorudur. */
export const missingRule='“Eksik bilgiler” bölümüne yalnız öğrenildiğinde süreyi, mercii, uygulanacak hükmü veya sonucu değiştirecek bilgiyi yaz. En çok üç madde yaz; her madde tek bir kısa soru olsun (örnek: “Tebliğ tarihi nedir?”). Soruda veya sohbette verilmiş bilgiyi, ad, kimlik, adres ve iletişim bilgisini sorma. Yanıt değişmeyecekse bu bölümü boş bırak. Kullanıcı eksik bir bilgiyi sonradan verirse önceki soruyu bu bilgiyle yeniden yanıtla.';
/** Boş kalması gereken bölüm genel sözlerle doldurulmasın diye her bölümün ne istediği ayrıca söylenir. */
const hints:Record<string,string>={
 'Önemli tarihler':'Yalnız avukatın takip edeceği süreler. Her madde süreyi, başlangıç olayını ve yapılacak işlemi birlikte yazsın (örnek: “Tebliğden itibaren iki hafta: istinaf dilekçesi”). Tek başına tarih yazma. Yoksa boş bırak.',
 'Riskler':'Yalnız bu olaya özgü, hak kaybına yol açabilecek durum ve sonucu. En çok üç madde. Yanıtı yineleyen veya her dosyaya uyan genel uyarı yazma. Yoksa boş bırak.',
 'Eksik bilgiler':missingRule,
 'Mevzuat':'Yalnız yanıtta dayanılan maddeler, kanun adı ve madde numarasıyla.',
 'İçtihat':'Yalnız bu konuda hangi dairede ve hangi sözcüklerle arama yapılacağı. Karar künyesi yazma. Yanıt için içtihat gerekmiyorsa boş bırak.',
};
export const reviewSchema={
  type:'OBJECT', required:sections,
  properties:Object.fromEntries(sections.map((heading,i)=>[heading,i?{type:'ARRAY',items:{type:'STRING'},...(hints[heading]?{description:hints[heading]}:{})}:{type:'STRING'}]))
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
export const answerSections = ['Kısa cevap','Ayrıntı','Dayanak','Riskler','Sonraki adım'] as const;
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

/** label: düğmede görünen soru. draft: soru kutusuna yazılan başlangıç; kullanıcı yanıtını arkasına ekler. */
export type Ask={label:string;draft:string};
const personal=/(?<!\p{L})(?:ad[ıi]? soyad|kimlik|tckn|t\.?c\.? |iban|telefon|e-?posta|(?:açık |tebligat |ev |iş )?adres[iı](?:\s+nedir)?\??$)/u;
const nothing=/^(?:yok(?:tur)?|eksik bilgi (?:yok|bulunm)\p{L}*|belirtilmemiş|bulunm\p{L}+)\.?$/u;
const measured=/(?:tarihi|süresi|tutarı|bedeli|miktarı|oranı|türü|sayısı|değeri|ücreti|kıdemi|niteliği|konusu|gerekçesi|dayanağı|usulü|yeri|nedeni)$/u;
/** "Eksik bilgiler" maddelerini soruya çevirir. Soru olmayan uzun açıklama metin olarak kalır. */
export function missingAsks(text:string):{asks:Ask[];rest:string}{
 const asks:Ask[]=[],rest:string[]=[];
 for(const line of text.split('\n')){
   const item=line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/,'').replace(/\*\*/g,'').trim();
   const view=item.toLocaleLowerCase('tr-TR');
   if(!item||nothing.test(view)||personal.test(view))continue;
   const phrase=item.replace(/\s+nedir\?$/iu,'').replace(/\.$/,'');
   const question=phrase.endsWith('?');
   if(asks.length>2||item.length>110||item.includes(unverified)||/[.?!:;]\s/u.test(phrase)||(!question&&item.endsWith('.')&&phrase.length>60)){rest.push(line);continue;}
   const label=question?phrase:phrase!==item.replace(/\.$/,'')||measured.test(phrase)?phrase+' nedir?':phrase;
   if(!asks.some(ask=>ask.label===label))asks.push({label,draft:phrase+(question?' ':': ')});
 }
 return {asks,rest:rest.join('\n').trim()};
}

// Never put a raw question or a document fragment into a URL.
// Adrese yalnız bu listedeki sabit konu adı yazılır; kişi adı, maske etiketi veya dosya numarası geçemez.
export function caseSearchUrl(question:string,answer=''){
 const topic=[question,answer].map(text=>text.toLocaleLowerCase('tr-TR')).map(text=>caseTopics.find(t=>text.includes(t))).find(Boolean);
 return '/tools/kaynak-ictihat-arama?tab=ictihat'+(topic?'&q='+encodeURIComponent(topic):'');
}
/** Yanıt yargı kararına dayanıyor veya hâkimin takdirine bağlıysa arama bağlantısı gösterilir. */
export function needsCases(turn:{question:string;answer:string;mode:string}){
 if(turn.answer.includes(lawNote))return false;
 if(turn.mode==='İçtihat araştır'||readReview(turn.answer)[5]||turn.answer.includes(unverified))return true;
 return /yargıtay|danıştay|anayasa mahkemesi|içtih[aâ]t|içtihad|emsal karar|yerleşik (?:uygulama|karar)|genel kurulu|hakkaniyet|takdir yetkisi|hâkimin takdir|somut olayın özellik/u.test((turn.question+' '+turn.answer).toLocaleLowerCase('tr-TR'));
}
