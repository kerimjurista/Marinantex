'use client';

import { useState } from 'react';
import type { CaseStore } from './bulk-upload-dialog';
import { DialogFrame } from './dialog-frame';
import { FolderWatchDialog } from './folder-watch-dialog';
import { UyapExtensionDialog } from './uyap-extension-dialog';
import { Button } from '@/components/ui/button';

const METHODS = [
  {
    id: 'folder',
    title: 'Ben indireyim, uygulama eklesin',
    recommended: true,
    text: 'Evrakı UYAP’tan siz indirirsiniz, uygulama seçtiğiniz klasöre ineni davaya ekler. Tarihi evrakın e-imzasından veya metninden okur. UYAP’ta otomatik işlem yapılmaz. Kurulum gerekmez.',
  },
  {
    id: 'extension',
    title: 'Chrome eklentisi çeksin',
    recommended: false,
    text: 'Açtığınız dosyada seçtiğiniz evrak UYAP listesindeki tarihi ve türüyle gelir. Eklenti kurmanız gerekir. UYAP bunu otomatik işlem sayıp portal erişiminizi kapatabilir.',
  },
] as const;

export function UyapImportDialog(props: { caseId: string; caseTitle: string; close: () => void; onUploaded: () => void; store?: CaseStore }) {
  const [method, setMethod] = useState<(typeof METHODS)[number]['id'] | null>(null);
  if (method === 'folder') return <FolderWatchDialog {...props} />;
  if (method === 'extension') return <UyapExtensionDialog {...props} />;
  return (
    <DialogFrame title="UYAP evrakı nasıl gelsin?" close={props.close} wide>
      {!('showDirectoryPicker' in window) && (
        <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
          Bu iki yol için bilgisayarda Chrome veya Edge gerekir. Bu tarayıcıda evrakı UYAP’tan indirip “Belge ekle” menüsündeki “{props.store ? 'Bilgisayardan seç' : 'Birden çok belge ekle'}” ile ekleyebilirsiniz.
        </p>
      )}
      {props.store && <p className="text-sm text-[var(--secondary)]">Bu hesapta evrakın yalnız metni alınır ve bu sekmede saklanır.</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        {METHODS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setMethod(item.id)}
            className="flex flex-col rounded-xl border border-[var(--border)] p-4 text-left hover:border-blue-600 focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            <span className="flex flex-wrap items-center gap-2 font-semibold">
              {item.title}
              {item.recommended && <span className="rounded-full border border-current px-2 py-0.5 text-xs font-medium">Önerilen</span>}
            </span>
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
