import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AnswerCard, AskMissing } from '@/components/hukuk-ai/answer';
import { blocked, privacyRanges, sanitize, sensitive, system } from '@/lib/hukuk-ai/context';
import { answerText } from '@/lib/hukuk-ai/export';
import { emptyVault, maskText } from '@/lib/hukuk-ai/pseudonyms';
import { approvalProblem } from '@/lib/hukuk-ai/redact';
import { missingAsks, missingRule, reviewSchema } from '@/lib/hukuk-ai/review';

describe('M1 avukatın gündelik sözcükleri', () => {
  it.each([
    'Müvekkilim kiracı. Tahliye emrine itiraz süresi nedir?',
    'müvekkilim işçi, kıdem tazminatı alabilir mi',
    'Müvekkilimiz ile karşı taraf arasında kira sözleşmesi var. Müvekkilin hakları nelerdir?',
    'MÜVEKKİL İŞTEN ÇIKARILDI, NE YAPABİLİR?',
    'muvekkilim 12.03.2026 tarihinde ödeme emri aldı, süre ne zaman biter',
    'Müvekkilim 125.000 TL alacaklı. İcra takibi nasıl başlatılır?',
    'Müvekkilim TBK 347 uyarınca tahliye edilebilir mi?',
    'Gizli ayıp nedir?',
    'Aracın gizli ayıplı çıkması hâlinde müvekkilim ne isteyebilir?',
    'Soruşturma gizli. Müvekkilim dosyayı inceleyebilir mi?',
    'Gizli kayıt delil olur mu?',
    'Gizlilik yükümlülüğünün ihlali hangi sonuçları doğurur?',
    'Sağlık raporu alan işçi işten çıkarılabilir mi?',
    'Uzun süreli hastalık nedeniyle fesih geçerli midir?',
    'Adres değişikliği bildirilmezse tebligat geçerli olur mu?',
    'Bilinen son adres ile yerleşim yeri farklıysa tebligat nereye yapılır?',
  ])('geçer: %s', (question) => {
    expect(privacyRanges(question)).toEqual([]);
    expect(blocked(question) || sensitive(question) || sanitize(question) !== question).toBe(false);
  });
  const personal = [
    'Müvekkilim Ahmet Yılmaz kiracı.',
    'Müvekkilim ahmet yılmaz kiracı.',
    'müvekkilim ahmet kirayı ödemedi',
    'Kiracı müvekkilim Ahmet kirayı ödemedi.',
    'Müvekkilim Zorbey kirayı ödemedi.',
    'Müvekkilim Kurgu Yapı A.Ş. alacaklı.',
    'Müvekkilimin kimlik numarası 12345678901.',
    'Müvekkilimin IBAN bilgisi TR33 0006 1005 1978 6457 8413 26.',
    'Müvekkilimin telefonu 0532 111 22 33.',
    'Müvekkilimin telefonu (532) 111-22-33.',
    'Müvekkilimin e-postası a@example.com.',
    'Müvekkilimin dosyası 2024/123 esas.',
    'Müvekkilim Lale Sok. No: 5 Kadıköy’de oturuyor.',
    'müvekkilim çamlık mah. defne sok. no 9 adresinde oturuyor',
    'Müvekkilimin plakası 34 ABC 123.',
    'adres çamlık defne no 9',
    'adres ankara çankaya',
    'Adres: örnek',
    'Ahmet Yılmaz hastalık nedeniyle işten çıkarıldı.',
    'ahmet yılmaz sağlık raporu aldı, işten çıkarılabilir mi',
    'Hastalık: örnek',
    'Sağlık raporu',
    'GİZLİ',
    'gizli belge',
    'Bu belge gizlidir.',
  ];
  it.each(personal)('engellenir: %s', (question) => {
    expect(privacyRanges(question).length).toBeGreaterThan(0);
    expect(blocked(question, true) || blocked(question)).toBe(true);
    expect(approvalProblem(question)).toBeTruthy();
  });
  it('kişisel bilgi maskelenince soru gönderilebilir', () => {
    for (const text of personal.slice(0, 15)) expect(approvalProblem(maskText(text, emptyVault()).text), text).toBeNull();
  });
  it('misafir ve üye yolu aynı kuralı kullanır', () => {
    for (const path of ['app/api/visitor/noblerai/route.ts', 'app/api/hukuk-ai/workspace/route.ts']) expect(readFileSync(path, 'utf8')).toMatch(/blocked\(question,/u);
  });
});

describe('M2 eksik bilgiler', () => {
  const answer = '### Hukuki değerlendirme\nSüre yedi gündür (İİK m. 62).\n\n### Eksik bilgiler\n- Tebliğ tarihi nedir?\n- Kira sözleşmesi yazılı mı?';
  const labels = (text: string) => missingAsks(text).asks.map((ask) => ask.label);
  it('soru ve kısa ifade tıklanabilir soru olur', () => {
    expect(missingAsks('- **Tebliğ tarihi nedir?**\n- Kira sözleşmesi yazılı mı?\n- Taşınmazın konut mu işyeri mi olduğu')).toEqual({ rest: '', asks: [
      { label: 'Tebliğ tarihi nedir?', draft: 'Tebliğ tarihi: ' },
      { label: 'Kira sözleşmesi yazılı mı?', draft: 'Kira sözleşmesi yazılı mı? ' },
      { label: 'Taşınmazın konut mu işyeri mi olduğu', draft: 'Taşınmazın konut mu işyeri mi olduğu: ' },
    ] });
    expect(labels('- İşe giriş tarihi.\n- Aylık kira bedeli')).toEqual(['İşe giriş tarihi nedir?', 'Aylık kira bedeli nedir?']);
  });
  it('kişisel bilgi sormaz, boş maddeyi göstermez', () => {
    expect(missingAsks('- Müvekkilin adı soyadı nedir?\n- T.C. kimlik numarası\n- Davalının adresi nedir?\n- Telefon numarası\n- Yok.\n- Eksik bilgi bulunmamaktadır.')).toEqual({ asks: [], rest: '' });
    expect(labels('- Kira sözleşmesinde adres değişikliği bildirildi mi?')).toHaveLength(1);
  });
  it('en çok üç düğme gösterir, kalanı ve uzun açıklamayı atmaz', () => {
    const { asks, rest } = missingAsks('- Bir tarihi\n- İki tarihi\n- Üç tarihi\n- Dört tarihi');
    expect(asks).toHaveLength(3);
    expect(rest).toBe('- Dört tarihi');
    expect(missingAsks('- Tebliğ tarihi belli değil. Bu nedenle sürenin son günü hesaplanamaz.')).toMatchObject({ asks: [] , rest: expect.stringContaining('hesaplanamaz') });
  });
  it('ekranda düğmedir, kopyada satırdır', () => {
    const html = renderToStaticMarkup(createElement(AskMissing.Provider, { value: { ask: () => {}, disabled: false } }, createElement(AnswerCard, { text: answer })));
    expect(html).toMatch(/<button[^>]*>Tebliğ tarihi nedir\?<\/button>/u);
    expect(renderToStaticMarkup(createElement(AnswerCard, { text: answer }))).toContain('<li>Tebliğ tarihi nedir?</li>');
    expect(answerText(answer)).toContain('Sonraki adım\n• Tebliğ tarihi nedir?\n• Kira sözleşmesi yazılı mı?');
  });
  it('kutuya yazılan başlangıç ve tarih gönderilebilir', () => {
    for (const { draft } of missingAsks('- Tebliğ tarihi nedir?\n- Kira sözleşmesi yazılı mı?').asks) expect(privacyRanges(draft + '12.03.2026')).toEqual([]);
  });
  it('kural ana ve yedek modele gider', () => {
    expect(system).toContain(missingRule);
    expect(reviewSchema.properties['Eksik bilgiler']).toMatchObject({ description: missingRule });
  });
});
