import {caution, sanitizeCitations} from '@/lib/hukuk-ai/guard';
import { renderAnswer } from '@/lib/hukuk-ai/markdown';
import { memo, useMemo } from 'react';
import type { Source } from '@/lib/hukuk-ai/context';
export const Answer = memo(function Answer({ text }: { text: string }) {
  const html = useMemo(() => renderAnswer(sanitizeCitations(text)), [text]);
  return <>{/doğrulanmadı|doğrulanmış bilgim yok|\bm\.\s*\d|madde|[0-9]{4}\//i.test(text) && <p role="note" className="mb-3 rounded-lg border border-amber-400 bg-amber-50 p-3 text-sm text-amber-950">{caution}</p>}<div className="hai-markdown" dangerouslySetInnerHTML={{ __html: html }} /></>;
});
export function Sources({ items }: { items: Source[] }) {
  return (
    <>
      {items.length ? (
        items.map((s) => (
          <div key={s.url}>
            {s.url.startsWith('https://jurisupra.vercel.app/laws/') && (
              <a rel="noreferrer" target="_blank" href={s.url}>
                {s.title} ↗
              </a>
            )}
            <p>{s.snippet}</p>
          </div>
        ))
      ) : (
        <p>Bu yanıt için doğrulanmış kaynak yok. Güncel metni kontrol edin.</p>
      )}
      <h4>Bağımsız doğrulama</h4>
      {Object.entries({
        'Mevzuat Bilgi Sistemi': 'https://www.mevzuat.gov.tr/',
        'Resmî Gazete': 'https://www.resmigazete.gov.tr/',
        Yargıtay: 'https://karararama.yargitay.gov.tr/',
        Danıştay: 'https://karararama.danistay.gov.tr/',
        'Anayasa Mahkemesi': 'https://kararlarbilgibankasi.anayasa.gov.tr/',
        'UYAP Emsal': 'https://emsal.uyap.gov.tr/',
        'Rekabet Kurumu': 'https://www.rekabet.gov.tr/',
        KVKK: 'https://www.kvkk.gov.tr/',
        JuriSupra: 'https://jurisupra.vercel.app/',
      }).map(([label, url]) => (
        <a key={url} href={url} target="_blank" rel="noreferrer">
          {label} ↗
        </a>
      ))}
    </>
  );
}
