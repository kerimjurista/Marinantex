import { expect, test } from 'vitest';
import { petitionWorkspaceSchema, petitionGenerateInputSchema } from '../lib/petition-wizard/types';

const partial = {
  petition_type: '', court_name: 'İzmir Test Mahkemesi', event_summary: '', date: '',
  parties: [{ role: 'davaci', name: '' }],
};

test('Yarım kayıt geri yüklenebilir ama üretim için yeterli değildir', () => {
  const draft = petitionWorkspaceSchema.parse(partial);
  expect(draft.court_name).toBe(partial.court_name);
  expect(petitionGenerateInputSchema.safeParse(draft).success).toBe(false);
});

test('Tam formda yapay zekâ ve kalıcı kayıt açıkça seçilmelidir', () => {
  const input = petitionGenerateInputSchema.parse({
    ...partial, petition_type: 'Başvuru', date: '2026-12-16', event_summary: 'Örnek olay',
    parties: [{ role: 'davaci', name: 'Kurgusal Kişi' }],
  });
  expect(input.use_ai_refinement).toBe(false);
  expect(input.mask_sensitive_data).toBe(true);
  expect(input.storage_preference).toBe('no_store');
});

import { buildDeterministicPetitionDraft } from '../lib/petition-wizard/engine';
test('Konu, özet ve tarihsiz olay korunur', () => {
  const input = petitionWorkspaceSchema.parse({...partial, subject:'Alacak davası', event_summary:'Örnek özettir.', chronology:[{date:'',event:'Ödeme yapıldı'}]});
  const result = buildDeterministicPetitionDraft(input);
  expect(result.draft_text).toContain('KONU: Alacak davası');
  expect(result.draft_text).toContain(input.event_summary);
  expect(result.draft_text).toContain('Ödeme yapıldı.');
  expect(result.draft_text).not.toContain('tarih belirtilmemiş -');
  expect(buildDeterministicPetitionDraft({...input,event_summary:''}).missing_fields).toContain('event_summary');
});
