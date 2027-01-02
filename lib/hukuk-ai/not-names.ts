import { firstNames, fold, homographs, softNames, surnames, termNames } from './names';

/**
 * Kanun metinlerinde geçen ve kişi adı olmayan sözcükler (lib/mevzuat/data taranarak çıkarıldı; ad ve soyadı listelerinde olanlar alınmadı).
 * Yalnız "ad olabilir" kuşkusunu kaldırır; kesin bulunan adların maskelenmesini etkilemez.
 */
const legal = new Set(`
acamaz acele acentelere acentelik acentenin acentesi acenteye aciklamada aciz acizden aczine adam adaylarinin adlandirilir afet affeden afis agaccik
agirlastirilamaz agmen aidat akabinde akademisi akcenin akceye akil aklama alakadar alamadigini alat aleniyet alet aletler aleyhinde aleyhine alikoyma
alinamaz alkol altsoy amaclanan ambalaj ambarlarinin amortismanlar anapara anlasmazlik aramada arastirmada arastirmalar arastirmanin ardiyeci
artirmada artmirasci arzularini asamaz asan asiri askiya aslen aslina aslini assa atabacasi atamaya atanabilir atanacaklar atanirlar atanmissa
atayabilir atesli atifet atik atom aval avale avalin avans avarya avda ayaklanma aydinlatici ayirt aynen ayrik azinlikta azmettirenin bagaj bagdasmasa
bagislamada bagislamayi bagislayanin baglantili baglantinin baglantiya baglayamaz baglayici bakani baklagiller banka banknot bapta baro baronun
basbakanlik basilan basili basimindan baskanvekilinin baslibasina bassavci bastirmali batil bayragina bayragini begenme beklentisi bekletici belirli
bendinde bendine bendlerdeki bent bentlerde bentlerindeki bentlerinin bentte beraber beslenmenin bicaklar bicilen bicilmisse bicimde bicimini bilanco
bilesik bilesim bilgilendirmenin bilincindeki bilinclendirici bilincli birakilamaz birarada birer bireysel birikme birimler birkac birlesebilirler
birlesme birlestirilen bitkilerinin biyolojik boclunun bogazici bolunemez bolunmede borclandirici borclanir borclanma borsa bozan bozar bozma bozucu
bozulma bucuk budama bulasici bulasma bulgunun bulunamamissa bulunamaz bulunulamaz butceden butceye butlan butunleyici cabayla cagrida cagrilan
cagrilir cagrilma cagrinin cagrisiz cagriya caiz calistiramaz calistirilamaz canavarca canli caresizligini carteri casusluk catma cayabilir cayir
cebir cebri cekinceyi cekinilemez cenaze cenin cerrahi cetvel cevrilebilir cevrilir cevrilmez cezalandirilir cinsel cinsiyet ciranta ciro ciroda
cironun cirosu ciroyu cizgi cogaltma cogul cogunlugun cogunluk cumhurbaskanliginin cumlesi curutulebilir dalinda daraltan davetiyede davetiyenin
dayali define degerlemede degerlemeye degerlemeyi degisik degistiremez degistirilemez demirleme denetci deney dengesizlige denizasiri denizcilik
denklestirilsin depozito devredemez devredilemez devri devrolunabilen devrolunan devsirme deyiminden dilde dilencilik dilinden dilsiz dini dinlemede
dinlenemez direnme disaridan disariya disiplin dispec dizi dogal dolandiriciligin dolandiricilik donanim donatan donusturulemez dumen dusuk
dusuncesini duyurulardir duzenleyici duzey ebat edebi edememesinin edemez ederken edevat edici edilemez edinemezler edinmede efektif egitim eklentinin
ekonomik ekran ekseriyetinin elbirligiyle elestiri elinde elkonulabilir elkonulamaz elkonulan elkoyma ellibin elverdikce elverisli elverissiz elyafli
emlak emreder emredici emri emrin emtiayi emziren endise endustrisi engelleyebilir engelleyen engelleyici enkaz enstitusu envanter erbabinin
erdirebilir erdirilmedikce erdirir erer erginlige erginlik erisim ermesiyle ermisse erteleme ertelenebilir ertelenen ertelenir erteleyebilir esasen
esdeger etiket etmeyipte ettiremez evlendirmeye evleneceklerden evlenen evlenmenin evlenmeyi evlenmeyle evliyken evresine evresinin evvel eziyet
faaliyet fail faile faili failler faillik faktoring fasikul fasil fatura faydali fedakarliklar fesat feshe feshin fevkalade fide fiilen finansal
finansman firari fire fizik fona fondan fonlar fonu fonun fotokopi fuhsa fuhsu fuhus gaibe gaibin gaip gaipligine gaiplik garame garantiye gasp
gayrisafi gecemez gecerliginin gecersiz gecit gelmeseler gemi gemide gemiler geminin gemiye gemiyi genetik genisletilmisse genital gereksinim
geventepe gibi gidilemez gizlenen gondermede gonullu goruntu govde gozaltina gozden gozetilir gozetim gozetmezse gozlem grev gruba grubun grup
gruplarini grupta gubreleme gudulen gundelik gundemde gundeme gundemin gunesin gunku gutsun guvencenin guvencesi guvenilirkisiye guverteye haberdar
haberlesme hacze haczolunabilecegine haczolunan haiz haizdir hakikata hakikate hakimiyetinde hakkaniyet halefiyet halel hamal hamil hapis hapsi harap
harcamalar harman harp hasat hasil hasma hatirlatilir havaciligin havacilik hayali hayasizca haysiyetsiz hayvancilik hedef hediye hesaplamada heyelan
hilafina hirsizlik hukmen hukmolunan hukmolunmaz hukmolunun hukmolunur hukuken hukumler hurriyetinden ibadethane ibaresi ibaret ibraz idiyse ifsa
iftira ihbarnamede ihtimalinin ihtisaslasmanin ihtiyar ihtiyaten ikametgah iken ikincil ikiyuz ikna ikramiye iktisabi iktisap ilanen ilanindan
ilanlarda iletmede ilicalar ilmuhaberlere iltihak imalathanelerini imam imtiyaz inanc indirilemez infaz inhisar insanliga instagram internet intihar
iradin irat irtikap isaret isgoremezlik isgoren isgorme isitsel iskandil iskat iskence isletilemez isleyisine isliyen ispatlanabilir ispatlanir israr
issahibi istenemez isteyemez isticvabin isticvap istida istihbarat istihkak istihlak istilahlar istinabe istinat istira istisarelerde istisna
istiyebilir istiyen isyan ithalatci itibaren ittilaini ivazsiz izahname izniyle jandarma jeran kabahat kabil kabin kacakcilikla kacinamaz kadro kaim
kaldirilincaya kalici kalmada kamaralar kamulastirilan kanaat kantin kanuna kanunen kanunu kapanmasl kaptana kaptanin kaptanla karada kararlar karaya
karayolu karekod kargo karineler karinenin karinesi karisi karisma karistirilmaya kasitli katlanir katlanma kavram kaybolan kayda kaydeder kaydedilir
kaydin kaydiyla kayikci kayin kayirma kaynaklanan kayyim kazanamazlar kazandirici kazandirmada kazi kenar kesfe kesfin kesinlesinceye kesintisiz kesit
keyfiyet kilan kilavuz kilinamaz kinayan kiralanamaz kiraliyan kirkambar kirkbes kirksekiz kirlenme kisaltilamaz kisaltmalar kisitlama kisitlanan
kisla kitle kiyas kiyilarda kiyilarindaki kizilay kobi kollektif komandit komiser komite komur konaklama konaklayan konfederasyon konismentoda
konismentonun konismentoya konismentoyu konkordato konseyi konsolidasyona konsolide konsolosluguna kontrolu konulamaz konvansiyonunun kooperatifcilik
kopru korkutan korkutma korkutulan koruyucu kotuniyet kredi kripto kullanamaz kullanilamaz kumar kuponlarda kurucu kurumsallasmanin kuskunun kuvvetle
kuvvetli langirt lazimgelen lojman madenlerde mahcuz mahfuzdur mahkum mahsuben makami makamlara makine maksadiyla maksatla maktul malen manen
manevrasi manzaralar marifetiyle marka maruz mazeret maznun mecra medya memleketin memlekette memnu memurlar menedilen mensubu mera meriyet mersis
mesaj meselelerde meselenin meshud mesru mesuliyetin meteorolojik mevsimlik meydana meydanlara meyhane mezardan milletvekili mirasbirakan modeli
molekuler muadili muaf muaftir muayyen mucadele mudahil muebbet muflis muhafizin muhalefet muhammen muharrer muhlet muhtac muhurleme muhurlenen
mukavelename mukerrirlere muktesep mumasil mumesillerinin mumessili munazaali munferit munhasiran munhasirdir murahhas musadere musbiteleriyle
mustehcen mutaaddit mutat muteber mutemerrit muteriz muteselsilen mutlak muvakkat muvazzaf muzekkere naip nakline naklini navlun nefret nerede
neticeler neticenin neticesi nezarethaneye nicin nihayet nirengi nisaba nisanlanma nisap noksanliklar nufuz objektif odulun odunc ogretim olagan
olamayacagini olamaz olanagi olanak olsalar olunceye olusturuluncaya omca omurgasinin onamamanin onaylattirilir onbes onbin onel oneren oneri
ongorulemez onikiden onlemler onleyici onmirasci onodeme onsekiz onsozlesme onursal orantili orantisizligin organ orgu ortulu otomatlar otopsi otuzgun
oybirligine oybirligini oybirligiyle oylamada ozgulendigine ozgulenen ozgulenir ozgulenme ozgurluklerini ozluk ozru pamuk paragraf paslanma patent
patlama patlayici paylasmada paylastirmada paylastlrllmasl pazarlamaci perakende petrol piramit pirinc pismanlik piyasasi piyasaya politikalar
promosyon propagandayla radyasyon radyo rahatsiz rakipler raportor razi reasurans reddedebilir reddeden reddeder reddedildigini reddedilen reddedilir
reddedilmisse reddolunan refakat refi rehabilite rehne rehni rejimine rejiminin rekabet reklam resmen retret riayet rihtima riziko romorkaj rotadan
ruchan rulet rusvet safra sagir saglararasi saglayici sahil sahiplenme sahiptirler sahsa sahsen saikte sakat salgin saliverilenin saman sanal sanatkar
santaj sapka sarfedebilirler sarhos sarkintilik sarsintisi savasta savurganlik savusur sayilamaz sebebiyet seferberlik seferin seffaf sekle sekli
sektorunde sendikal serikin seyirlik seyrusefere seyruseferinde siddet sifrenin sigortacilik silah simsar sinirlama sinirlandirilabilir
sinirlandirilmadigini sinirlandirmaya sinirlanmasinin sinirlayabilir sinirlayici sintinelerdeki siparis sirf sirlarini sistematik sisteme sistemi
sistemlerini sogutma sohret sokan somut sondaj sonuclandirilincaya sonuclandirilir sonuncular sorgulama sosyal soykirim sporcular sporda standartlarda
standartlarindaki standartlarini subaylar suiniyet sukadar sulama surastarya suratle surdurmede sureksiz suruklenen surulemez suyun tabiat tablolarini
tacir tahammulune tahrik tahriri tahvil taksiratli takvim takyit talikin talikler tamamen tamamlattirilir tamamlayici tanimlamayla tanimlanan tarh
tarihi tarim tasarlanan tasdikname taseronlarca taseronlardan tashih tasimada tasiyici tastik tatmin tavsiyelerde tavzih tayfalar tayin tazyik
teahhurunda teamul techizatinin tedavule tefecilik teftis tekemmul teker teklifnamenin teknolojik telef telekomunikasyon telgraf temas temyizen tenfiz
tercuman tereddude tereddut terimi teror tersane tesadufen tesellum teselsul teshir teskilat test tesvik tetkik tevdii tevdinin teyit tfrs tilt tiraji
tirnak tohum tontin toplanmada toplanmiya toplumsal toptan tore transseksuel tuccar tufekler tuketilebilen tuketim tukuruk turizm turuncgiller
tutukevinden tutukevine tutulamaz tuzel ucer ucyuz uhdesine ulasilan ulusal uluslararasi umulan umuma umumi uncu uncuye uretici ustsoy usulen usulu
uvey uygulamada uyusturucu uzerlerindeki uzlastirmaci vaadini vaat vakfa vakfeden vakfin vaki vakitsiz vaktinde vali varant vasitasiyla vasitasiyle
vazgecilemez vekaleten veremez veresiye verilemez verilinceye verimliligini vesikada vesikalarini vesikasi veyahut vitrinde vucudunda vucut vuku vukua
whatsapp yakici yanilan yanilma yaniltmanin yansittigini yansoy yapamaz yapilamaz yasaga yasagi yasak yasamini yavru yayimci yayimi yayimlanacaksa
yayimlananin yayimlatan yayin yedibucuk yediemin yerlesik yetenek yilsonu yirmibes yirmibin yirmibir yirmidort yoksun yollanabilir yonelik yoneltemez
yonteme yontemi yorumlanir yukarda yukarki yukletilemez yuksek yukumludurler yuzbin zabit zanaatkar zarfinda zehirlenme zehirli zenginlesen
zenginlesme zihinsel zimmet zina zincirleme ziyaa ziyai zorlama zorlayabilir zorlayici
`.split(/\s+/).filter(Boolean));

