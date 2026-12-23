import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { blocked, sanitize, sensitive } from '@/lib/hukuk-ai/context';
import { groundPetition } from '@/lib/hukuk-ai/petition-guard';
import { fold, lowerSame, termNames } from '@/lib/hukuk-ai/names';
import { emptyVault, maskRest, maskSuspects, maskText, roleConflicts, separateTag, settleTag, type Vault } from '@/lib/hukuk-ai/pseudonyms';
import { approvalProblem, riskRanges } from '@/lib/hukuk-ai/redact';
import { restoreText } from '@/lib/hukuk-ai/restore';
import { groundTags, roleMark } from '@/lib/hukuk-ai/tags';
import { score, table } from './fixtures/masking-score';
import { samples } from './fixtures/masking-set';

// Bütün kişi, şirket, numara ve olaylar kurgusaldır.
const mask = (text: string, vault: Vault = emptyVault()) => maskText(text, vault);
const accepted = (text: string) => sanitize(text) === text && !sensitive(text) && !blocked(text);
const entity = (result: ReturnType<typeof mask>, value: string) => result.vault.entities.find((item) => item.value.toLocaleLowerCase('tr-TR') === value.toLocaleLowerCase('tr-TR'));

describe('M1 zıt taraflar', () => {
  it('a) farklı sıfatlı tek ad bağlanmaz, sorulur', () => {
    const result = mask('Davacı Fatma ile davalı Fatma Işık arasında');
    const lone = entity(result, 'Fatma')!, full = entity(result, 'Fatma Işık')!;
    expect(lone.tag).not.toBe(full.tag);
    expect(lone.candidates).toContain(full.tag);
    expect(result.text).toMatch(/^davacı \[KİŞİ-\d\] ile davalı \[KİŞİ-\d\] arasında$/iu);
  });
  it('a) iki tarafta da yalnız aynı ad varsa ayrı etiket alır; soyadında da geçerlidir', () => {
    const both = mask('Davacı Fatma, davalı Fatma aleyhine dava açtı.');
    expect(new Set(both.text.match(/\[KİŞİ-\d+\]/g)).size).toBe(2);
    const surname = mask('Alacaklı Yılmaz, borçlu Ahmet Yılmaz hakkında takip başlattı.');
    expect(new Set(surname.text.match(/\[KİŞİ-\d+\]/g)).size).toBe(2);
    expect(entity(surname, 'Yılmaz')!.candidates).toEqual([entity(surname, 'Ahmet Yılmaz')!.tag]);
  });
  it('a) aynı sıfatla veya sıfatsız geçen tek ad bağlanır', () => {
    expect(mask('Davacı Fatma Işık geldi. Davacı Fatma imzaladı. Işık gitti.').text.match(/\[KİŞİ-1\]/g)).toHaveLength(3);
  });
  it.each([['davacı', 'davalı'], ['alacaklı', 'borçlu'], ['kiraya veren', 'kiracı']])('b) %s / %s çelişkisi bildirilir ve ayrılabilir', (left, right) => {
    const result = mask(`${left} Ahmet Yılmaz geldi. ${right} Ahmet Yılmaz gitti.`);
    const conflicts = roleConflicts(result.text);
    expect(conflicts).toEqual([{ tag: '[KİŞİ-1]', roles: [left, right] }]);
    const apart = separateTag(result.text, result.vault, '[KİŞİ-1]', right);
    expect(roleConflicts(apart.text)).toEqual([]);
    expect(restoreText(apart.text, apart.vault)).toBe(restoreText(result.text, result.vault));
    expect(roleConflicts(`${left}: [KİŞİ-1]\n${right}: [KİŞİ-2]`)).toEqual([]);
  });
  it('b) ayrılan adın sıfatsız geçişi sessizce bağlanmaz', () => {
    const { text, vault } = mask('Alacaklı Hasan Çetinkaya, borçlu Hasan Çetinkaya. Dün hasan beyi gördüm.');
    const apart = separateTag(text, vault, '[KİŞİ-1]', 'borçlu');
    expect(apart.text).toBe('alacaklı [KİŞİ-1], borçlu [KİŞİ-2]. Dün [KİŞİ-3] beyi gördüm.');
    expect(apart.vault.entities.at(-1)!.candidates).toEqual(['[KİŞİ-1]', '[KİŞİ-2]']);
  });
  it('b) sorunun sıfatı belgeyle çelişirse sorulur, yanıt hatırlanır', () => {
    const document = mask('Davacı: Fatma Işık\nDavalı: Kemal Soylu');
    const question = mask('Davalı Fatma Işık ne yapmalı?', document.vault);
    expect(roleConflicts(question.text, question.vault)).toHaveLength(1);
    expect(roleConflicts(question.text, settleTag(question.vault, '[KİŞİ-1]', true))).toEqual([]);
    const lone = mask('Davalı Fatma ne yapmalı?', document.vault);
    expect(entity(lone, 'Fatma')!.candidates).toEqual(['[KİŞİ-1]']);
    const apart = settleTag(lone.vault, entity(lone, 'Fatma')!.tag, false);
    expect(mask('Davalı Fatma itiraz etti.', apart).text).toBe('davalı ' + entity(lone, 'Fatma')!.tag + ' itiraz etti.');
  });
  it('c) anlatımda kesin olan sıfat düzeltilir', () => {
    const source = 'Alacaklı: [KİŞİ-1]\nBorçlu: [KİŞİ-2]';
    expect(groundTags('Alacaklı [KİŞİ-2] takip başlatmıştır.', [source])).toBe('Alacaklı [KİŞİ-1] takip başlatmıştır.');
    expect(groundTags("**Borçlu [KİŞİ-1]**'in itirazı, alacaklı [KİŞİ-2]'ye", ['Alacaklı [KİŞİ-1] ile borçlu [KİŞİ-2] anlaştı.'])).toBe("**Borçlu [KİŞİ-2]**'in itirazı, alacaklı [KİŞİ-1]'ye");
    expect(groundTags('Davalı [KİŞİ-1] ödemedi.', ['Davacı: [KİŞİ-1]\nDavalı borçlu: [KİŞİ-2]'])).toBe('Davalı [KİŞİ-2] ödemedi.');
    expect(groundTags('Davalı-borçlu [KİŞİ-1] ile davalılar [KİŞİ-1] ve [KİŞİ-2]', ['Davacı: [KİŞİ-1]\nDavalı borçlu: [KİŞİ-2]'])).toBe('Davalı-borçlu [KİŞİ-2] ile davalılar [KİŞİ-1]' + roleMark + ' ve [KİŞİ-2]');
    expect(groundTags('Davalı [KİŞİ-1] ödemedi.', ['Davacı: [KİŞİ-1]'])).toBe('Davalı [KİŞİ-1]' + roleMark + ' ödemedi.');
    expect(groundTags('[KİŞİ-2] (alacaklı) takip başlattı.', [source])).toBe('[KİŞİ-1] (alacaklı) takip başlattı.');
  });
  it('c) kesin olmayan sıfat işaretlenir, doğru olana ve vekile dokunulmaz', () => {
    const many = 'Borçlular: [KİŞİ-2] ve [KİŞİ-3]\nAlacaklı: [KİŞİ-1]\nAlacaklı vekili: [KİŞİ-4]';
    expect(groundTags('Borçlu [KİŞİ-1] ödemedi.', [many])).toBe('Borçlu [KİŞİ-1]' + roleMark + ' ödemedi.');
    for (const text of ['Borçlu [KİŞİ-3] ödemedi.', 'Alacaklı vekili [KİŞİ-4] geldi.', 'Borçluya [KİŞİ-1] ihtar çekti.', 'Davacı [KİŞİ-2] itiraz eder.']) expect(groundTags(text, [many])).toBe(text);
  });
});

