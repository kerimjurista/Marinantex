import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { pathToFileURL } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { checkParagraph } from "@/lib/udf/proofing/check";
import { createSpeller, type HunspellModule } from "@/lib/udf/proofing/hunspell";
import { checkPunctuation } from "@/lib/udf/proofing/punctuation";
import { SpellChecker } from "@/lib/udf/proofing/spelling";

let checker: SpellChecker;
beforeAll(async () => {
  const folder = `${process.cwd()}/public/yazim`;
  const engine = (await import(/* @vite-ignore */ pathToFileURL(`${folder}/hunspell.js`).href)) as { default: () => Promise<HunspellModule> };
  const unpack = (name: string) => new Uint8Array(gunzipSync(readFileSync(`${folder}/${name}.gz`)));
  checker = new SpellChecker(createSpeller(await engine.default(), unpack("tr.aff"), unpack("tr.dic")));
}, 30_000);

/** "hatalı → ilk öneri" */
const found = (text: string) => checkParagraph(text, checker).map(({ from, to, suggestions }) => `${text.slice(from, to)} → ${suggestions[0] ?? "-"}`);
const marks = (text: string) => checkPunctuation(text).map(({ from, to, suggestions }) => `${text.slice(from, to)} → ${suggestions[0] ?? "-"}`);

describe("yazım denetimi", () => {
  it.each([
    ["Müvekilin alacağı ödenmedi.", "Müvekilin → Müvekkilin"],
    ["Bu sebeb yeterlidir.", "sebeb → sebep"],
    ["Davalı telefonu açmıyo, yarın gidicem.", "açmıyo → açmıyor,gidicem → gideceğim"],
    ["Davaya başlıycam ama ödeyemiycem.", "başlıycam → başlayacağım,ama → ancak,ödeyemiycem → ödeyemeyeceğim"],
    ["Burdan bi belge alındı.", "Burdan → Buradan,bi → bir"],
    ["Tesekkur ederim, sozlesmeyi aldim.", "Tesekkur → Teşekkür,sozlesmeyi → sözleşmeyi,aldim → aldım"],
    ["Mahkemye dün başvuruldu.", "Mahkemye → Mahkemeye"],
    ["Hayırrr diyerek itiraz etti.", "Hayırrr → Hayır"],
    ["Davalı okadar geç ödedi ki tahhüt bozuldu.", "okadar → o kadar,tahhüt → taahhüt"],
    ["Davalı herkez gibi yanlız kaldı.", "herkez → herkes,yanlız → yalnız"],
    ["Orjinal belge dilekce ekindedir.", "Orjinal → Orijinal,dilekce → dilekçe"],
    ["İZMİR ASLİYE HUKUK MAHKMESİNE", "MAHKMESİNE → MAHKEMESİNE"],
    ["Dava Ankarada açıldı, geldimi bilinmiyor.", "Ankarada → Ankara'da,geldimi → geldi mi"],
    ["Asliye Ticaret Mahkmesi karar verdi.", "Mahkmesi → Mahkemesi"],
  ])("%s", (text, expected) => expect(found(text).join()).toBe(expected));

  it.each([
    "T.C. İSTANBUL ANADOLU 5. ASLİYE HUKUK MAHKEMESİNE",
    "DAVACI      : Kerim Yıldıztepe (T.C. Kimlik No: 11111111110)",
    "VEKİLİ : Av. Deniz Aksoylugil, Barbaros Mah. Çiçek Sk. No:12/3 Kadıköy/İstanbul",
    "6100 sayılı HMK'nın 119'uncu maddesi ve TBK m. 49 uyarınca davanın kabulüne karar verilmesini arz ve talep ederiz.",
    "Yargıtay 3. HD, 12.05.2021 tarih ve E. 2020/1234, K. 2021/4321 sayılı kararı aynı yöndedir.",
    "Hukukî ve maddî sebeplerle, ihtiyatî tedbir talebimizin kabulü gerekir; vekaletname ektedir.",
    "Murisin mirasbırakanın yaptığı muvazaalı temlik, izalei şuyu davasında incelenmiştir.",
    "Taraflar ayrı ayrı dinlendi, tek tek imzaladı ve yavaş yavaş anlaştı.",
    "Bilgi için info@ornekburo.com.tr veya www.ornekburo.com adresine, {{müvekkıl adı}} yazınız.",
    "Yıldıztepe’nin alacağı 5.000,00 TL olup faizi %9’dur.",
    "a) Tanık beyanları, b) Bilirkişi incelemesi, c) Keşif (gerekirse) vb. deliller.",
    "İİK md. 67 gereği itirazın iptali; Danıştay İDDK kararı… Tarih: ../../2026",
    "Fer'i müdahil vekili, re'sen gözetilecek hususları ve feragatnamenin geçersizliğini bildirdi.",
  ])("doğru metni çizmez: %s", (text) => expect(found(text)).toEqual([]));

  it("başka dildeki paragrafı denetlemez", () => {
    expect(found("This agreement shall be governed by the laws of England.")).toEqual([]);
  });

  it("önerilerde büyük harfi ve kıvrık kesmeyi korur", () => {
    expect(found("DAVACI MÜVEKİLİN beyanı")[0]).toBe("MÜVEKİLİN → MÜVEKKİLİN");
  });
});

describe("noktalama denetimi", () => {
  it.each([
    ["Dava açıldı , karar verildi .", " , → ,| . → ."],
    ["Bedel ödenmedi ,ihtar çekildi.", " , → , "],
    ["Bedel ödenmedi,ihtar çekildi.", ", → , "],
    ["Tutar 5,5 TL ve 1.250,50 TL oldu.", ""],
    ["Karar verildi.Davalı itiraz etti.", ". → . "],
    ["Dava  reddedildi.", "   →  "],
    ["DAVACI      :  Ali Veli", ""],
    ["Talep edilir..", ".. → ."],
    ["Belgeler ( ek 1 ) sunuldu.", "(  → (| ) → )"],
    ["Tahsilat 50% arttı, 500TL ödendi.", "50% → %50|TL →  TL"],
    ["Mahkeme ve ve davalı", "ve ve → ve"],
    ["Dava reddedildi. davacı istinafa başvurdu.", "d → D"],
    ["Sözleşme (ek 1 geçersizdir.", "( → -"],
    ["Hiç bir belge, bir çok tanık veya her hangi bir delil yok.", "Hiç bir → Hiçbir|bir çok → birçok|her hangi → herhangi"],
    ["Ödeme yada iade sözkonusu değildir.", "yada → ya da|sözkonusu → söz konusu"],
    ["1-) Sözleşme", ""],
    ["A.2) SÖZLEŞME", ""],
    ["Türk Borçlar Kanunu 'nun hükmü", " ' → '"],
  ])("%s", (text, expected) => expect(marks(text).map((item) => item.replace(/^ {2}(?= →)/, "  ")).join("|")).toBe(expected));
});
