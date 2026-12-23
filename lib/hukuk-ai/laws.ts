// Kanun metni burada tutulmaz: lib/mevzuat/data tek kaynaktır. Buradaki yanıtlar o metne bakan testlerle korunur.
export function appealDeadline(question:string, previous?:{question:string;answer:string}){
 const q=question.toLocaleLowerCase('tr-TR');
 if(!/süre|kaç gün|ne kadar zaman|ne zamana kadar/.test(q)||/dilekçe|taslak|istinaf|temyiz|ödeme|zamanaşımı/.test(q))return null;
 const topic=/\b5326\b|kabahatler kanunu|idar[iî] para ceza/u;
 const follow=/^(?:peki[ ,]*)?(?:(?:bunun|bu durumda|buna|bunda) )?(?:başvuru|itiraz|süre|kaç gün)/u;
 if(!topic.test(q)&&!(follow.test(q)&&previous&&topic.test((previous.question+' '+previous.answer).toLocaleLowerCase('tr-TR'))))return null;
 return '5326 sayılı Kabahatler Kanunu m. 27/1 kapsamında idari para cezasına karşı genel başvuru süresi **15 gündür**. Süre, kararın tebliği veya tefhimi tarihinden itibaren hesaplanır. Özel kanunda farklı bir başvuru yolu veya süre bulunabilir. Kararın kanun yolu bildirimini ve ilgili özel düzenlemeyi kontrol edin.';
}
