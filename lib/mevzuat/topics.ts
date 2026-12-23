/** Konudan maddeye elle hazırlanmış küçük eşleme. Her satır lib/mevzuat/data içindeki madde metnine bakılarak kuruldu. */
const kira = 'kira|kiracı|kiralanan|tahliye|konut|işyeri';
const topics: [topic: string, pattern: RegExp, ...articles: string[]][] = [
  ['Ödeme emrine itiraz', /ödeme emri\p{L}*.{0,40}itiraz|itiraz.{0,40}ödeme emri|icra takibi\p{L}*.{0,20}itiraz/u, '2004:62', '2004:66'],
  ['İtirazın iptali', /itirazın iptali/u, '2004:67'],
  ['İtirazın kaldırılması', /itirazın (?:kesin (?:olarak )?)?kaldırılması/u, '2004:68'],
  ['İcra memurunun işlemini şikâyet', /(?:icra|haciz)\p{L}*.{0,40}ş[iı]k[aâ]yet|ş[iı]k[aâ]yet.{0,30}icra (?:müdür|memur|daire)/u, '2004:16'],
  ['İhtiyati haciz', /ihtiyat[iî] haci?z/u, '2004:257'],
  ['Kira artışı', /kira.{0,35}(?:artış|artır|zamm|zam (?:oran|sınır))|kira bedelinin belirlenmesi/u, '6098:344'],
  ['Kiracının temerrüdü', /kiracı\p{L}*.{0,30}temerrü|kira(?:sını|yı| bedelini| borcunu)?.{0,15}öden?m(?:e[ydmz]|iy)/u, '6098:315'],
  ['Kira süresinin uzaması ve bildirimle sona erme', /on yıllık uzama|uzama süresi|kira sözleşmesi\p{L}*.{0,30}(?:uzar|uzama|bildirimle|sona er)/u, '6098:347'],
  ['Gereksinim nedeniyle tahliye', new RegExp('(?:ihtiyaç|gereksinim)\\p{L}*.{0,30}(?:' + kira + ')|(?:' + kira + ').{0,30}(?:ihtiya|gereksinim)', 'u'), '6098:350', '6098:351'],
  ['Tahliye taahhüdü ve iki haklı ihtar', /tahliye taahhüd|iki haklı ihtar/u, '6098:352'],
  ['Haksız fiilde zamanaşımı', /haksız fiil\p{L}*.{0,40}zamanaşımı|zamanaşımı.{0,40}haksız fiil/u, '6098:72'],
  ['Alacakta genel zamanaşımı', /(?:alaca[kğ]|genel|sözleşme)\p{L}*.{0,25}zamanaşımı/u, '6098:146', '6098:147'],
  ['Ücret alacağında zamanaşımı', /(?:ücret|fazla (?:çalışma|mesai))\p{L}*.{0,30}zamanaşımı/u, '4857:32'],
  ['Fazla çalışma', /fazla (?:çalışma|mesai)/u, '4857:41'],
  ['İhbar süresi', /ihbar (?:süre|tazminat)|bildirim süre\p{L}*.{0,30}(?:işçi|işveren|iş sözleşme)/u, '4857:17'],
  ['İşe iade', /işe iade|geçersiz fesih|feshin geçersizliği/u, '4857:18', '4857:20', '4857:21'],
  ['İşçinin haklı nedenle feshi', /işçi\p{L}*.{0,20}haklı neden\p{L}*.{0,20}fes[ih]/u, '4857:24'],
  ['İşverenin haklı nedenle feshi', /işveren\p{L}*.{0,20}haklı neden\p{L}*.{0,20}fes[ih]/u, '4857:25'],
  ['Yıllık izin', /yıllık (?:ücretli )?izin/u, '4857:53'],
  ['Basit yargılamada cevap süresi', /basit yargılama.{0,60}cevap|cevap.{0,40}basit yargılama/u, '6100:317'],
  ['Cevap dilekçesi süresi', /cevap (?:dilekçesi\p{L}*.{0,20})?süresi/u, '6100:127'],
  ['İhtiyati tedbir', /ihtiyat[iî] tedbir/u, '6100:389'],
  ['Hukuk davasında istinaf süresi', /^(?!.*(?:ceza|sanık|icra|idar[iî])).*(?:istinaf\p{L}*.{0,20}süre|süre.{0,20}istinaf)/su, '6100:345'],
  ['Hukuk davasında temyiz süresi', /^(?!.*(?:ceza|sanık|icra|idar[iî])).*(?:temyiz\p{L}*.{0,20}süre|süre.{0,20}temyiz)/su, '6100:361'],
  ['Ceza davasında istinaf süresi', /(?:ceza|sanık).{0,60}istinaf|istinaf.{0,60}(?:ceza (?:dava|mahkeme)|sanık)/u, '5271:273'],
  ['Tutuklama', /tutuklama (?:neden|karar|şart)|tutukluluk\p{L}*.{0,20}itiraz/u, '5271:100', '5271:104'],
  ['Kovuşturmaya yer olmadığı kararına itiraz', /kovuşturmaya yer olmadığı|takipsizlik/u, '5271:173'],
  ['İdari para cezasına itiraz', /idar[iî] para ceza/u, '5326:27'],
];
export const topicList = topics.map(([topic, , ...articles]) => ({ topic, articles }));
/** "6098:344" biçiminde madde kimlikleri. */
export function topicArticles(text: string): string[] {
  const lower = text.toLocaleLowerCase('tr-TR').replace(/\s+/g, ' ');
  return [...new Set(topics.filter(([, pattern]) => pattern.test(lower)).flatMap(([, , ...articles]) => articles))];
}
