import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { blocked, sensitive } from '@/lib/hukuk-ai/context';
import { notName } from '@/lib/hukuk-ai/not-names';
import { emptyVault, maskText } from '@/lib/hukuk-ai/pseudonyms';
import { quietMask } from '@/lib/hukuk-ai/quiet-mask';
import { approvalProblem } from '@/lib/hukuk-ai/redact';
import { samples } from './fixtures/masking-set';

const ask = (text: string, kept?: string[]) => quietMask(text, emptyVault(), kept);
describe('soru penceresiz maskelenir', () => {
  it.each(['ihtar neidr', 'bosanma davasi ne zmaan acilir', 'tahliye davsı kaç gün', 'kıdem tazminatı nasl hesaplanır', 'icra takibine itraz', 'Marka tescili nasıl yapılır?', 'Lojmanın tahliyesi için dava açılır mı?', 'İşe iade davasında ilk adım nedir?'])(
    'yazım hatası veya hukuk sözcüğü ad sayılmaz: %s', (text) => {
      expect(ask(text)).toMatchObject({ text, hidden: [] });
      expect(blocked(text)).toBe(false);
    });
  it('ad, numara ve kimlik giden metinde yoktur, sunucu denetiminden geçer', () => {
    const { text, hidden } = ask('Müvekkilim Ahmet Yılmaz (12345678901) kirayı ödemiyor, tel 0532 111 22 33');
    expect(text).not.toMatch(/Ahmet|Yılmaz|12345678901|0532/u);
    expect(approvalProblem(text, 4000)).toBeNull();
    expect(hidden.map((item) => item.value)).toEqual(['Ahmet Yılmaz', '12345678901', '0532 111 22 33']);
    expect(hidden.some((item) => item.doubt)).toBe(false);
  });
  it('ad olabilecek sözcük de gizlenir; yalnız o, kullanıcı isterse açık kalır', () => {
    for (const text of ['deniz bana borcunu ödemedi', 'zerkan paramı vermiyor']) expect(ask(text)).toMatchObject({ text: expect.stringMatching(/^\[KİŞİ-1\] /u), hidden: [{ doubt: true }] });
    expect(ask('zerkan paramı vermiyor', ['zerkan'])).toMatchObject({ text: 'zerkan paramı vermiyor', hidden: [] });
    expect(ask('ahmet paramı vermiyor', ['ahmet']).text).toContain('[KİŞİ-1]');
  });
  it('gerçek adlar "ad değil" listesine girmez', () => {
    for (const name of ['Ahmet', 'Deniz', 'Savaş', 'Yılmaz', 'zerkan', 'kartalcık', 'Kaya', 'Nedim', 'Nazlı', 'Davut', 'İtri']) expect(notName(name), name).toBe(false);
  });
  it.each(['Kasko ödeme yapmıyor', 'Kaskom hasarı karşılamadı', 'Taşeronun işçisi asıl işverenden alacak ister mi?', 'Malulen emeklilik', 'Mülakatın iptali için dava', 'Ziynet eşyaları kimde kalır?', 'Ziynet alacağı davası', 'Eşin rızası olmadan kefalet geçerli mi?', 'Eşimin borcundan sorumlu muyum?', 'Azilname nasıl düzenlenir?', 'Cezaevinden izin', 'Trendyol’dan aldığım ürün bozuk çıktı', 'Forkliftin çarptığı işçi'])(
    'cümle başındaki gündelik sözcük ad sayılmaz: %s', (text) => expect(ask(text)).toMatchObject({ text, hidden: [] }));
  it('gündelik sözcükten türeyen soyadı ve benzer adlar yine gizlenir', () => {
    for (const text of ['Traktörcü bey ödemedi', 'Kasap Hüseyin dolandırdı', 'Mahmut Kasap kirayı ödemedi', 'Çavuşoğlu tapuyu vermiyor', 'Esin kirayı ödemedi', 'Ziynet hanım kirayı ödemedi'])
      expect(ask(text).text, text).toContain('[KİŞİ-1]');
  });
  it('"adım Ahmet" yine korunur', () => {
    expect(sensitive('Benim adım neidi')).toBe(true);
    expect(maskText('benim adım ahmet', emptyVault()).text).not.toContain('ahmet');
  });
  it('bütün örnek metinler sessiz maskelemeden sonra sunucudan geçer', () => {
    for (const item of samples) {
      const raw = (typeof item === 'string' ? item : (item as { text: string }).text).replace(/[{}]/g, '').slice(0, 3800);
      expect(approvalProblem(ask(raw).text, 4000)).toBeNull();
    }
  });
  it('istekte ekrandaki ham metin değil etiketli metin vardır', () => {
    const screen = readFileSync('components/hukuk-ai/workspace.tsx', 'utf8');
    expect(screen).toContain('const question = masked.text;');
    expect(screen.slice(screen.indexOf("action: 'ask',confirmNames"), screen.indexOf('docId: (!file'))).not.toMatch(/typed|\bq\b|draft/u);
  });
});
