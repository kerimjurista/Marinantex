import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AnswerCard } from '@/components/hukuk-ai/answer';
import { threadTitle, unverified } from '@/lib/hukuk-ai/guard';
import { threadDate } from '@/lib/hukuk-ai/local-tools';
import { paperHtml } from '@/lib/hukuk-ai/paper';
import { pieces, splitShort } from '@/lib/hukuk-ai/reveal';
import { branchWarning } from '@/lib/mevzuat/topics';

const show = (text: string) => renderToStaticMarkup(createElement(AnswerCard, { text }));
const words = (text: string) => text.replaceAll(unverified, '').match(/\S+/g);

describe('kısa cevap', () => {
  const long = 'Süre iki haftadır (HMK m. 345). Süre 12.05.2026 tarihinde başlar. Başvuru 3. Hukuk Dairesi önünde incelenir. Harç yatırılır. Dilekçe verilir.';
  it('en çok üç cümledir, kalanı Ayrıntı başlığına iner, hiçbir söz kaybolmaz', () => {
    const [short, rest] = splitShort(long + '\n\nİkinci paragraf.');
    expect(short).toBe('Süre iki haftadır (HMK m. 345). Süre 12.05.2026 tarihinde başlar. Başvuru 3. Hukuk Dairesi önünde incelenir.');
    expect(rest).toBe('Harç yatırılır. Dilekçe verilir.\n\nİkinci paragraf.');
  });
  it('uzun cümlelerde 450 karakteri aşmadan durur', () => {
    const one = 'A' + 'a'.repeat(300) + '.';
    expect(splitShort([one, one, one].join(' '))[0]).toBe(one);
  });
  it('kalın yazının ve madde işaretli listenin ortasından bölmez', () => {
    expect(splitShort('**İlk. Cümle.** İki. Üç. Dört.')[0].match(/\*\*/g)).toHaveLength(2);
    expect(splitShort('- Bir\n- İki\n- Üç\n- Dört')).toEqual(['- Bir\n- İki\n- Üç', '- Dört']);
  });
  it('doğrulanmadı işareti iki parçada da kalır', () => {
    const [short, rest] = splitShort('Bir. İki. Üç. Yargıtay böyle karar verir. ' + unverified);
    expect(short).toContain(unverified);
    expect(rest).toContain(unverified);
  });
  it('yargı kolu uyarısı cevabın yerine geçmez', () => {
    const [short] = splitShort(branchWarning + ' “Ceza”, ancak soru “Hukuk” usulüne ilişkin görünüyor.\n\nSüre iki haftadır.');
    expect(short).toMatch(/Ceza[\s\S]*Süre iki haftadır\.$/u);
  });
  it('boş bölüm ve yapay ara başlık göstermez', () => {
    const list = pieces('### Hukuki değerlendirme\n' + long + '\n\n### Önemli tarihler\n- İki hafta\n\n### Eksik bilgiler\n- Tebliğ tarihi');
    expect(list.map((piece) => piece.title)).toEqual(['Kısa cevap', 'Ayrıntı', 'Sonraki adım']);
    expect(list[2]).toMatchObject({ text: '- İki hafta', asks: [{ label: 'Tebliğ tarihi nedir?', draft: 'Tebliğ tarihi: ' }] });
    expect(words(list.slice(0, 2).map((piece) => piece.text).join(' '))).toEqual(words(long));
  });
});

it('atıf uyarısı yanıtın sonunda tek satırdır; satır içi etiket kalır', () => {
  const html = show('### Hukuki değerlendirme\nKVKK m. 5 uygulanır.\n\n### Riskler\n- Risk');
  expect(html.match(/Atıfları doğrulayın/g)).toHaveLength(1);
  expect(html.indexOf('hai-notice')).toBeGreaterThan(html.indexOf('Riskler'));
  expect(html).toContain('<details>');
  expect(html).toContain('hai-cite');
  expect(show('Merhaba.')).not.toContain('hai-notice');
});

