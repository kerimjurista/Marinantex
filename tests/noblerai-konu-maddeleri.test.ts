// Avukatların sorduğu sorularda doğru madde metninin modele gittiğini, metni sistemde olmayan alanda ise hiçbir maddenin gitmediğini denetler.
import { describe, expect, it } from 'vitest';
import { finishAnswer, groundSummary } from '@/lib/hukuk-ai/finish';
import { chamberOf, groundChamber, sanitizeCitations, unverified } from '@/lib/hukuk-ai/guard';
import { context, modes, ownText, writingInstructions, writingTask } from '@/lib/hukuk-ai/context';
import { lawContext, readArticle } from '@/lib/mevzuat/articles.server';
import { commonTopics } from '@/lib/mevzuat/common-topics';
import { dailyTopics } from '@/lib/mevzuat/daily-topics';

/** Soru ve beklenen maddelerden en az biri; boşsa hiçbir madde verilmemelidir. */
const questions: [string, string][] = [
  ['Kiracı depozitoyu geri alamıyor, ne yapabilir?', '6098:342'],
  ['Velayet hangi hâllerde değiştirilir?', '4721:183,4721:349'],
  ['Saklı pay oranları nelerdir?', '4721:506'],
  ['Vekil azledilirse ücret alabilir mi?', '6098:512'],
  ['Kefaletin geçerlilik şartları nelerdir?', '6098:583'],
  ['Cezai şart indirilebilir mi?', '6098:182'],
  ['Müteselsil borçlulardan biri öderse diğerlerine nasıl rücu eder?', '6098:167'],
  ['Manevi tazminat hangi şartlarda istenir?', '6098:56,6098:58'],
  ['Bilirkişi raporuna itiraz süresi nedir?', '6100:281'],
  ['Islah ne zamana kadar yapılabilir?', '6100:177'],
  ['Tanık listesi sonradan verilebilir mi?', '6100:240'],
  ['Dava arkadaşlığı nedir, zorunlu olduğu hâller?', '6100:59,6100:57'],
  ['Yetki itirazı ne zaman ileri sürülür?', '6100:19'],
  ['Davadan feragat edilirse ne olur?', '6100:307,6100:311,6100:312'],
  ['Delil tespiti nasıl istenir?', '6100:400,6100:402'],
  ['Maaş haczi en fazla ne kadar olabilir?', '2004:83'],
  ['İstihkak davası hangi sürede açılır?', '2004:96,2004:97,2004:99'],
  ['İhalenin feshi şikayeti süresi nedir?', '2004:134'],
  ['Menfi tespit davasında teminat oranı nedir?', '2004:72'],
  ['Tasarrufun iptali davası şartları nelerdir?', '2004:277,2004:278,2004:280,2004:284'],
  ['Meşru savunma şartları nelerdir?', '5237:25'],
  ['Hakaret suçunun cezası nedir?', '5237:125'],
  ['Nitelikli dolandırıcılık hangi hâllerde oluşur?', '5237:158'],
  ['Uzlaştırma kapsamındaki suçlar nelerdir?', '5271:253'],
  ['Gözaltı süresi en fazla kaç gündür?', '5271:91'],
  ['Limited şirket müdürü nasıl azledilir?', '6102:630'],
  ['Tacirler arasında ayıp ihbar süresi nedir?', '6102:23'],
  ['Haksız rekabet hâlleri nelerdir?', '6102:54,6102:55'],
  ['Ortaklığın giderilmesi davası nasıl açılır?', '4721:698,4721:699'],
  ['Tapu iptal ve tescil davasında zamanaşımı var mı?', '4721:1025,4721:712,4721:713'],
  ['Önalım hakkı hangi sürede kullanılır?', '4721:733,4721:732'],
  ['Mal rejiminin tasfiyesinde katılma alacağı nasıl hesaplanır?', '4721:231,4721:236,4721:235,4721:239'],
  ['Tüketici cayma hakkı kaç gündür?', '6502:48,6502:47,6502:18'],
  ['Deneme süresi en fazla ne kadar olabilir?', '4857:15'],
  ['Rekabet yasağı en fazla kaç yıl olabilir?', '6098:445'],
  ['Alacağın temliki için borçlunun rızası gerekir mi?', '6098:183'],
  ['Takas şartları nelerdir?', '6098:139'],
  ['Aile konutu şerhi nedir, eş rızası olmadan satılabilir mi?', '4721:194'],
  ['Evlatlık ilişkisinin kaldırılması şartları nelerdir?', '4721:317,4721:318'],
  ['Vasiyetnamenin iptali davası süresi nedir?', '4721:559,4721:557'],
  ['Eser sözleşmesinde ayıp hâlinde iş sahibinin hakları nelerdir?', '6098:475'],
  ['Nişan bozulursa hediyeler geri istenebilir mi?', '4721:122'],
  ['Kiralananın ayıplı olması hâlinde kiracının hakları nelerdir?', '6098:304,6098:305,6098:306'],
  ['Kesin hüküm itirazı nedir?', '6100:303'],
  ['Hâkimin reddi sebepleri nelerdir?', '6100:36'],
  ['Gaiplik kararı nasıl alınır?', '4721:32,4721:33'],
  ['Ergin kılınma şartları nelerdir?', '4721:12'],
  ['İşyeri devrinde işçilik alacaklarından kim sorumludur?', '4857:6'],
  ['Alt işveren işçisinin alacağından asıl işveren sorumlu mu?', '4857:2'],
  ['Hırsızlık suçunun cezası nedir?', '5237:141'],
  ['Dolandırıcılıkta etkin pişmanlık nasıl uygulanır?', '5237:168'],
  ['Tekerrür hükümleri ne zaman uygulanır?', '5237:58'],
  ['Zincirleme suç nedir?', '5237:43'],
  ['Adli kontrol kararı hangi şartlarda verilir?', '5271:109'],
  ['Arama kararını kim verebilir?', '5271:119'],
  ['Müdafi soruşturma dosyasını inceleyebilir mi?', '5271:153'],
  ['Anonim şirket yönetim kurulu üyelerinin sorumluluğu nedir?', '6102:553,6102:557'],
  ['Limited şirkette pay devri nasıl yapılır?', '6102:595'],
  ['Acentenin denkleştirme istemi şartları nelerdir?', '6102:122'],
  ['Faturaya itiraz süresi kaç gündür?', '6102:21'],
  ['Genel işlem koşulu ne zaman yazılmamış sayılır?', '6098:21,6098:20'],
  ['Kira sözleşmesinin uyarlanması istenebilir mi?', '6098:138'],
  ['Gabin nedeniyle sözleşme iptali süresi nedir?', '6098:28'],
  ['Muvazaalı satış geçerli mi?', '6098:19'],
  ['Bağışlamanın geri alınması hangi sebeplerle mümkündür?', '6098:295'],
  ['Emlakçı komisyon ücretine ne zaman hak kazanır?', '6098:521,6098:520'],
  ['Kazandırıcı zamanaşımı ile taşınmaz mülkiyeti nasıl kazanılır?', '4721:712,4721:713'],
  ['Zorunlu geçit hakkı nasıl istenir?', '4721:747'],
  ['Sağ kalan eşin miras payı nedir?', '4721:499'],
  ['Soybağının reddi davası süresi nedir?', '4721:289,4721:286'],
  ['Konkordato talebi için hangi belgeler gerekir?', '2004:286,2004:285'],
  ['Sıra cetveline itiraz süresi nedir?', '2004:142,2004:142/a,2004:235'],
  ['Kıymet takdirine itiraz süresi kaç gündür?', '2004:128/a,2004:128'],
  ['Taahhüdü ihlal suçunun cezası nedir?', '2004:340'],
  ['Nafaka borcunu ödemeyen hapis cezası alır mı?', '2004:344'],
  ['Adli yardım talebi nasıl yapılır?', '6100:334,6100:336'],
  ['Eski hale getirme süresi nedir?', '6100:95,6100:96'],
  ['Görevsizlik kararından sonra dosyanın gönderilmesi için süre nedir?', '6100:20'],
  ['Senetle ispat zorunluluğu sınırı nedir?', '6100:200'],
  ['Derdestlik itirazı nedir?', '6100:114'],
  ['Temerrüt faizi oranı nedir?', '6098:120'],
  ['KVKK aykırılığında idari para cezası nedir?', ''],
  ['Vergi ziyaı cezası nasıl hesaplanır?', ''],
  ['Marka hükümsüzlüğü davası süresi nedir?', ''],
  ['Kat maliki aidat ödemezse ne yapılır?', ''],
  ['Trafik kazasında değer kaybı nasıl istenir?', ''],
  ['Kamulaştırmasız el atma davası nasıl açılır?', ''],
  ['Avukatlık ücret sözleşmesi yazılı olmak zorunda mı?', ''],
  ['Yabancı mahkeme kararının tenfizi şartları nelerdir?', ''],
  ['Bugün hava nasıl?', ''],
  ['Müvekkil kiracı evden çıktı ev sahibi depozitoyu vermiyor dava açacağım', '6098:342'],
  ['Karşı taraf 50 bin TL cezai şart istiyor fahiş değil mi', '6098:182'],
  ['kefil olan müvekkilin eşinin imzası yok kefalet geçersiz mi', '6098:584'],
  ['iş yeri el değiştirdi eski patron kıdemden sorumlu mu', '4857:6'],
  ['Patron ücretleri iki aydır yatırmıyor işçi ne yapabilir', '4857:24,4857:34'],
  ['Babam ölmeden önce evi kardeşime satmış gibi göstermiş ne davası açılır', '6098:19'],
  ['Boşandıktan sonra evin yarısını isteyebilir mi müvekkil', '4721:236'],
  ['Komşunun ağacının dalları bahçeye taşıyor', '4721:740,4721:737'],
  ['Paydaş hissesini yabancıya satmış bize haber vermediler', '4721:732,4721:733'],
  ['Karşı vekil duruşmaya gelmedi dosya ne olur', '6100:150'],
  ['Bilirkişi raporu aleyhimize geldi itiraz dilekçesi yazacağım', '6100:281'],
  ['Cevap süresini kaçırdık yine de delil sunabilir miyiz', '6100:145'],
  ['Borçlu malını kardeşine devretmiş haciz yapamıyoruz', '2004:277,2004:278'],
  ['müvekkilin maaşının tamamına haciz konmuş', '2004:83'],
  ['Evime haciz geldi tek evim satılır mı', '2004:82'],
  ['Borçlu üçüncü kişinin eşyasına haciz kondu', '2004:96,2004:97'],
  ['Sosyal medyada hakaret eden kişi için ne yapabilirim', '5237:125'],
  ['Şüpheli 4 gündür gözaltında yasal mı', '5271:91'],
  ['Dosyada kısıtlılık var müdafi olarak erişemiyorum', '5271:153'],
  ['Müvekkil kavgada kendini korurken karşı tarafı yaraladı', '5237:25'],
  ['Sahte çek düzenleyen hakkında hangi suç oluşur', '5237:204,5237:210'],
  ['Limited ortağı şirketten çıkmak istiyor', '6102:638'],
  ['Yönetim kurulu üyesi aynı işte başka şirket kurdu', '6102:396'],
  ['İnternetten aldığım telefonu geri vermek istiyorum', '6502:48'],
  ['Müteahhit daireyi eksik ve ayıplı teslim etti', '6098:474,6098:475'],
  ['Belediyeye başvurdum 30 gündür cevap yok', '2577:10'],
  ['Nafakayı ödemeyen eski eşe ne yapılır', '2004:344'],
  ['Dedemin vasiyeti sahte olabilir iptal ettirebilir miyim', '4721:557'],
  ['Deneme süresinde işten çıkarılan işçi tazminat alır mı', '4857:15'],
  ['Hamile çalışan işten çıkarıldı', '4857:5'],
  ['Satın aldığım arabanın kilometresi düşürülmüş', '6098:219,6502:8,6502:11'],
  ['Kasko şirketi ödediği hasarı müvekkilden istiyor', '6102:1472'],
  ['Emekli maaşıma haciz konabilir mi', ''],
  ['Trafik cezasına nasıl itiraz edilir', ''],
  ['İşyerinde hırsızlık yapan işçi tazminatsız çıkarılır mı', '4857:25'],
  ['Aracıma arkadan çarptılar değer kaybı istiyorum', ''],
  ['Apartman yöneticisi aidat için icraya verdi', ''],
  ['Sözleşmede imzası olan şirket müdürünün yetkisi yokmuş', '6102:629'],
  ['Kiracım evi dövdü kapıları kırmış depozitodan kesebilir miyim', '6098:342,6098:334'],
  ['Ev sahibi evi sattı yeni malik beni çıkarabilir mi', '6098:310,6098:351'],
  ['Kiracı evi başkasına kiralamış', '6098:322'],
  ['Arkadaşıma elden borç verdim geri ödemiyor', '6098:386,6098:392'],
  ['Avukatı azlettim ücretini isteyebilir mi', '6098:512'],
  ['Patron rekabet yasağı sözleşmesi imzalattı geçerli mi', '6098:445'],
  ['Kardeşim babamın evini tek başına kullanıyor satış istiyorum', '4721:642,4721:698'],
  ['Annem vasiyette beni mirastan çıkarmış', '4721:510'],
  ['Yaşlı annem parasını savuruyor vasi atanmasını istiyoruz', '4721:406,4721:405'],
  ['Evli değiliz çocuğun velayeti kimde', '4721:337'],
  ['Davadan vazgeçersem karşı vekalet öder miyim', '6100:312'],
  ['Dava dilekçesindeki miktarı artırmak istiyorum', '6100:176,6100:177'],
  ['Hakim taraflı davranıyor ne yapabilirim', '6100:36'],
  ['Mahkeme masraflarını karşılayamıyorum', '6100:334'],
  ['Borcu ödedim ama yine icra takibi geldi', '2004:72'],
  ['Ev icradan ucuza satıldı iptal ettirebilir miyim', '2004:134'],
  ['Şirket borçlarını ödeyemiyor konkordato ilan edebilir mi', '2004:285'],
  ['Borçlu ödeme taahhüdünü bozdu hapse girer mi', '2004:340'],
  ['Müvekkil bıçakla yaralama suçundan yargılanıyor', '5237:86'],
  ['Ortağım şirket parasını zimmetine geçirdi', '5237:155'],
  ['İnternetten sahte ilanla para kaptırdım', '5237:157,5237:158'],
  ['Suçu itiraf edip zararı ödersem ceza düşer mi', '5237:168'],
  ['Polis aramayı karar olmadan yaptı', '5271:119,5271:116'],
  ['Telefonuma el koydular şifre istiyorlar', '5271:134,5271:127'],
  ['Mağdur olarak ceza davasına katılmak istiyoruz', '5271:237'],
  ['Savunmam alınmadan işten çıkarıldım', '4857:19'],
  ['Pazar günü çalışıyorum ücretini vermiyorlar', '4857:46'],
  ['Kullanmadığım izinlerin parasını alabilir miyim', '4857:59'],
  ['Başka şehre tayin ettiler kabul etmek zorunda mıyım', '4857:22'],
  ['Faturaya sekiz gün içinde itiraz etmedik ne olur', '6102:21'],
  ['Kargo eşyayı kırık teslim etti', '6102:875,6502:15'],
  ['Spor salonu üyeliğini iptal etmek istiyorum', '6502:52'],
  ['Genel kurula çağrılmadım karar geçerli mi', '6102:446,6102:447,6102:445'],
  ['Çeki süresinde bankaya götürmedim', '6102:796,6102:808'],
  ['İdari para cezasında zamanaşımı', '5326:20'],
];
describe('sık sorulan konularda kanun metni', () => {
  it.each(questions)('%s', async (question, wanted) => {
    const law = (await lawContext(question)).law.map(({ title }) => title.split(/ — | \(kopya/u)[0]);
    if (!wanted) return expect(law).toEqual([]);
    const labels = await Promise.all(wanted.split(',').map(async (key) => (await readArticle(...(key.split(':') as [string, string])))!.label));
    expect(labels.some((label) => law.includes(label)), law.join(', ')).toBe(true);
  });
  it('eşlenen her madde verimizde var ve yürürlükte', async () => {
    for (const [topic, , articles] of [...commonTopics, ...dailyTopics]) for (const key of articles) expect((await readArticle(...(key.split(':') as [string, string])))?.state, topic + ' ' + key).toBe('var');
  });
  it('kutuya yapıştırılan uzun metinde konu aranmaz', async () => {
    expect((await lawContext('Bu metni düzelt. ' + 'Kiracı depozitoyu geri istemektedir. '.repeat(60))).law).toEqual([]);
  });
});

describe('her düğmenin kendi yönergesi', () => {
  const buttons = [modes[0], modes[1], modes[2], modes[3], modes[4], modes[5], modes[6], modes[7]];
  const long = 'Taraflar arasında imzalanan metin aşağıdadır. '.repeat(8);
  it('yedi düğme ve düğmesiz soru ayrı yönergeye gider', () => {
    const tasks = buttons.map((mode) => writingTask(long, mode, false));
    expect(tasks).toEqual(['normal', 'petition', 'contract', 'caselaw', 'legislation', 'summary', 'editing', 'risk']);
    expect(new Set(tasks.map((task) => writingInstructions[task])).size).toBe(8);
    for (const task of tasks) expect(writingInstructions[task].length, task).toBeGreaterThan(600);
  });
  it('hiçbiri karar künyesi istemez', () => {
    for (const mode of buttons) expect(writingInstructions[writingTask(long, mode, false)]).not.toMatch(/emsal karar(?:ı|ları)? (?:yaz|ekle|ver)/u);
  });
  it('içtihat planında daire yalnız iş bölümü kararından gelir', () => {
    const sent = (question: string) => JSON.parse(context([], question, modes[3], '', [])).ilgiliDaire;
    expect(sent('Kira tespit davasında emsal')).toBe(chamberOf('kira'));
    expect(sent('Ortaklık payının devri')).toBeUndefined();
    expect(JSON.parse(context([], 'Kira tespiti', modes[0], '', [])).ilgiliDaire).toBeUndefined();
  });
});

describe('canlı denemede çıkan kusurlar', () => {
  const sent = async (question: string) => (await lawContext(question)).law.map(({ title }) => title.split(/ — | \(kopya/u)[0]);
  it('ücreti ödenmeyen işçinin dilekçesine fesih, faiz, kıdem ve arabuluculuk maddeleri gider', async () => {
    const question = 'Müvekkil işçi, 4 yıl çalıştı, ücretleri iki ay ödenmeyince haklı nedenle feshetti. Kıdem tazminatı ve ücret alacağı için dava dilekçesi hazırla.';
    expect(await sent(question)).toEqual(expect.arrayContaining(['1475 sayılı İş Kanunu m. 14', 'İş Kanunu m. 24', 'İş Kanunu m. 34', 'İş Mahkemeleri Kanunu m. 3']));
    const { law } = await lawContext(question);
    for (const no of ['1475', 'İş Kanunu m. 34']) expect(law.find(({ title }) => title.includes(no))!.snippet, no).toMatch(/mevduata uygulanan en yüksek faiz/u);
  });
  it('savunması alınmadan çıkarılan işçide iş güvencesi maddeleri gider', async () => {
    expect(await sent('Müvekkil şirket, işçiyi savunmasını almadan ve yazılı bildirim yapmadan performans düşüklüğü gerekçesiyle çıkardı.')).toEqual(expect.arrayContaining([18, 19, 20, 21].map((no) => 'İş Kanunu m. ' + no)));
  });
  it('kirada muacceliyet hükmünde TBK m. 346 gider', async () => {
    expect(await sent('Madde 1 – Kiracı, kira bedelini bir gün geciktirirse kalan bütün kira bedelleri muaccel olur.')).toContain('TBK m. 346');
  });
  it('1475 sayılı Kanun, 4857 sayılı Kanunla karışmaz', async () => {
    const { cites } = await import('@/lib/mevzuat/cite');
    expect(cites('1475 sayılı İş Kanunu m. 14 ve 4857 sayılı İş Kanunu m. 24').map(({ no, article }) => no + ':' + article)).toEqual(['1475:14', '4857:24']);
    expect((await readArticle('1475', '14'))?.state).toBe('var');
    expect((await readArticle('1475', '13'))?.state).toBe('mülga');
  });
  it('özet, metinde olmayan kanun maddesini taşımaz; metinde olanı korur', () => {
    const doc = 'Mahkeme, TBK m. 315 uyarınca davanın kabulüne karar vermiştir.';
    const answer = '## Önemli hükümler\nDava kabul edilmiştir. Olayda TBK m. 112 ve TBK m. 470 uygulanmıştır. Karar TBK m. 315 hükmüne dayanır.\n- TBK m. 117 uygulanmıştır.\n## Açık sorular\nYok.';
    expect(groundSummary(answer, doc)).toBe('## Önemli hükümler\nDava kabul edilmiştir. Karar TBK m. 315 hükmüne dayanır.\n## Açık sorular\nYok.');
    expect(finishAnswer({ raw: answer, task: 'summary', question: 'Özetle', doc, branch: 'Otomatik', prior: [] })).not.toContain('470');
    expect(ownText('summary', 'Kira artışını özetle', '')).toBe(false);
  });
  it('özet ve düzenlemede modelden kanun maddesi istenmez', () => {
    for (const mode of [modes[5], modes[6]]) expect(JSON.parse(context([], 'Taraflar anlaşmıştır. '.repeat(20), mode, '', [])).dayanak).toMatch(/^Yalnız kullanıcının verdiği metne dayan/u);
    const sent = (question: string, turns: { question: string; answer: string; state: string }[] = []) => JSON.parse(context(turns, question, modes[6], '', []));
    const text = 'kiracı 3 aydır kirayı ödemiyo bizde ihtar çektik ama yinede ödemedi bu yüzden evi boşaltmasını istiyoruz';
    expect(sent(text).düzenlenecekMetin).toBe(text);
    expect(sent(text).soru).not.toContain('yapıştırın');
    expect(sent('metnimi düzelt').soru).toContain('Düzenlenecek metni yapıştırın.');
    expect(sent('daha kısa yap', [{ question: text, answer: 'Kiracı …', state: 'done' }]).soru).toBe('daha kısa yap');
  });
  it('arama terimi ve daire satırı işaretlenmez, karar iddiası işaretlenir', () => {
    for (const line of ['- Yargıtay 3. Hukuk Dairesi', '- "TBK m. 352" "iki haklı ihtar" (İlgili madde için)', 'Yargıtay 3. Hukuk Dairesi ve UYAP Emsal, son beş yıl.', '- Yargıtay 3. Hukuk Dairesi kira alacağı temerrüt nedeniyle tahliye', '- yargıtay 3. hukuk dairesi kira temerrüt ihtarnamesi tahliye']) expect(sanitizeCitations(line)).toBe(line);
    for (const line of ['- Yargıtay 3. Hukuk Dairesi tahliyeyi kabul etmiştir.', 'Yargıtay 3. Hukuk Dairesi tahliyede ihtar arıyor', '- Yargıtay 13. Hukuk Dairesi kira alacağı', '- Yargıtay 3. Hukuk Dairesi 2021/123 E.', 'TBK m. 352 hükmünde "kiraya veren dava yoluyla kira sözleşmesini her hâlde sona erdirebilir" denir.']) expect(sanitizeCitations(line), line).toContain(unverified);
  });
  it('soru yanıtında taraf sıfatı boşluk olarak kalmaz, dilekçede kalır', () => {
    const raw = '[KİRACI], borcunu ödemezse [KİRACI]’ya ihtar çekilir. [KİRAYA VEREN] dava açar.';
    const run = (task: 'normal' | 'petition', question: string) => finishAnswer({ raw, task, question, doc: '', branch: 'Otomatik', prior: [] });
    expect(run('normal', 'Kira borcu')).toContain('Kiracı, borcunu ödemezse kiracıya ihtar çekilir. Kiraya veren dava açar.');
    expect(run('normal', 'Kira borcu, [KİRACI] kim?')).toContain('[KİRACI]’ya');
    expect(run('petition', 'Kira borcu')).toContain('[KİRACI]');
    expect(finishAnswer({ raw: '[KİRACI-1] kirayı ödememektedir. Bu nedenle [KİRACI-1]’in tahliyesi istenmektedir.', task: 'editing', question: 'kiracı kirayı ödemiyo', doc: '', branch: 'Otomatik', prior: [] })).toBe('Kiracı kirayı ödememektedir. Bu nedenle kiracıin tahliyesi istenmektedir.'.replace('kiracıin', 'kiracının'));
    expect(sanitizeCitations('6325 sayılı Hukuk Usulü Arabuluculuk Kanunu m. 18/B')).toContain('Hukuk Uyuşmazlıklarında Arabuluculuk Kanunu');
  });
  it('ihtar eksikliği dava şartı gibi anlatılmaz, arabuluculuk cümlesi değişmez', () => {
    const run = (raw: string) => finishAnswer({ raw, task: 'normal', question: 'Kira borcu', doc: '', branch: 'Otomatik', prior: [] });
    expect(run('İhtar çekilmeden dava açılırsa dava şartı yokluğundan davanın usulden reddedilmesi riski vardır (TBK m. 315).')).toContain('İhtar çekilmeden dava açılırsa davanın reddedilmesi riski vardır');
    const mediation = 'İhtardan sonra arabulucuya başvurulmadan açılan dava, dava şartı yokluğundan usulden reddedilir.';
    expect(run(mediation)).toContain(mediation);
  });
  it('dilekçede KONU ile SONUÇ VE TALEP aynı faizi ister', async () => {
    const { checkPetition } = await import('@/lib/hukuk-ai/petition-check');
    const draft = 'KONU\nÜcret alacağının yasal faiziyle tahsili.\n\nSONUÇ VE TALEP\n1. [TUTAR] ücretin mevduata uygulanan en yüksek faizi ile tahsiline';
    expect(checkPetition(draft, 'petition', 'ücret', '')).toContain('Ücret alacağının faiziyle tahsili');
    const mixed = draft + '\n2. İhbar tazminatının yasal faiziyle tahsiline';
    expect(checkPetition(mixed, 'petition', 'ücret', '')).toContain('Ücret alacağının yasal faiziyle tahsili');
  });
  it('iş bölümü kararından gelmeyen daire numarası silinir', () => {
    expect(groundChamber('- Yargıtay 6. Hukuk Dairesi\n- Yargıtay 3. Hukuk Dairesi', 'kira tahliye')).toBe('- Yargıtay\n- Yargıtay 3. Hukuk Dairesi');
  });
});
