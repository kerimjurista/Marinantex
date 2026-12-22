import { expect, it } from 'vitest';
import { petitionFromAnswer, readTransfer } from '../lib/petition-wizard/from-noblerai';
import { detectedDates, structuredReview } from '../lib/hukuk-ai/review';
import { exportText, sourceLink } from '../lib/hukuk-ai/export';
import { renderAnswer, rulings } from '../lib/hukuk-ai/markdown';

const answer = `### Hukuki değerlendirme
Kiraya veren, on yıllık uzama süresi sonunda sözleşmeyi sona erdirebilir. Bu hak, Türk Borçlar Kanunu m. 347 kapsamındadır. En az üç ay önce yazılı bildirim gerekir. Tahliye davası Sulh Hukuk Mahkemesi önünde açılır.

### Önemli tarihler
- Uzama yılının bitiminden en az üç ay önce bildirim

### Riskler
- Süre kaçırılabilir.

### Eksik bilgiler
- Sözleşmenin başlangıç tarihi
- Kiracının taşınmazdan tahliyesi

### Mevzuat
- Türk Borçlar Kanunu m. 347

### İçtihat
- Yargıtay 3. Hukuk Dairesi 2031/123 E. kararında bu görüş açıklanır.`;

it('fills wizard fields from a structured answer', () => {
  const f = petitionFromAnswer(answer, 'On yıllık uzama süresi dolan kiracının tahliyesi için dava dilekçesi hazırla');
  expect(f.petition_type).toBe('Dava Dilekcesi');
  expect(f.subject).toBe('On yıllık uzama süresi dolan kiracının tahliyesi');
  expect(f.court_name).toBe('Sulh Hukuk Mahkemesi');
  expect(f.event_summary).toContain('Kiraya veren');
  expect(f.legal_reasons).toContain('Türk Borçlar Kanunu m. 347');
  expect(f.legal_reasons).toContain('doğrulanmadı — resmî kaynaktan teyit edin');
  // Eksik bilgi satırı talep değildir.
  expect(f.requests).toEqual(['Kiracının taşınmazdan tahliyesi']);
});
it('leaves the court empty when several courts are mentioned and omits unknown fields', () => {
  const f = petitionFromAnswer('Aile Mahkemesi veya Asliye Hukuk Mahkemesi görevli olabilir.', 'Görevli mahkeme hangisi?');
  expect(f.court_name).toBeUndefined();
  expect(f.petition_type).toBeUndefined();
  expect(f.requests).toBeUndefined();
  expect(f.subject).toBe('Görevli mahkeme hangisi?');
});
it('reads the sections of a drafted petition', () => {
  const f = petitionFromAnswer('… SULH CEZA HÂKİMLİĞİNE\n\nTARAFLAR\nİTİRAZ EDEN: [Ad]\n\nKONU: İdari para cezasına itiraz\n\n**AÇIKLAMALAR**\n1. Ceza tebliğ edildi.\n\nHUKUKİ SEBEPLER: Kabahatler Kanunu m. 27\n\nDELİLLER\n- Tutanak\n\nSONUÇ VE TALEP\n1. İdari para cezasının kaldırılmasını talep ederim.\n\nEKLER\n1. Tutanak örneği', 'İdari para cezasına itiraz dilekçesi hazırla');
  expect(f).toEqual({
    petition_type: 'Itiraz Dilekcesi', subject: 'İdari para cezasına itiraz', court_name: 'Sulh Ceza Hâkimliği',
    event_summary: '1. Ceza tebliğ edildi.', legal_reasons: 'Kabahatler Kanunu m. 27',
    requests: ['İdari para cezasının kaldırılmasını talep ederim.'],
  });
});
it('keeps the objection wording in the subject', () => {
  expect(petitionFromAnswer('Süre 15 gündür.', 'İdari para cezasına itiraz dilekçesi hazırla').subject).toBe('İdari para cezasına itiraz');
});
it('accepts only the matching transfer record', () => {
  const raw = JSON.stringify({ id: 'a', text: 'x', title: 'y', at: 1 });
  expect(readTransfer(raw, 'a')?.text).toBe('x');
  for (const [r, id] of [[raw, 'b'], [raw, null], [null, 'a'], ['{', 'a']] as const) expect(readTransfer(r, id)).toBeNull();
});
it('uses the chat section names and labelled links in exports', () => {
  expect(structuredReview(answer)).toBe(true);
  const text = exportText(answer);
  expect(text.match(/^(?:Kısa cevap|Dayanak|Riskler|Sonraki adım)$/gm)).toEqual(['Kısa cevap', 'Dayanak', 'Riskler', 'Sonraki adım']);
  expect(text).not.toMatch(/Hukuki değerlendirme|Önemli tarihler|Eksik bilgiler$/m);
  expect(text).toContain('\nYargıtay: https://karararama.yargitay.gov.tr/');
  expect(text).not.toMatch(/^\s*https?:/m);
  expect(sourceLink('Yargıtay: https://karararama.yargitay.gov.tr/')?.label).toBe('Yargıtay');
  expect(sourceLink('Adres: https://example.com/')).toBeNull();
  // Boş bölümler de başlığını korur.
  expect(exportText('### Hukuki değerlendirme\nYanıt.').match(/^(?:Kısa cevap|Dayanak|Riskler|Sonraki adım)$/gm)).toHaveLength(4);
});
it('lists dates and rulings without repeating sentences', () => {
  expect(detectedDates('On yıllık süre, 15 gündür. 12 Ocak 2026 ve 01.02.2026. Bir ayrım, bir gündem.')).toEqual(['On yıl', '15 gün', '12 Ocak 2026', '01.02.2026']);
  expect(rulings(answer).map((r) => r.label)).toEqual(['Yargıtay 3. Hukuk Dairesi · 2031/123 E.']);
});
it('shows the full unverified label only in the basis list', () => {
  const inline = renderAnswer('Bu hak TBK m. 347 kapsamındadır.');
  expect(inline).not.toContain('>⚠ Doğrulanmadı');
  expect(inline).toContain('>⚠</a>');
  expect(renderAnswer('- TBK m. 347', true)).toContain('>⚠ Doğrulanmadı — resmî kaynaktan teyit edin</a>');
});