describe('dilekçe kâğıdı', () => {
  const html = show('… SULH HUKUK MAHKEMESİNE\n\nDAVACI: [AD SOYAD], [KİŞİ-1]\n\nAÇIKLAMALAR\n\n1. KVKK m. 5 uygulanır.\n\nSONUÇ VE TALEP: Kabulünü talep ederim. …/…/……');
  it('mahkeme başlığı ortalı, bölüm başlıkları kalın, boşluklar vurguludur', () => {
    expect(html).toContain('<p class="hai-court">');
    expect(html.match(/hai-court/g)).toHaveLength(1);
    for (const name of ['DAVACI:', 'AÇIKLAMALAR', 'SONUÇ VE TALEP:']) expect(html).toContain('<strong>' + name + '</strong>');
    expect(html).toContain('<mark class="hai-blank">[AD SOYAD]</mark>');
    expect(html).toContain('<mark class="hai-blank">…/…/……</mark>');
    expect(html).toContain('hai-cite');
  });
  it('maskeleme etiketi boşluk sayılmaz ve metin değişmez', () => {
    expect(html).toContain(', [KİŞİ-1]');
    const plain = '<p>KONU: &lt;b&gt; [TARİH]</p>';
    expect(paperHtml(plain).replace(/<[^>]*>/g, '')).toBe(plain.replace(/<[^>]*>/g, ''));
  });
});

describe('sohbet geçmişi', () => {
  it('tarihi İstanbul gününe göre kısa yazar', () => {
    const now = new Date('2027-01-01T18:00:00Z');
    expect(threadDate('2027-01-01T11:29:00Z', now)).toBe('14:29');
    expect(threadDate('2026-12-31T20:30:00Z', now)).toBe('Dün');
    expect(threadDate('2026-12-31T21:30:00Z', now)).toBe('00:30');
    expect(threadDate('2026-12-27T10:00:00Z', now)).toBe('27 Ara');
    expect(threadDate('2025-12-27T10:00:00Z', now)).toBe('27 Ara 2025');
  });
  it('başlık yarım kalmaz', () => {
    expect(threadTitle('İdari işlemin iptali davasını kaç gün içinde açmalıyım?', '', 'Hukuki soru sor')).toBe('İdari işlemin iptali davasını kaç gün içinde açmalıyım');
    expect(threadTitle('Kira sözleşmesinin feshi nasıl gerçekleşir?', '', 'Hukuki soru sor')).toBe('Kira sözleşmesinin feshi');
    expect(threadTitle('İşveren beni geçerli neden göstermeden işten çıkardı, işe iade davası için ne yapmalıyım ve süre nedir?', '', 'Hukuki soru sor')).toBe('İşe iade');
    expect(threadTitle('Bir komşum bahçe duvarını benim arazime doğru genişletti ve bunu düzeltmeyi kabul etmiyor', '', 'Hukuki soru sor')).toMatch(/^.{20,60}…$/u);
  });
  it('belge işlemlerinin başlıkları belgenin konusuyla ayrılır', () => {
    const title = (answer: string) => threadTitle('Bu belgeyi özetle.', answer, 'Belge özetle');
    expect(title('## Konu\n- Konut kirasının artışına ilişkin ihtarname. Ayrıntı.')).not.toBe(title('## Konu\nAraç satış sözleşmesi. Ayrıntı.'));
    expect(title('## Konu\nAraç satış sözleşmesi. Ayrıntı.')).toBe('Belge özeti · Araç satış sözleşmesi');
    expect(title('## Konu\n[KİŞİ-1] adına düzenlenen vekâletname')).not.toContain('KİŞİ');
    expect(title('')).toBe('Belge özeti');
  });
});

it('ekranda üç yazı boyutu vardır', () => {
  const css = readFileSync('components/hukuk-ai/workspace.css', 'utf8');
  const sizes = [...css.replace(/clamp\([^)]*\)/g, '').matchAll(/font(?:-size)?:[^;}]*?(?<![\d.(])(\d+(?:\.\d+)?)px/g)].map((match) => match[1]);
  // Açılış ekranının selamlama başlığı akışkan boyuttadır, bu listeye girmez.
  expect(new Set(sizes)).toEqual(new Set(['13', '15', '17']));
});
