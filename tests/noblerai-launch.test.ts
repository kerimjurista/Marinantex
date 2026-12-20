import {it,expect} from 'vitest';
import {localAnswer,sanitizeCitations} from '../lib/hukuk-ai/guard';
it.each(['2031/123 E.', 'K. 2032/987','Esas No: 2029/13','Karar No: 2030/22','3. Hukuk Dairesi'])('checks %s',v=>{
 expect(sanitizeCitations(v)).toContain('[doğrulanmadı]');
 expect(sanitizeCitations(v,[v])).toBe(v);
});
it('uses the twelve month basis',()=>{
 const a=localAnswer('Kira artış sınırı nedir?');
 expect(a).toContain('oniki aylık');expect(a).not.toContain('on yıllık');
});
it.each(['İki haklı ihtar nedeniyle Yargıtay kararlarından örnek ver','Yargıtay’ın 2031 yılında kira artışı hakkında verdiği karar var mı?'])('redirects %s',q=>expect(localAnswer(q)).toContain('UYAP'));
