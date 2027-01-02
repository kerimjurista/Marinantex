import { describe, expect, it } from 'vitest';
import { groundPetition, objectionTargets, orderNote } from '@/lib/hukuk-ai/petition-guard';
import { articleAnswer, lawContext } from '@/lib/mevzuat/articles.server';
import { cites } from '@/lib/mevzuat/cite';
import { citations, renderAnswer } from '@/lib/hukuk-ai/markdown';
import { answerBlocks, plainDraft } from '@/lib/hukuk-ai/draft';
import { branchConflict, orderCheck, procedureNotes, topicArticles, type Branch } from '@/lib/mevzuat/topics';

export const form10 =
  'T.C. ANKARA 4. İCRA DAİRESİ 2026/1234 E. ÖDEME EMRİ (Örnek No: 10) Kambiyo senetlerine mahsus haciz yolu ile takiplerde. Alacaklı: [KİŞİ-1] Borçlu: [KİŞİ-2] Vergi dairesi: - Senet: 01.02.2026 vadeli bono. Borcun on gün içinde ödenmesi, itirazın beş gün içinde icra mahkemesine bildirilmesi ihtar olunur. Tebliğ tarihi 05.03.2026.';
export const form7 =
  'T.C. ANKARA 4. İCRA DAİRESİ ÖDEME EMRİ (Örnek No: 7) Alacaklı: [KİŞİ-1] Borçlu: [KİŞİ-2] Vergi dairesi: - Borcun sebebi: cari hesap alacağı. İtirazın yedi gün içinde icra dairesine bildirilmesi ihtar olunur. Tebliğ tarihi 05.03.2026.';
