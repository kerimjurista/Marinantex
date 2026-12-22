'use client';

import { useState } from 'react';
import { DialogFrame } from './dialog-frame';
import { FolderWatchDialog } from './folder-watch-dialog';
import { UyapExtensionDialog } from './uyap-extension-dialog';
import { Button } from '@/components/ui/button';

const METHODS = [
  {
    id: 'folder',
    title: 'Ben indireyim, uygulama eklesin',
    recommended: true,
    text: 'Evrakı UYAP’tan siz indirirsiniz, uygulama seçtiğiniz klasöre ineni davaya ekler. UYAP’ta otomatik işlem yapılmaz. Kurulum gerekmez.',
  },
  {
    id: 'extension',
    title: 'Chrome eklentisi çeksin',
    recommended: false,
    text: 'Açtığınız dosyada seçtiğiniz evrak tek düğmeyle gelir. Eklenti kurmanız gerekir. UYAP bunu otomatik işlem sayıp portal erişiminizi kapatabilir.',
  },
] as const;

export function UyapImportDialog(props: { caseId: string; caseTitle: string; close: () => void; onUploaded: () => void }) {
  const [method, setMethod] = useState<(typeof METHODS)[number]['id'] | null>(null);
  if (method === 'folder') return <FolderWatchDialog {...props} />;
  if (method === 'extension') return <UyapExtensionDialog {...props} />;
  return (
    <DialogFrame title="UYAP evrakı nasıl gelsin?" close={props.close} wide>
      <div className="grid gap-3 sm:grid-cols-2">
        {METHODS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setMethod(item.id)}
            className="rounded-xl border border-[var(--border)] p-4 text-left hover:border-blue-600 focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            {item.recommended && <span className="mb-1 inline-block rounded-full bg-blue-100 px-2 py-0.5 text-xs font-medium text-blue-800">Önerilen</span>}
            <span className="block font-semibold">{item.title}</span>
            <span className="mt-1 block text-sm text-[var(--secondary)]">{item.text}</span>
          </button>
        ))}
      </div>
      <div className="flex justify-end">
        <Button variant="outline" onClick={props.close}>
          Vazgeç
        </Button>
      </div>
    </DialogFrame>
  );
}
