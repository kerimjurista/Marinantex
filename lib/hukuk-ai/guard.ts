export const official = {
  'Mevzuat Bilgi Sistemi':'https://www.mevzuat.gov.tr/',
  'Yargıtay':'https://karararama.yargitay.gov.tr/',
  'UYAP Emsal':'https://emsal.uyap.gov.tr/',
  'Resmî Gazete':'https://www.resmigazete.gov.tr/',
};
export const tbk='https://www.mevzuat.gov.tr/MevzuatMetin/1.5.6098.htm';
export const caution='Bu yanıttaki madde ve karar atıflarını resmî kaynaktan doğrulayın.';
export const directions='Bu konuda doğrulanmış bilgim yok. Karar metni için Yargıtay Karar Arama veya UYAP Emsal’de konu ve tarih araması yapın. Kanunlar için Mevzuat Bilgi Sistemi ile Resmî Gazete’yi kontrol edin.';
export const instructions='Türkçe hukuk terimlerini doğru yaz. Daire, esas veya karar numarası ya da karar tarihi üretme. Resmî metin sağlanmadıkça maddeyi tırnak içinde aktarma. Kaynaksız istisna ve mahkeme görüşü ileri sürme. Emin değilsen şu yönlendirmeyi kullan: '+directions;
const reference=/(?:\d{4}\s*\/\s*\d+\s*(?:[EK]\b\.?|esas|karar)|(?:[EK]\.|esas(?:\s+no)?|karar(?:\s+no)?)\s*[:.]?\s*\d{4}\s*\/\s*\d+|(?:esas|karar)\s+no\s*[:.]?\s*\d+|\d+\.\s*(?:hukuk|ceza)\s+dairesi|yargıtay.{0,60}\d{4}\s*\/\s*\d+)/iu;
export function sanitizeCitations(text:string, verified:readonly string[]=[]){
  return text.split('\n').map(line=>{
    const plain=line.replace(/[*_`]/g,'').trim();
    if(verified.some(source=>source.includes(plain)))return line;
    if(reference.test(plain)||/(?:yargıtay|danıştay).{0,80}(?:yaklaşım|yerleşik|tarihli|göre|içtihad)/iu.test(plain)||
      /(?:madde|kanun|[A-Z]{2,}\s*m\.|hükmü).{0,80}["“]|^>\s*/iu.test(plain))
      return '[doğrulanmadı] '+directions;
    return line;
  }).join('\n');
}
export function localAnswer(question:string){
 const q=question.toLocaleLowerCase('tr-TR');
 if(/yargıtay|danıştay|içtihat/.test(q)&&(/karar|esas|örnek|numara/.test(q)||/20\d\d/.test(q)))return directions;
 if(/kira.{0,35}(artış|zamm|zam sınır)|tbk\s*(?:m\.?)?\s*344/.test(q))
 return 'TBK m. 344 uyarınca konut ve çatılı işyeri kiralarında yenileme artışı için genel ölçüt, önceki kira yılındaki TÜFE’nin oniki aylık ortalamalara göre değişim oranıdır.\n\nBeş yıldan uzun veya beş yıldan sonra yenilenen sözleşmelerde hâkim, bu oranla birlikte taşınmazın durumunu ve emsal kiraları hakkaniyet çerçevesinde değerlendirir. Yabancı para, özel dönemler ve istisnalar için güncel hükmü ayrıca kontrol edin.\n\nKaynak: TBK m. 344';
 return null;
}
