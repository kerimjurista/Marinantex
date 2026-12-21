export const laws=[
 {title:'TBK m. 344',url:'https://www.mevzuat.gov.tr/MevzuatMetin/1.5.6098.htm#:~:text=MADDE%20344',snippet:'tüketici fiyat endeksindeki oniki aylık ortalamalara göre değişim oranını geçmemek koşuluyla',pattern:/kira.{0,35}(artış|zamm|zam sınır)|tbk\s*(?:m\.?)?\s*344\b/iu},
 {title:'HMK m. 317',url:'https://www.mevzuat.gov.tr/mevzuatmetin/1.5.6100.pdf#:~:text=MADDE%20317',snippet:'Cevap süresi, dava dilekçesinin davalıya tebliğinden itibaren iki haftadır.',pattern:/hmk\s*(?:m\.?)?\s*317\b|basit yargılama.{0,60}cevap/iu},
];
export function legalContext(q:string){
 return laws.filter(l=>l.pattern.test(q.toLocaleLowerCase('tr-TR'))).map(({title,url,snippet})=>({title,url,snippet}));
}

export const appealLaw = {
  title:'Kabahatler Kanunu m. 27/1',
  url:'https://www.mevzuat.gov.tr/mevzuatmetin/1.5.5326.pdf#page=8',
  snippet:'kararın tebliği veya tefhimi tarihinden itibaren en geç onbeş gün içinde',
};
export function appealDeadline(question:string, previous?:{question:string;answer:string}){
 const q=question.toLocaleLowerCase('tr-TR');
 if(!/süre|kaç gün|ne kadar zaman|ne zamana kadar/.test(q)||/dilekçe|taslak|istinaf|temyiz|ödeme|zamanaşımı/.test(q))return null;
 const topic=/\b5326\b|kabahatler kanunu|idar[iî] para ceza/u;
 const follow=/^(?:peki[ ,]*)?(?:(?:bunun|bu durumda|buna|bunda) )?(?:başvuru|itiraz|süre|kaç gün)/u;
 if(!topic.test(q)&&!(follow.test(q)&&previous&&topic.test((previous.question+' '+previous.answer).toLocaleLowerCase('tr-TR'))))return null;
 return '5326 sayılı Kabahatler Kanunu m. 27/1 kapsamında idari para cezasına karşı genel başvuru süresi **15 gündür**. Süre, kararın tebliği veya tefhimi tarihinden itibaren hesaplanır. Özel kanunda farklı bir başvuru yolu veya süre bulunabilir. Kararın kanun yolu bildirimini ve ilgili özel düzenlemeyi kontrol edin.';
}
