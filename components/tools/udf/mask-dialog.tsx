'use client';

import { useMemo, useState } from 'react';
import type { JSONContent } from '@tiptap/react';
import { MASK_KINDS, maskPersonalData, maskText, type MaskKind } from '@/apps/web/lib/editor/review/maskPersonalData';
import { exportUdfFromEditorJson, sanitizeBaseName, triggerDownload } from '@/apps/web/lib/editor/udf';
import { Button } from '@/components/ui/button';
import { DialogError, DialogFrame } from './dialog-frame';
import { createPdf } from './files';

const KINDS = Object.keys(MASK_KINDS) as MaskKind[];

export function MaskDialog({ name, content, close, onDone }: {
  name: string;
  content: JSONContent;
  close: () => void;
  onDone: (status: string) => void;
}) {
  const [kinds, setKinds] = useState<MaskKind[]>(KINDS);
  const [words, setWords] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const options = useMemo(() => ({ kinds, words: words.split('\n') }), [kinds, words]);
  const result = useMemo(() => maskPersonalData(content, options), [content, options]);
  const available = useMemo(() => maskPersonalData(content, { kinds: KINDS, words: [] }).counts, [content]);
  const total = Object.values(result.counts).reduce((sum, count) => sum + count, 0);

  async function download(format: 'pdf' | 'udf') {
    setBusy(true);
    setError('');
    const title = `${maskText(name, options).replaceAll('*****', 'gizli')} gizlenmiş`;
    try {
      if (format === 'pdf') triggerDownload(`${sanitizeBaseName(title)}.pdf`, (await createPdf(result.content, title)).blob);
      else {
        const { archive, validation } = exportUdfFromEditorJson(result.content);
        if (!validation.ok) throw new Error('udf');
        triggerDownload(`${sanitizeBaseName(title)}.udf`, archive);
      }
      onDone(`${total} bilgi gizlenerek indirildi`);
    } catch {
      setError('Gizlenmiş kopya oluşturulamadı. Lütfen tekrar deneyin.');
      setBusy(false);
    }
  }

  return (
    <DialogFrame title="Kişisel bilgileri gizle" close={close} busy={busy}>
      <p className="text-sm text-[var(--secondary)]">
        Seçtiğiniz bilgilerin yerine ***** yazılmış ayrı bir kopya indirilir. Açık belge değişmez.
      </p>
      <fieldset className="grid gap-2 text-sm sm:grid-cols-2">
        <legend className="mb-2 font-medium">Bulunan bilgiler</legend>
        {KINDS.map((kind) => (
          <label key={kind} className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={kinds.includes(kind)}
              onChange={(event) => setKinds((previous) => (event.target.checked ? [...previous, kind] : previous.filter((item) => item !== kind)))}
            />
            {MASK_KINDS[kind]} ({available[kind]})
          </label>
        ))}
      </fieldset>
      <label className="block space-y-1 text-sm">
        <span>Gizlenecek adlar ve diğer ifadeler (her satıra bir tane)</span>
        <textarea
          value={words}
          rows={3}
          maxLength={2000}
          className="w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
          onChange={(event) => setWords(event.target.value)}
        />
      </label>
      <p className="text-sm" role="status">
        {total} yer gizlenecek{result.counts.word ? `, bunların ${result.counts.word} tanesi yazdığınız ifadeler` : ''}.
      </p>
      <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
        Adlar kendiliğinden bulunmaz, yukarıya yazın. {result.hasImages ? 'Bu belgede görsel var, görsellerin içindeki bilgiler gizlenmez. ' : ''}
        Paylaşmadan önce indirilen kopyayı baştan sona okuyun.
      </p>
      <DialogError>{error}</DialogError>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" disabled={busy} onClick={close}>
          Vazgeç
        </Button>
        <Button variant="outline" disabled={busy || !total} onClick={() => void download('udf')}>
          Gizlenmiş UDF indir
        </Button>
        <Button disabled={busy || !total} onClick={() => void download('pdf')}>
          Gizlenmiş PDF indir
        </Button>
      </div>
    </DialogFrame>
  );
}
