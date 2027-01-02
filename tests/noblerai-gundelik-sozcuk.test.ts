import { beforeAll, describe, expect, it } from 'vitest';
import { emptyVault } from '@/lib/hukuk-ai/pseudonyms';
import { quietMask } from '@/lib/hukuk-ai/quiet-mask';
import { approvalProblem } from '@/lib/hukuk-ai/redact';
import { isWord, loadWords, usedAsPerson } from '@/lib/hukuk-ai/turkish';
import { samples } from './fixtures/masking-set';

const ask = (text: string) => quietMask(text, emptyVault());
beforeAll(async () => expect(await loadWords()).toBe(true));

describe('gündelik sözcük ad sanılmaz', () => {
  it.each([
    'Yayla evi satılırken muvafakat gerekir mi?', 'Çavuş rütbesinin geri alınmasına dava açılır mı?', 'Kasap dükkanı kiraladım, ruhsat alamadım', 'Terzi kumaşımı bozdu',
    'Güneş paneli bozuk çıktı', 'güneş paneli bozuk çıktı', 'Deniz suyu evime doldu', 'Kaya düştü, aracım hasar gördü', 'Halk otobüsü kaza yaptı', 'Sera ürünlerim zarar gördü',
    'Nadir hastalık ilacı karşılanmıyor', 'Instagram şifremi çaldılar ne yapabilirim?', 'Banka hesabıma haciz konuldu', 'Soyadımı değiştirmek istiyorum', 'Doğum tarihi düzeltme davası nerede açılır?',
    'Kanser hastası işçi işten çıkarılabilir mi?', 'Yanlış teşhis nedeniyle doktora dava açabilir miyim?', 'Pasaport iptali kararına nasıl itiraz edilir?', 'IBAN kiraya vermenin cezası nedir?',
    'Özel nitelikli kişisel veri nedir?', 'Ziraat Bankası kredi borcumu icraya verdi', 'Dershane parayı iade etmedi', 'yayla evi kaçak yapılmış, yıkılır mı',
  ])('%s', (text) => {
    expect(ask(text)).toMatchObject({ text, hidden: [] });
    expect(approvalProblem(text, 4000)).toBeNull();
  });
  it('müvekkilin yanındaki gündelik sözcük de açık kalır', () => {
    expect(ask('Müvekkilim traktör aldı. Traktör ayıplı çıktı.').hidden).toEqual([]);
    expect(ask('Müvekkilimin banka hesabına haciz kondu').hidden).toEqual([]);
  });
});

describe('kişi gibi kullanılan ve sözlükte olmayan ad yine gizlenir', () => {
  it.each([
    ['Yayla kirayı ödemedi', 'Yayla'], ['Çavuş borcunu ödemiyor', 'Çavuş'], ['Mahmut Yayla kirayı ödemedi', 'Yayla'], ['Güneş kirayı ödemedi', 'Güneş'], ['Kaya parayı vermiyor', 'Kaya'],
    ['deniz bana borcunu ödemedi', 'deniz'], ['Dün Güneş ile görüştüm', 'Güneş'], ['Güneş’in borcu var', 'Güneş'], ['zerkan paramı vermiyor', 'zerkan'], ['Rojhat işe gelmedi', 'Rojhat'],
    ['Sera kirayı ödemedi', 'Sera'], ['Yayla paramı vermiyor', 'Yayla'], ['Ogün paramı çaldı', 'Ogün'], ['Öykü velayeti istiyor', 'Öykü'], ['Traktörcü bey ödemedi', 'Traktörcü'], ['Kiracım Barış çıkmıyor', 'Barış'], ['Tuğçenaz aracımı çaldı', 'Tuğçenaz'], ['ABC Yapı Ltd. Şti. borcunu ödemedi', 'ABC'],
  ])('%s', (text, name) => {
    const masked = ask(text).text;
    expect(masked).not.toContain(name);
    expect(approvalProblem(masked, 4000)).toBeNull();
  });
  it('sözcük açık kalsa da değeri gizlenir', () => {
    for (const [text, value] of [['Şifrem abc12345 çalındı', 'abc12345'], ['Şifre: gizli', 'gizli'], ['Pasaport no U12345678', 'U12345678'], ['IBAN TR12 0006 2000 1234 0006 2987 65 hesabına', '2987'], ['Hesap no 1234567 dolu', '1234567'], ['Doğum tarihi 12.03.1980 yanlış', '1980'], ['Soyadım Yılmaz, değişir mi?', 'Yılmaz']]) {
      expect(approvalProblem(text, 4000), text).not.toBeNull();
      expect(ask(text).text, text).not.toContain(value);
    }
  });
  it('sözlük yüklüyken işaretli örneklerin hepsi sunucudan geçer', () => {
    for (const item of samples) {
      const raw = item.text.replace(/\{[^{}|]+\|([^{}]+)\}/g, '$1').slice(0, 3800);
      expect(approvalProblem(ask(raw).text, 4000)).toBeNull();
    }
  });
});

it('sözlük adları tanımaz, ekli sözcükleri tanır', () => {
  for (const word of ['kasap', 'kasaplar', 'yaylada']) expect(isWord(word), word).toBe(true);
  for (const name of ['zerkan', 'rojhat', 'berkecan', 'tugcenaz', 'aybuke', 'kartalcik', 'mirkan']) expect(isWord(name), name).toBe(false);
  expect(usedAsPerson(' kirayi odemedi')).toBe(true);
  expect(usedAsPerson(' paneli bozuk cikti')).toBe(false);
});