/** Soruda sık geçen sözcükler; tek harflik yazım hataları da tanınır ("neidr", "itraz"). */
const typed = `nedir nasil neden nerede zaman hangi kadar mumkun gerekir gerekli zorunlu davasi davayi davaya davanin suresi suresini surede itiraz itirazi iptal iptali artirim
artirma artisi tespit tespiti tahliye tahliyesi kiraci kiracinin sozlesme sozlesmesi alacak alacagi tazminat tazminati bosanma nafaka velayet miras mirasi icra takip takibi takibine
dilekce dilekcesi mahkeme mahkemesi istinaf temyiz zamanasimi arabulucu arabuluculuk hesaplanir hesaplama yapilir yapabilir yapmali acilir acabilir basvuru basvurulur ucreti ucretini
odenir odemiyor isveren kidem ihbar vekalet vekaletname tapu hukuk kanun madde sanik suclu sikayet ceza cezasi itirazin reddi karar karari kesin gorevli yetkili delil ispat`.split(/\s+/);

/** Tek ekleme, silme, değiştirme veya yan yana iki harfin yer değiştirmesi. */
function near(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const rest = (x: number, y: number) => a.slice(i + x) === b.slice(i + y);
  return rest(1, 1) || rest(1, 0) || rest(0, 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && rest(2, 2));
}

export function notName(word: string) {
  const value = fold(word).split(/['’]/)[0];
  if ([firstNames, softNames, surnames, termNames, homographs].some((names) => names.has(value))) return false;
  if (legal.has(value) || typed.includes(value)) return true;
  for (let size = value.length - 1; size > 4; size--) if (legal.has(value.slice(0, size))) return true;
  return value.length > 3 && typed.some((item) => near(value, item));
}
