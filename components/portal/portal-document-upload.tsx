'use client';

import { usePdfUpload } from '@/components/dashboard/pdf-upload';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { PORTAL_MAX_FILE } from '@/lib/portal/document-visibility';

export function PortalDocumentUpload({ caseId }: { caseId: string }) {
  const pdfUpload = usePdfUpload(PORTAL_MAX_FILE);
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  async function upload(source: File) {
    setBusy(true);
    setNotice('');
    try {
      const file = await pdfUpload.prepare(source);
      if (!file) return;
      if (file.size > PORTAL_MAX_FILE) throw new Error('Belge en fazla 4 MB olabilir.');
      const form = new FormData();
      form.set('caseId', caseId);
      form.set('file', file);
      const response = await fetch('/api/portal/documents', { method: 'POST', body: form });
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error);
      }
      setNotice(`“${file.name}” büronuza gönderildi.`);
      router.refresh();
    } catch (error) {
      setNotice((error instanceof Error && error.message) || 'Belge gönderilemedi. Tekrar deneyin.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      {pdfUpload.dialog}
      <input
        ref={input}
        type="file"
        hidden
        aria-label="Gönderilecek belge"
        accept=".pdf,.docx,.udf,.xlsx,.jpg,.jpeg,.png"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void upload(file);
        }}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="outline" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? 'Gönderiliyor…' : 'Belge gönder'}
        </Button>
        <span className="text-xs text-[var(--secondary)]">PDF seçimi 100 MB · PDF, Word, Excel, UDF ve fotoğraf gönderimi en fazla 4 MB</span>
      </div>
      <p role="status" className="text-sm">
        {notice}
      </p>
    </div>
  );
}