describe('M2 fark edilmeyen adlar', () => {
  it('a) sıfattan sonraki küçük harfli adlar', () => {
    const result = mask('borçlu ahmet yılmaz, alacaklı ayşe kaya');
    expect(result.text).toBe('borçlu [KİŞİ-1], alacaklı [KİŞİ-2]');
    expect(mask("Kefil o'nur kılıç").text).toMatch(/^kefil \[KİŞİ-1\]$/iu);
  });
  it('b) anne ve baba adı', () => {
    expect(mask('anne adı Hatice, baba adı Osman').text).toBe('anne adı [KİŞİ-1], baba adı [KİŞİ-2]');
    expect(mask('ANNE ADI: HATİCE BABA ADI: OSMAN').text).not.toMatch(/hatice|osman/iu);
  });
  it('c) bilinen kişinin küçük harfli geçişi', () => {
    const { text } = mask('Hasan Çetinkaya geldi. Dün hasan beyi gördüm. çetinkaya imzaladı, hasan çetinkayanın borcu var.');
    expect(text).toMatch(/^\[KİŞİ-1\] geldi\. Dün \[KİŞİ-1\] beyi gördüm\. \[KİŞİ-1\] imzaladı, \[KİŞİ-1\]'nın borcu var\.$/u);
  });
  it('d) parçalı adlar', () => {
    for (const name of ['Elif Öztürk-Demir', 'Muhammed el-Halil', 'Jean-Paul Kurmaca', "Selim D'Angelo"]) expect(mask(`Dün ${name} geldi.`).text).toBe('Dün [KİŞİ-1] geldi.');
    expect(mask('Elif Öztürk-Demir, Öztürk-Demir soyadını kullanır.').text).toBe('[KİŞİ-1], [KİŞİ-1] soyadını kullanır.');
  });
  it('e) baş harfler', () => {
    expect(mask('Davacı A.Y. ile davalı M.K. geldi. A.Y.’nin alacağı var.').text).toMatch(/^davacı \[KİŞİ-1\] ile davalı \[KİŞİ-2\] geldi\. \[KİŞİ-1\]['’]nin alacağı var\.$/iu);
    for (const text of ['T.C. Anayasası', 'T.B.K. m. 117', '3. H.D. kararı', 'M.K. m. 2', 'K.D.V. dahil', 'A.Ş. unvanı']) expect(mask(text).vault.entities).toEqual([]);
  });
  it('emin olunamayan ad onay ekranında işaretlenir', () => {
    expect(mask('Duruşmada Kartal konuştu, borçlu kartalcık itiraz etti.').suspects).toEqual(expect.arrayContaining(['Kartal', 'kartalcık']));
    const unsure = mask('Duruşmada Kartal konuştu. kartal gitti.');
    expect(maskSuspects(unsure.text, unsure.vault, unsure.suspects!).text).not.toMatch(/kartal/iu);
    expect(mask('Ayşe Kaya geldi. Sonra kaya imzaladı.').suspects).toEqual(['kaya']);
    // Harf büyüklüğünün yol göstermediği satırda tanınmayan sözcük sessizce geçmez.
    for (const [text, word] of [['dün parkta zerkan ile buluştuk', 'zerkan'], ['deniz bana borcunu ödemedi', 'deniz'], ['ZERKAN PARAYI ALDI', 'ZERKAN'], ['Toplantıya Zerkan katıldı.', 'Zerkan']]) expect(mask(text).suspects).toEqual([word]);
    // Hem ad hem gündelik sözcük olanlar, kişi gibi kullanıldığında işaretlenir.
    for (const [text, word] of [['barış bana borçlu', 'barış'], ['Barış parayı aldı.', 'Barış'], ['yağmur evi boşaltmadı', 'yağmur'], ['arkadaşım toprak parayı vermedi', 'toprak'], ["Parayı Barış'a verdim.", 'Barış']]) expect(mask(text).suspects).toEqual([word]);
    // Soyadı gündelik bir sıfat olduğunda da sessizce kalmaz.
    expect(mask('teslim eden: nurettin saygılı tc 40718253966\nnurettin saygılı imzaladı').text).toBe('teslim eden: [KİŞİ-1] tc [TCKN-1]\n[KİŞİ-1] imzaladı');
    expect(mask('borçlu mehmet uslu, alacaklı ayşe duyarlı ile anlaştı').text).toBe('borçlu [KİŞİ-1], alacaklı [KİŞİ-2] ile anlaştı');
    expect(mask('dün ahmet saygılı bize geldi').suspects).toEqual(['saygılı']);
    expect(mask('çiçek hanım geldi').text).toBe('[KİŞİ-1] hanım geldi');
    for (const text of ['Taraflar barış içinde ayrıldı.', 'Deniz hukuku uygulanır.', 'Güven ilişkisi sarsıldı.', 'Yağmur nedeniyle inşaat durdu.', 'kiracım iki aydır kirayı ödemiyor nasıl tahliye edebilirim', 'nişanlım evlenmekten vazgeçti takıları geri alabilir miyim', 'KİRA ARTIŞ ORANI NE KADAR OLMALI', 'Kira sözleşmesi nasıl feshedilir?', 'Boşanma davasında nafaka nasıl hesaplanır, eşim çalışıyor.', 'Belediyeye şikâyet ettim. Güzel bir çözüm arıyorum.']) expect(mask(text).suspects).toEqual([]);
  });
});

// FAZ 12 M0
describe('ad da olabilen terimler', () => {
  const upper = (text: string) => text.toLocaleUpperCase('tr-TR');
  const title = (word: string) => upper(word[0]) + word.slice(1);
  it('kiraya veren ile kiracı aynı soyadını taşısa da ayrılır', () => {
    for (const text of ['Kiraya veren : Hüseyin Avni ERTÜRK / Kiracı : Melis ERTÜRK', 'Kiraya veren : Hüseyin Avni ERTÜRK\nKiracı : Melis ERTÜRK', 'KİRAYA VEREN : HÜSEYİN AVNİ ERTÜRK\nKİRACI : MELİS ERTÜRK']) {
      const result = mask(text);
      expect(result.vault.entities.map((entity) => lowerSame(entity.value))).toEqual(['hüseyin avni ertürk', 'melis ertürk']);
      expect(result.text).toMatch(/: \[KİŞİ-1\][\s/]+.*: \[KİŞİ-2\]$/u);
    }
    expect(mask('Davacı Mehmet Vekil Ertürk geldi.').text).toBe('davacı [KİŞİ-1] geldi.');
    expect(mask('Davacı Ahmet Sayın geldi.').text).toBe('davacı [KİŞİ-1] geldi.');
  });
  it.each([...termNames])('%s iki ad parçası arasında ve taraf satırında addır', (word) => {
    const lines = [`Davacı Mehmet ${title(word)} Ertürk geldi.`, `Kiraya veren : Mehmet ${title(word)} ERTÜRK`, upper(`Davalı: Mehmet ${word} Ertürk`)];
    if (!/^(?:bay|bayan|sayin|hanim|bey|hoca|abi)$/.test(word)) lines.push(`Davacı: ${title(word)} Ertürk`);
    for (const line of lines) {
      const { vault, text } = mask(line);
      expect([line, vault.entities.length, text.includes('[KİŞİ-1]')]).toEqual([line, 1, true]);
      expect(lowerSame(vault.entities[0].value)).toContain('ertürk');
      expect(lowerSame(text)).not.toMatch(/mehmet|ertürk/u);
    }
  });
  it.each(['SATICI AHMET KAYA ALICI MEHMET ÖZ', 'SATICI AHMET ALICI MEHMET', 'Satıcı Ahmet Alıcı Mehmet Öz', 'DAVACI AHMET YILMAZ VEKİLİ MEHMET KAYA', 'DAVACI AHMET VEKİL MEHMET KAYA', 'Davacı Ahmet Vekili Av. Mehmet Kaya'])('%s iki ayrı kişidir', (line) => {
    expect(mask(line).vault.entities).toHaveLength(2);
  });
  it('terim, terim olarak kalır', () => {
    for (const [line, kept] of [['Davacı Ali Dava değeri 10.000 TL', 'dava değeri'], ['Davacı Ali Karar Düzeltme istedi', 'karar düzeltme'], ['Ayşe Teslim Tutanağı', 'teslim tutanağı'], ['DAVACI: ALİ DAVA DEĞERİ: 10 TL', 'dava değeri'], ['Hasan Delil Listesi', 'delil listesi']]) expect(lowerSame(mask(line).text)).toContain(kept);
  });
  it('taraf satırındaki etiket karşı tarafın satırında da geçerse, araya sözcük girse bile sorulur', () => {
    for (const text of ['Kiraya veren : [KİŞİ-2] avni [KİŞİ-1] / Kiracı : [KİŞİ-1]', 'Alacaklı: [ŞİRKET-1] yetkilisi olan [KİŞİ-1]\nBorçlu: Bay [KİŞİ-1]']) expect(roleConflicts(text).map((item) => item.tag)).toEqual(['[KİŞİ-1]']);
    for (const text of ['Davacı: [KİŞİ-1], davalı [KİŞİ-2] aleyhine\nDavalı: [KİŞİ-2]', 'Davacı vekili: Av. [KİŞİ-3]\nDavalı: [KİŞİ-2] vekili [KİŞİ-3]', 'Davacı: [KİŞİ-1]. Davalı [KİŞİ-2] ödemedi.']) expect(roleConflicts(text)).toEqual([]);
  });
  it.each([['Ehliyet no 123456', '123456'], ['Sürücü belgesi no: 34567', '34567'], ['Poliçe No: 1234-5678/1', '1234-5678/1'], ['Abone numarası 4455667 olan', '4455667'], ['Ticaret sicil no 123456-5', '123456-5'], ['Sicil No: AB-1234', 'AB-1234'], ['abone no: 5321234567', '5321234567']])('%s numarası [BİLGİ-n] olur', (line, value) => {
    const { text, vault } = mask(line);
    expect(text).toContain('[BİLGİ-1]');
    expect(vault.entities.map((entity) => entity.value)).toEqual([value]);
  });
  it('numara olmayan geçişler kalır', () => {
    for (const line of ['ehliyeti 2020 yılında aldı', 'poliçe 2026 yılında', 'sicil amirliği 3 gün']) expect(mask(line).text).toBe(line);
    expect(mask('Poliçe no 12345 01.02.2026 tarihli').text).toBe('Poliçe no [BİLGİ-1] 01.02.2026 tarihli');
  });
});

// FAZ 13 M0
describe('adı da soyadı da terim olan kişi', () => {
  const words = [...new Set(readFileSync('lib/hukuk-ai/names.ts', 'utf8').match(/termNames = set\(`([^`]+)/)![1].trim().split(/\s+/))];
  const title = (word: string) => word[0].toLocaleUpperCase('tr-TR') + word.slice(1);
  let seed = 20261223;
  const pick = () => words[Math.floor(((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296) * words.length)];
  const pairs = Array.from({ length: 200 }, () => {
    const first = pick();
    let last = first;
    while (last === first) last = pick();
    return title(first) + ' ' + title(last);
  });
  it.each<[string, (name: string) => string]>([
    ['taraf satırı', (name) => 'DAVACI: ' + name],
    ['Adı Soyadı', (name) => 'Adı Soyadı : ' + name],
    ['Davacı X', (name) => `Davacı ${name} kira bedelini ödememiştir.`],
    ['cümle ortası', (name) => `Taşınmazı geçen yıl ${name} teslim almış, anahtarı iade etmemiştir.`],
  ])('%s: 200 çiftten hiçbiri sessiz kaçmaz', (_name, sentence) => {
    const silent = pairs.filter((name) => {
      const result = mask(sentence(name));
      const doubts = result.suspects!.map(fold);
      return name.split(' ').map(fold).some((word) => new RegExp('(?<!\\p{L})' + word + '(?!\\p{L})', 'u').test(fold(result.text)) && !doubts.includes(word));
    });
    expect(silent).toEqual([]);
  });
  it('taraf satırında maskelenir, düz cümlede sorulur', () => {
    expect(mask('DAVACI: Adalet Küçük').text).toBe('DAVACI: [KİŞİ-1]');
    expect(mask('Adı Soyadı : Emek Taşçı').text).toBe('adı : [KİŞİ-1]');
    expect(mask('Davacı Vekili: Av. Adalet Küçük').text).toBe('davacı vekili: av. [KİŞİ-1]');
    expect(mask('Davacı Adalet Kaynak kira bedelini ödememiştir.').suspects).toEqual(['Adalet', 'Kaynak']);
    expect(mask('davacı: adalet küçük').suspects).toEqual(['adalet', 'küçük']);
    expect(mask('Davacı: Emek Taşçı Vekili: Av. Vefa Kaynak').vault.entities.map((item) => item.value)).toEqual(['Emek Taşçı', 'Vefa Kaynak']);
  });
  it.each(['Davalı: Sosyal Güvenlik Kurumu Başkanlığı', 'Davalı: Maliye Hazinesi', 'DAVALI: KAT MALİKLERİ KURULU', 'Davacı: Kiraya Veren', 'Davacı: Kira Alacağı', 'İşveren: Özel Sağlık Hizmetleri'])('%s kişi değildir', (line) => {
    expect(mask(line).vault.entities).toEqual([]);
  });
  it('alt satıra kayan soyadı üstteki ada aittir, belirsizse sorulur', () => {
    const joined = mask('Kiraya veren : Hüseyin Avni\nERTÜRK\nKiracı : Melis ERTÜRK');
    expect(joined.text).toBe('Kiraya veren : [KİŞİ-1]\nKiracı : [KİŞİ-2]');
    expect(joined.vault.entities.map((item) => item.value)).toEqual(['Hüseyin Avni ERTÜRK', 'Melis ERTÜRK']);
    for (const text of ['Kiraya veren : Hüseyin Kaya\nERTÜRK\nKiracı : Melis ERTÜRK', 'Kiraya veren : Hüseyin Avni\n\nERTÜRK\nKiracı : Melis ERTÜRK']) expect(mask(text).vault.entities[2]).toMatchObject({ value: 'ERTÜRK', candidates: ['[KİŞİ-1]', '[KİŞİ-2]'] });
    expect(mask('Kiraya veren : Hüseyin Avni\nKONU\nKiracı : Melis ERTÜRK').vault.entities).toHaveLength(2);
  });
  it.each([['Tesisat no: 4012345', '4012345'], ['Ehliyet seri no A 123456', 'A 123456'], ['tesisat numarası 4012345678 olan', '4012345678']])('%s', (line, value) => {
    const { vault, suspects } = mask(line);
    expect([vault.entities.map((item) => item.tag + item.value), suspects]).toEqual([['[BİLGİ-1]' + value], []]);
  });
});

describe('M3 bilgi kaybı', () => {
  it('a) adres cümle sonunda biter', () => {
    const { text, vault } = mask('Adres: Cumhuriyet Mh. Lale Sk. 5/3 Bornova İzmir. Dava değeri 10.000 TL');
    expect(text).toBe('[ADRES-1]. Dava değeri 10.000 TL');
    expect(vault.entities[0].value).toBe('Cumhuriyet Mh. Lale Sk. 5/3 Bornova İzmir');
  });
  it.each(['Adres: Lale Mah. No: 5 Bornova 12.03.2026 tarihinde', 'Adres: Lale Mah. No: 5 Bornova 10.000 TL', 'Adres: Lale Mah. No: 5 Bornova Davalı Ayşe Kaya', 'Adres: Lale Mah. No: 5\nTutar 10.000 TL', 'Lale Mah. Gül Sok. No: 5 Bornova İzmir. Borçlu Ayşe Kaya 10.000 TL'])('a) adres tutar, tarih ve tarafı yutmaz: %s', (raw) => {
    const { text, vault } = mask(raw);
    expect(vault.entities.filter((item) => item.kind === 'ADRES')).toHaveLength(1);
    const { value } = vault.entities.find((item) => item.kind === 'ADRES')!;
    expect(value).not.toMatch(/10\.000|2026|Ayşe|Davalı|Tutar/u);
    for (const kept of ['10.000 TL', '12.03.2026']) if (raw.includes(kept)) expect(text).toContain(kept);
  });
  it.each(['125.450.000,00 TL', '125.450.000,00 ₺', '1.250.000.000 TL', '12.345.678.901,50 TL', '125.450.000,00TL'])('b) %s aslı gibi kalır ve dilekçede korunur', (amount) => {
    const { text } = mask(`Takip tutarı ${amount} olarak hesaplandı.`);
    expect(text).toBe(`Takip tutarı ${amount} olarak hesaplandı.`);
    expect(accepted(text)).toBe(true);
    expect(approvalProblem(text)).toBeNull();
    expect(groundPetition(`**KONU:** ${amount} alacak`, 'petition', text)).toContain(amount);
  });
  it('b) TL işareti büyük harfli satırda da değişmez', () => {
    expect(mask('TAKİP TUTARI 48.500,00 TL ALACAK').text).toContain('48.500,00 TL');
  });
  it.each([
    '0532 111 22 33', '05321112233', '+90 532 111 22 33', '532.111.22.33', '0.532.111.22.33 TL', '12345678901', '12345678901 TL', '123 456 789 01', '123.456.789.01 TL', 'TR12 0001 0012 3456 7890 1234 56', 'TR12 0001 0012 3456 7890 1234 56 TL',
    '1234567890', '1234567890 TL', '125.450.000', '125 450 000 TL', '125-450-000 TL', '125.450.000 numaralı', '5 125.450.000 TL', '125.450.000.12 TL', '125.450.000 TLX', '1.125.450.000.000.000 TL', '0.125.450.000 TL',
  ])('b) sunucu %s değerini yine reddeder', (value) => expect(accepted('Numara ' + value)).toBe(false));
});

describe('M4 yanlış maskelemeler', () => {
  it.each(['ÖRNEK NO: 7', 'İLAMSIZ TAKİPLERDE ÖDEME EMRİ', 'Vergi No', "ANKARA 6. AİLE MAHKEMESİ HÂKİMLİĞİ'NE", 'Kadıköy Şubesi', 'KADIKÖY ŞUBESİ', 'DURUŞMA TUTANAĞI', 'BELİRSİZ SÜRELİ İŞ SÖZLEŞMESİ'])('a) %s kişi sayılmaz', (raw) => {
    const { text, vault } = mask(raw);
    expect(vault.entities).toEqual([]);
    expect(text.toLocaleLowerCase('tr-TR')).toBe(raw.toLocaleLowerCase('tr-TR'));
    expect(accepted(text)).toBe(true);
  });
  it.each(['Caferağa Mahallesi Moda Caddesi No 45', 'Caferağa Mah. Moda Cad. No:45 D:3 Kadıköy/İstanbul', 'CAFERAĞA MAHALLESİ MODA CADDESİ NO 45', 'caferağa mahallesi moda caddesi no 45'])('b) %s tek adrestir', (raw) => {
    expect(mask(raw).text).toBe('[ADRES-1]');
    expect(mask('Taşınmaz ' + raw + ' adresindedir.').text).toBe('Taşınmaz [ADRES-1] adresindedir.');
  });
  it('c) etiket sözcüğü ada yapışmaz', () => {
    const { text, vault } = mask('Borçlu: Murat Şahin\nMurat ŞAHİN  Pasaport: U12345678');
    expect(vault.entities.filter((item) => item.kind === 'KİŞİ')).toHaveLength(1);
    expect(text).not.toMatch(/U12345678|Şahin/iu);
    expect(accepted(text)).toBe(true);
  });
  it('d) kurumun bütün yazımları tek etikettir', () => {
    const { vault } = mask("Türkiye İş Bankası A.Ş. ödedi. TÜRKİYE İŞ BANKASI A.Ş. bildirdi. Türkiye İş Bankası'ndan yazı geldi. T. İş Bankası Kadıköy Şubesi. İş Bankası hesabı.");
    expect(vault.entities.map((item) => item.kind)).toEqual(['ŞİRKET']);
    for (const text of ['İşçi Mehmet Öz İşveren Kurgu İnşaat Ltd. Şti.', 'işçi mehmet öz ve işveren kurgu inşaat ltd şti', 'Davacı Mehmet Öz ile Davalı Kurgu İnşaat A.Ş.']) expect(mask(text).vault.entities.map((item) => item.kind).sort()).toEqual(['KİŞİ', 'ŞİRKET']);
    expect(new Set(mask('T.C. Ziraat Bankası A.Ş. ile Ziraat Bankası ve Halk Bankası').text.match(/\[ŞİRKET-\d\]/g)).size).toBe(2);
  });
});

describe('M5 deneme seti', () => {
  const scores = samples.map((sample) => score(sample, (raw) => mask(raw)));
  it('en az 20 belge vardır, yarısı bozuk yazımlıdır', () => {
    expect(samples.length).toBeGreaterThanOrEqual(20);
    expect(samples.filter((sample) => sample.dirty).length).toBeGreaterThanOrEqual(samples.length / 2);
    for (const type of ['ödeme emri', 'dava dilekçesi', 'cevap dilekçesi', 'ihtarname', 'kira sözleşmesi', 'iş sözleşmesi', 'bilirkişi raporu', 'tutanak']) expect(samples.some((sample) => sample.type === type)).toBe(true);
  });
  it.each(scores.map((item) => [item.name, item] as const))('%s: taraf karışmaz, kimlik, IBAN ve telefon kaçmaz', (_name, item) => {
    expect(item.mixed).toEqual([]);
    expect([item.missed, item.wrong, item.split]).toEqual([[], [], []]);
    expect(item.critical).toEqual([]);
    // İşaretlenmeden kaçan bilgi yoktur.
    expect(item.missed).toEqual([]);
  });
  it.each(samples)('$name: maskeli metin sunucunun kurallarından geçer', (sample) => {
    const plain = sample.text.replace(/\{\w+\|([^}]*)\}/g, '$1');
    const { text, vault } = mask(plain);
    // "gizlilik" ve "banka hesabı" gibi sözcükler ekranda işaretli kalabilir; ad veya numara kalmaz.
    expect(riskRanges(text).filter((risk) => risk.kind === 'party' || /\d/.test(text.slice(risk.start, risk.end)))).toEqual([]);
    expect(approvalProblem(maskRest(plain, emptyVault()).text)).toBeNull();
    // Maskeli metin yeniden işlenince değişmez.
    expect(mask(text, vault).text).toBe(text);
  });
  it('tablo', () => {
    if (process.env.TABLO) console.log(table(scores));
  });
});
