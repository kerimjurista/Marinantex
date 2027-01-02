import { splitSentences } from './sentences';
const key = (s:string) => s.trim().toLocaleLowerCase('tr-TR').replace(/[–—]/gu, '-').replace(/[.!?…]+$/u, '').replace(/\s+/gu,' ');

/** Kaynakta özet yoksa kullanılan metin; ekranda boş bir özet kutusu gösterilmez. */
export const NO_SUMMARY = 'Ayrıntılar için kaynak metni açın.';

// Özet yerine sayfa menüsünden veya ek dosya adından gelen metinler.
const PAGE_CHROME = /^ek dosya:|^merkezler ve komisyonlar/u;

// Başlık ve kurum adı çıkarıldığında geriye bilgi kalmayan cümle, kullanıcıya yeni bir şey söylemez.
// "Adalet, Hakimler, Savcılar, UYAP, …": sitenin arama motorları için yazdığı sözcük listesi.
const keywordList = (text:string) => { const parts=text.split(','); return parts.length>=7 && text.split(/\s+/).length/parts.length<3; };

export function repeatsHeadline(sentence:string, title:string, source:string){
  const text=key(sentence);
  return PAGE_CHROME.test(text) || keywordList(text) || (text.includes(key(title)) &&
    text.replaceAll(key(title),' ').replaceAll(key(source),' ').trim().length<25);
}

export function newsCopy(headline:string, text:string, source:string){
  const parts=headline.split(/\s+[–—-]\s+/u);
  while(parts.length>1 && key(parts[parts.length-1])===key(source))parts.pop();
  while(parts.length>1 && key(parts[0])===key(source))parts.shift();
  const title = parts.join(' – ').trim() || source;
  const seen = new Set([key(title),key(headline),key(source),key('Kaynak kurum: '+source)]);
  // Başlıktaki "San. ve. Tic." gibi kısaltmalar cümle sayılmasın diye başlık, bölmeden önce çıkarılır.
  const body = repeatsHeadline(text,title,source) ? '' : [headline,title].reduce((rest,own)=>rest.startsWith(own)?rest.slice(own.length).trim():rest, text.trim());
  const sentences = splitSentences(body).filter(sentence=>{
    const id=key(sentence);
    if(!id || seen.has(id) || repeatsHeadline(sentence,title,source))return false;
    seen.add(id);
    return true;
  });
  return {title,summary:sentences.join(' ').trim() || NO_SUMMARY};
}
