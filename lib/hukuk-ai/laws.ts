export const laws=[
 {title:'TBK m. 344',url:'https://www.mevzuat.gov.tr/MevzuatMetin/1.5.6098.htm#:~:text=MADDE%20344',snippet:'tüketici fiyat endeksindeki oniki aylık ortalamalara göre değişim oranını geçmemek koşuluyla',pattern:/kira.{0,35}(artış|zamm|zam sınır)|tbk\s*(?:m\.?)?\s*344\b/iu},
 {title:'HMK m. 317',url:'https://www.mevzuat.gov.tr/mevzuatmetin/1.5.6100.pdf#:~:text=MADDE%20317',snippet:'Cevap süresi, dava dilekçesinin davalıya tebliğinden itibaren iki haftadır.',pattern:/hmk\s*(?:m\.?)?\s*317\b|basit yargılama.{0,60}cevap/iu},
];
export function legalContext(q:string){
 return laws.filter(l=>l.pattern.test(q.toLocaleLowerCase('tr-TR'))).map(({title,url,snippet})=>({title,url,snippet}));
}
