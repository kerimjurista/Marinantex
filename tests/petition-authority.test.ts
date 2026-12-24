import { expect, it } from 'vitest';
import { authorityHeading } from '../lib/petition-wizard/engine';

it.each([
  ['Ankara 3. İş Mahkemesi', 'ANKARA 3. İŞ MAHKEMESİ SAYIN HÂKİMLİĞİNE'],
  ['', 'BELİRTİLMEMİŞ SAYIN HÂKİMLİĞİNE'],
  ['İzmir 2. Sulh Ceza Hâkimliği', 'İZMİR 2. SULH CEZA HÂKİMLİĞİNE'],
  ['Ankara Cumhuriyet Başsavcılığı', 'ANKARA CUMHURİYET BAŞSAVCILIĞINA'],
  ['İstanbul 5. İcra Müdürlüğü', 'İSTANBUL 5. İCRA MÜDÜRLÜĞÜNE'],
  ['Kişisel Verileri Koruma Kurumu', 'KİŞİSEL VERİLERİ KORUMA KURUMUNA'],
  ['Ankara Bölge Adliye Mahkemesi 4. Hukuk Dairesi', 'ANKARA BÖLGE ADLİYE MAHKEMESİ 4. HUKUK DAİRESİNE'],
  ['Bursa Cumhuriyet Başsavcılığına', 'BURSA CUMHURİYET BAŞSAVCILIĞINA'],
])('%s makamına doğru hitap edilir', (name, heading) => expect(authorityHeading(name)).toBe(heading));