const has = (question: string, doc = '', branch?: Branch) => topicArticles(question, doc, branch);
const sent = async (question: string, doc = '', branch?: Branch) => (await lawContext(question, doc, branch)).law.map((item) => item.title.split(' — ')[0].replace(/ \(kopya.*/, ''));

describe('zorunlu testler', () => {
  it.each(['Kambiyo senedine dayalı ödeme emrine itiraz', 'Bono nedeniyle gelen ödeme emrine itiraz süresi', 'Çeke dayalı ödeme emrine nasıl itiraz edilir?', 'Poliçe için gelen ödeme emrine itiraz', 'Örnek no: 10 ödeme emrine itiraz süresi', 'Örnek 10 ödeme emrine itiraz'])('%s → 168 var, 62 yok', async (question) => {
    const law = await sent(question);
    expect(law).toContain('İİK m. 168');
    expect(law).not.toContain('İİK m. 62');
    expect(law).not.toContain('İİK m. 66');
  });
  it.each(['Bu belgeye karşı itiraz dilekçesi hazırla.', 'Özetle', 'Süre ne kadar?', 'Ödeme emrine itiraz süresi'])('örnek 10 belgesi, "%s" → 168 var, 62 yok', async (question) => {
    for (const doc of [form10, form10 + ' İİK m. 62 ve İİK m. 66 uyarınca itiraz edilmiştir.', 'x '.repeat(6000) + form10]) {
      const law = await sent(question, doc);
      expect(law).toContain('İİK m. 168');
      expect(law).not.toContain('İİK m. 62');
      expect(law).not.toContain('İİK m. 66');
    }
  });
  it('ilamsız sorusu ve örnek 7 belgesi → 62 var, 168 yok', async () => {
    for (const [question, doc] of [['İlamsız icra takibinde ödeme emrine itiraz süresi', ''], ['Örnek 7 ödeme emrine itiraz', ''], ['Bu belgeye itiraz dilekçesi hazırla', form7], ['Süre?', form7]]) {
      const law = await sent(question, doc);
      expect(law).toContain('İİK m. 62');
      expect(law.join()).not.toMatch(/168|169|170/);
    }
  });
  it('beraat temyizi → CMK 291, HMK yok; idare istinafı → İYUK 45, HMK ve CMK yok', async () => {
    expect(await sent('Beraat kararının temyiz süresi')).toEqual(['CMK m. 291']);
    expect(await sent('İdare mahkemesi kararına istinaf süresi')).toEqual(['İYUK m. 45']);
  });
  it('kambiyo belgesinden itiraz dilekçesi: merci icra mahkemesi, süre 5 gün', () => {
    const good = groundPetition('**ANKARA İCRA MAHKEMESİNE**\n\n**KONU:** İtiraz', 'objection', form10);
    expect(good).toContain('ANKARA İCRA MAHKEMESİNE');
    expect(good).toContain('5 gün, merci icra mahkemesidir (İİK m. 168)');
    const bad = groundPetition('**ANKARA 4. İCRA DAİRESİNE**\n\n**KONU:** İtiraz', 'objection', form10);
    expect(bad).not.toContain('İCRA DAİRESİNE');
    expect(bad).toContain('**[YER] İCRA MAHKEMESİNE**');
    expect(bad).not.toContain('Merciyi yazar mısınız');
    expect(groundPetition('**ANKARA 4. İCRA DAİRESİNE**\n\n**KONU:** İtiraz', 'objection', form7)).toContain('7 gün, merci icra dairesidir');
  });
});

describe('M0a takip türü', () => {
  it.each([
    ['İflas yoluyla takipte ödeme emrine itiraz', ['2004:155', '2004:156']],
    ['Bonoya dayalı iflas yoluyla takipte ödeme emrine itiraz', ['2004:171', '2004:172']],
    ['Kira borcu nedeniyle gelen ödeme emrine itiraz', ['2004:269']],
    ['Tahliye istemli ödeme emrine itiraz süresi', ['2004:269']],
    ['Tahliye emrine itiraz süresi', ['2004:272', '2004:274']],
    ['İpotekli takipte ödeme emrine itiraz', []],
    ['SGK prim borcu ödeme emrine itiraz süresi', []],
    ['Vergi dairesinin gönderdiği ödeme emrine itiraz', []],
    ['İcra emrine itiraz süresi', []],
    ['Ödeme emrine itiraz süresi kaç gün?', ['2004:62', '2004:168']],
    ['İcra takibine itiraz nasıl edilir?', ['2004:62', '2004:168']],
    ['Çeke dayalı genel haciz yoluyla takipte ödeme emrine itiraz', ['2004:62', '2004:66']],
    ['Gerçek kişiye gelen ödeme emrine itiraz', ['2004:62', '2004:168']],
    ['Sigorta poliçesi borcu için ödeme emrine itiraz', ['2004:62', '2004:168']],
  ])('%s', (question, expected) => expect(has(question)).toEqual(expected));
  it('tür belli değilse not modele gider; belliyse gitmez', () => {
    expect(procedureNotes('Ödeme emrine itiraz süresi').join()).toContain(orderCheck);
    expect(procedureNotes('Bonoya dayalı ödeme emrine itiraz').join()).not.toContain(orderCheck);
    expect(orderNote('ödeme emri tebliğ edildi')).toMatch(/7 gün.*5 gün/);
    expect(objectionTargets('Gerçek kişi borçluya ödeme emri')).toEqual(['ödeme emri']);
  });
});

describe('M0b yargı kolu', () => {
  it.each([
    ['Mahkûmiyet kararına istinaf süresi', ['5271:273']],
    ['Mahkumiyet hükmünü temyiz süresi', ['5271:291']],
    ['Sanık kararı ne kadar sürede temyiz edebilir, süre nedir?', ['5271:291']],
    ['Ağır ceza mahkemesi kararına istinaf süresi', ['5271:273']],
    ['Asliye ceza mahkemesi kararının istinaf ve temyiz süresi', ['5271:273', '5271:291']],
    ['Vergi mahkemesi kararına istinaf süresi', ['2577:45']],
    ['Danıştay temyiz süresi', ['2577:46']],
    ['İcra mahkemesi kararına istinaf süresi', ['2004:363']],
    ['Asliye hukuk mahkemesi kararına istinaf süresi', ['6100:345']],
    ['Boşanma kararının temyiz süresi', ['6100:361']],
    ['Cezai şart davasında asliye hukuk istinaf süresi', ['6100:345']],
    ['İstinaf süresi kaç gün?', ['6100:345', '5271:273']],
    ['İdari para cezası kararına istinaf süresi', ['5326:28', '5326:29']],
    ['HAGB kararına istinaf süresi', ['5271:231', '5271:geçici-6', '5271:272', '5271:273', '5271:286']],
  ])('%s', (question, expected) => expect(has(question)).toEqual(expected));
  it('soru kolu yazmıyorsa belge başlığı esas alınır', () => {
    expect(has('İstinaf süresi kaç gün?', 'T.C. ANKARA 3. ASLİYE CEZA MAHKEMESİ GEREKÇELİ KARAR Sanık beraat etti.')).toEqual(['5271:273']);
    expect(has('İstinaf süresi kaç gün?', 'T.C. ANKARA 3. İDARE MAHKEMESİ KARAR')).toEqual(['2577:45']);
    expect(has('İstinaf süresi kaç gün?', 'T.C. ANKARA 3. İCRA HUKUK MAHKEMESİ KARAR')).not.toContain('5271:273');
  });
});

// Her konu için doğru örnek ve "benzer ama başka usul" örneği. Üçüncü değer gelmemesi gereken maddelerdir.
const pairs: [topic: string, right: string, articles: string[], similar: string, forbidden: string[]][] = [
  ['Ödeme emrine itiraz', 'İlamsız takipte ödeme emrine itiraz', ['2004:62', '2004:66'], 'Bonoya dayalı ödeme emrine itiraz', ['2004:62', '2004:66']],
  ['İtirazın iptali', 'İtirazın iptali davası ne kadar sürede açılır?', ['2004:67'], 'Marka başvurusunda itirazın iptali kararı', ['2004:67']],
  ['İtirazın kaldırılması', 'İtirazın kaldırılması istemi', ['2004:68'], 'Kira takibinde itirazın kaldırılması', ['2004:68']],
  ['Şikâyet', 'İcra memurunun işlemini şikâyet süresi', ['2004:16'], 'İcrada taahhüdü ihlal suçundan şikâyet süresi', ['2004:16']],
  ['İhtiyati haciz', 'İhtiyati haciz şartları', ['2004:257'], 'İhtiyati hacze itiraz süresi', ['2004:257']],
  ['Kira artışı', 'Kira artışı nasıl hesaplanır?', ['6098:344'], 'Tarla kirasında artış oranı', ['6098:344']],
  ['Temerrüt', 'Kiracı kirasını ödemiyor, ne yapılır?', ['6098:315'], 'Ürün kirasında kiracının temerrüdü', ['6098:315']],
  ['Uzama', 'On yıllık uzama süresi sonunda tahliye', ['6098:347'], 'Arsa kira sözleşmesinin bildirimle sona ermesi', ['6098:347']],
  ['Gereksinim', 'Konut ihtiyacı nedeniyle tahliye davası', ['6098:350', '6098:351'], 'Kira alacağı için ihtiyati haciz', ['6098:350', '6098:351']],
  ['Taahhüt', 'Tahliye taahhüdü geçerlilik şartları', ['6098:352'], 'Tahliye taahhüdüne dayalı icra takibine itiraz', ['6098:352', '2004:62']],
  ['Haksız fiil zamanaşımı', 'Haksız fiilde zamanaşımı', ['6098:72'], 'Sebepsiz zenginleşmede zamanaşımı', ['6098:72', '6098:146']],
  ['Genel zamanaşımı', 'Sözleşme alacağında zamanaşımı', ['6098:146', '6098:147'], 'Vergi alacağında zamanaşımı', ['6098:146', '6098:147']],
  ['Ücret zamanaşımı', 'İşçi ücret alacağında zamanaşımı', ['4857:32'], 'Yıllık izin ücreti zamanaşımı', ['4857:32']],
  ['Fazla çalışma', 'Fazla mesai ücreti nasıl hesaplanır?', ['4857:41'], 'Devlet memurunun fazla çalışma ücreti', ['4857:41']],
  ['İhbar süresi', 'İhbar tazminatı nedir?', ['4857:17'], 'Ticari satışta ayıp ihbar süresi', ['4857:17']],
  ['İşe iade', 'İşe iade davası açma süresi', ['4857:18', '4857:20', '4857:21'], 'Memurun göreve iade davası', ['4857:18', '4857:20', '4857:21']],
  ['İşçinin feshi', 'İşçinin haklı nedenle feshi', ['4857:24'], 'İşverenin işçiyi haklı nedenle feshi', ['4857:24']],
  ['İşverenin feshi', 'İşverenin haklı nedenle feshi', ['4857:25'], 'İşçinin işverene karşı haklı nedenle feshi', ['4857:25']],
  ['Yıllık izin', 'Yıllık izin kaç gün?', ['4857:53'], 'Memurların yıllık izin süresi', ['4857:53']],
  ['Basit yargılamada cevap', 'Basit yargılamada cevap süresi', ['6100:317'], 'Yazılı yargılamada cevap süresi', ['6100:317']],
  ['Cevap dilekçesi', 'Cevap dilekçesi süresi', ['6100:127'], 'İdare mahkemesinde cevap dilekçesi süresi', ['6100:127', '6100:317']],
  ['İhtiyati tedbir', 'İhtiyati tedbir şartları', ['6100:389'], 'İhtiyati tedbire itiraz süresi', ['6100:389']],
  ['Hukukta istinaf', 'Hukuk davasında istinaf süresi', ['6100:345'], 'İstinaf dilekçesine cevap süresi hukuk davasında', ['6100:345']],
  ['Hukukta temyiz', 'Hukuk davasında temyiz süresi', ['6100:361'], 'İcra mahkemesi kararının temyiz süresi', ['6100:361']],
  ['Cezada istinaf', 'Ceza davasında istinaf süresi', ['5271:273'], 'İdari para cezası için istinaf süresi', ['5271:273', '6100:345']],
  ['Tutuklama', 'Tutuklama nedenleri', ['5271:100', '5271:101'], 'Tutuklama kararına itiraz süresi', ['5271:100', '5271:104']],
  ['Kovuşturmaya yer olmadığı', 'Takipsizlik kararına itiraz', ['5271:173'], 'İcra dosyasının takipsizlik nedeniyle işlemden kaldırılması', ['5271:173']],
  ['İdari para cezası', 'İdari para cezasına itiraz süresi', ['5326:27'], 'SGK idari para cezasına itiraz süresi', ['5326:27']],
];
describe('M0c 28 konu: benzer ama başka usul', () => {
  it('konu sayısı 28', () => expect(pairs).toHaveLength(28));
  it.each(pairs)('%s', (_topic, right, articles, similar, forbidden) => {
    expect(has(right)).toEqual(articles);
    for (const key of forbidden) expect(has(similar), similar).not.toContain(key);
  });
  it.each([
    ['Kira takibinde itirazın kaldırılması', ['2004:269/b', '2004:269/c']],
    ['İhtiyati hacze itiraz süresi', ['2004:265']],
    ['Ürün kirasında kiracının temerrüdü', ['6098:362']],
    ['Kira alacağı için ihtiyati haciz', ['2004:257']],
    ['Tahliye taahhüdüne dayalı icra takibine itiraz', ['2004:272', '2004:274']],
    ['Sebepsiz zenginleşmede zamanaşımı', ['6098:82']],
    ['Vergi alacağında zamanaşımı', []],
    ['Yıllık izin ücreti zamanaşımı', ['4857:ek-3', '4857:57', '4857:59']],
    ['Devlet memurunun fazla çalışma ücreti', []],
    ['Ticari satışta ayıp ihbar süresi', ['6098:219', '6098:223', '6098:231', '6102:23']],
    ['İşverenin işçiyi haklı nedenle feshi', ['4857:25']],
    ['İşçinin işverene karşı haklı nedenle feshi', ['4857:24']],
    ['Yazılı yargılamada cevap süresi', ['6100:127']],
    ['İdare mahkemesinde cevap dilekçesi süresi', ['2577:16']],
    ['İhtiyati tedbire itiraz süresi', ['6100:394']],
    ['İstinaf dilekçesine cevap süresi hukuk davasında', ['6100:347']],
    ['İcra mahkemesi kararının temyiz süresi', ['2004:364']],
    ['Tutuklama kararına itiraz süresi', ['5271:101', '5271:268']],
    ['Tutuklunun tahliye talebi', ['5271:104']],
    ['Haksız tutuklama tazminatı', ['5271:141', '5271:142']],
    ['İdari para cezasına ilişkin sulh ceza hâkimliği kararına itiraz', ['5326:29']],
    ['İş mahkemesinde cevap dilekçesi süresi', ['6100:317']],
  ])('benzer konunun kendi maddesi: %s', (question, expected) => expect(has(question)).toEqual(expected));
});

describe('M2 seçim', () => {
  it('seçim yalnız soru sessizse usulü belirler', () => {
    expect(has('İstinaf süresi kaç gün?', '', 'Ceza')).toEqual(['5271:273']);
    expect(has('İstinaf süresi kaç gün?', '', 'Hukuk')).toEqual(['6100:345']);
    expect(has('İstinaf süresi kaç gün?', '', 'İş')).toEqual(['6100:345']);
    expect(has('İstinaf süresi kaç gün?', '', 'İcra')).toEqual(['2004:363']);
    expect(has('İstinaf süresi kaç gün?', '', 'İdare')).toEqual(['2577:45']);
    expect(has('Cevap dilekçesi süresi', '', 'İş')).toEqual(['6100:317']);
    expect(has('Cevap dilekçesi süresi', '', 'İdare')).toEqual(['2577:16']);
    expect(has('Alacakta zamanaşımı', '', 'İdare')).toEqual([]);
  });
  it('çelişkide soru esas alınır ve belirtilir', () => {
    expect(has('Beraat kararının temyiz süresi', '', 'Hukuk')).toEqual(['5271:291']);
    expect(branchConflict('Beraat kararının temyiz süresi', '', 'Hukuk')).toContain('“Hukuk”');
    expect(branchConflict('Kira artışı', '', 'İcra')).toBeNull();
    expect(branchConflict('Beraat kararı', '', 'Otomatik')).toBeNull();
    expect(branchConflict('Süre nedir?', '', 'Ceza')).toBeNull();
  });
});

describe('M0f çoklu numara', () => {
  const list = (text: string) => cites(text).map((item) => item.no + ':' + item.article);
  it.each([
    ['TBK 344 ve 347 ne diyor?', ['6098:344', '6098:347']],
    ['4857 sayılı İş Kanunu m. 18, 20 ve 21 uyarınca', ['4857:18', '4857:20', '4857:21']],
    ["TBK'nın 344. ve 347. maddeleri", ['6098:344', '6098:347']],
    ["HMK'nın 341, 345 ve 361'inci maddeleri", ['6100:341', '6100:345', '6100:361']],
    ['İİK m. 68, 68/a ve 68/b hükümleri', ['2004:68', '2004:68/a', '2004:68/b']],
    ['CMK 273-291 arasında', ['5271:273', '5271:291']],
    ['TBK 344, HMK 317 ve 127.', ['6098:344', '6100:317', '6100:127']],
    ['(TBK m. 350, 351)', ['6098:350', '6098:351']],
    ['TBK 344/1 ve 347/2', ['6098:344', '6098:347']],
    ['TBK 344/1 ve 2', ['6098:344']],
    ['TBK 344 ve 12 ay', ['6098:344']],
    ['TBK 344, 12.05.2024 tarihinde', ['6098:344']],
    ['TBK 344 ve 6100 sayılı Kanun', ['6098:344']],
    ['TBK m. 344 ve 3 tanık dinlendi', ['6098:344']],
    ['TBK m. 344 ve 5.000 TL', ['6098:344']],
    ['TBK 344, 2. fıkra', ['6098:344']],
    ['TBK 344 ve 347 TL', ['6098:344']],
  ])('%s', (text, expected) => expect(list(text)).toEqual(expected));
  it('konum ve yazım doğrudur; ekranda ve belgede her numara kendi yerinde işaretlenir', () => {
    const text = 'Dayanak TBK m. 344, 347 ve 999 hükümleridir.';
    for (const item of cites(text)) expect(text.slice(item.at, item.at + item.label.length)).toBe(item.label);
    expect(renderAnswer(text)).toMatch(/data-law="6098:344"[\s\S]*data-law="6098:347"[\s\S]*999 <span/);
    expect(citations(text).map((item) => item.label)).toEqual(['TBK m. 344', 'TBK 347', 'TBK 999']);
    expect(plainDraft(answerBlocks(text))).toContain('TBK m. 344, 347 ve 999 (bu madde bulunamadı, numara yanlış olabilir) hükümleridir.');
  });
  it('yalnız madde soran çoklu soru yapay zekâya gitmez', async () => {
    expect((await articleAnswer('TBK 344 ve 347 ne diyor?'))?.sources).toHaveLength(2);
    expect((await articleAnswer('İş K. m. 18, 20 ve 21'))?.sources).toHaveLength(3);
  });
});
