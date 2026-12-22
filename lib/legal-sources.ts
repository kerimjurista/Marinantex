// Resmî kurum adları ve adresleri. Kaynak / İçtihat Arama ile Noblerai aynı listeyi kullanır.
export const legalSources = {
  yargitay: { name: 'Yargıtay', url: 'https://karararama.yargitay.gov.tr/' },
  danistay: { name: 'Danıştay', url: 'https://karararama.danistay.gov.tr/' },
  anayasa: { name: 'Anayasa Mahkemesi', url: 'https://kararlarbilgibankasi.anayasa.gov.tr/' },
  emsal: { name: 'UYAP Emsal', url: 'https://emsal.uyap.gov.tr/' },
  mevzuat: { name: 'Mevzuat Bilgi Sistemi', url: 'https://www.mevzuat.gov.tr/' },
  gazete: { name: 'Resmî Gazete', url: 'https://www.resmigazete.gov.tr/' },
  rekabet: { name: 'Rekabet Kurumu', url: 'https://www.rekabet.gov.tr/' },
  kvkk: { name: 'KVKK', url: 'https://www.kvkk.gov.tr/' },
} as const;
export type LegalSource = (typeof legalSources)[keyof typeof legalSources];
// Google'da "site:" ile aranan alan adı; www öneki sonuçları daraltmasın diye çıkarılır.
export const sourceHost = (source: LegalSource) => new URL(source.url).hostname.replace(/^www\./, '');
export const googleSearchUrl = (source: LegalSource, term: string) =>
  'https://www.google.com/search?q=' + encodeURIComponent('site:' + sourceHost(source) + ' ' + term);
