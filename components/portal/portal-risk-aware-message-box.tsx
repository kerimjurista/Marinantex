'use client';

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useFieldErrors } from '@/components/ui/field-errors';
import { fetchPortalWithSessionRefresh } from '@/lib/portal/client-fetch';

const MAX_ATTACHMENTS = 3;
const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024;

interface AttachmentDraft {
  id: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  contentBase64: string;
}

function bytesToHumanSize(input: number) {
  if (!Number.isFinite(input) || input <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = input;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value.toFixed(value >= 10 || unitIndex === 0 ? 0 : 1)} ${units[unitIndex]}`;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Dosya okunamadı.'));
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('Dosya okunamadı.'));
        return;
      }
      const commaIndex = reader.result.indexOf(',');
      if (commaIndex <= 0) {
        reject(new Error('Dosya formatı desteklenmiyor.'));
        return;
      }
      resolve(reader.result.slice(commaIndex + 1));
    };
    reader.readAsDataURL(file);
  });
}

export function PortalRiskAwareMessageBox({ caseId }: { caseId: string }) {
  const queryClient = useQueryClient();
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [isReadingFiles, setIsReadingFiles] = useState(false);
  const [attachments, setAttachments] = useState<AttachmentDraft[]>([]);

  const problems = useFieldErrors();

  async function handleAttachmentSelection(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (!files.length) return;

    if (attachments.length >= MAX_ATTACHMENTS) {
      problems.check({ files: `En fazla ${MAX_ATTACHMENTS} ek seçebilirsiniz.` });
      return;
    }

    setStatus(null);
    problems.check();
    setIsReadingFiles(true);

    try {
      const next: AttachmentDraft[] = [];
      for (const file of files) {
        if (attachments.length + next.length >= MAX_ATTACHMENTS) {
          break;
        }

        if (file.size > MAX_ATTACHMENT_BYTES) {
          problems.check({ files: `${file.name} boyutu çok büyük. Maksimum ${bytesToHumanSize(MAX_ATTACHMENT_BYTES)}.` });
          continue;
        }

        const contentBase64 = await readFileAsBase64(file);
        next.push({
          id: crypto.randomUUID(),
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          fileSize: file.size,
          contentBase64,
        });
      }

      if (next.length > 0) {
        setAttachments((prev) => [...prev, ...next].slice(0, MAX_ATTACHMENTS));
      }
    } finally {
      setIsReadingFiles(false);
    }
  }

  function removeAttachment(attachmentId: string) {
    setAttachments((prev) => prev.filter((item) => item.id !== attachmentId));
  }

  async function submitMessage() {
    if (isSending || problems.check({ message: !message.trim() && 'Mesajınızı yazın.' })) return;

    setStatus(null);
    setIsSending(true);

    try {
      const response = await fetchPortalWithSessionRefresh('/api/portal/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message,
          caseId,
          attachments: attachments.map((item) => ({
            fileName: item.fileName,
            mimeType: item.mimeType,
            fileSize: item.fileSize,
            contentBase64: item.contentBase64,
          })),
        }),
      });

      const data = (await response.json().catch(() => ({}))) as { risky?: boolean; error?: string };
      if (!response.ok) {
        problems.check({ message: data.error ?? 'Mesaj gönderilemedi.' });
        return;
      }

      setStatus(data.risky ? 'Mesaj alındı. Ofis ekibine risk alarmı gönderildi.' : 'Mesaj alındı.');
      setMessage('');
      setAttachments([]);
      await queryClient.invalidateQueries({ queryKey: ['portal', 'case', caseId, 'messages'] });
      await queryClient.invalidateQueries({ queryKey: ['portal', 'notifications'] });
    } catch {
      setStatus('Mesaj gönderilemedi.');
    } finally {
      setIsSending(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Mesaj Gönder</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <textarea
          aria-label="Mesajınız"
          {...problems.field('message')}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          rows={4}
          className="w-full rounded-md border border-input bg-white p-3 text-sm"
          placeholder="Dosya ile ilgili mesajınızı yazın"
        />
        {problems.message('message')}

        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <input
              id="portal-message-attachments"
              type="file"
              multiple
              onChange={handleAttachmentSelection}
              className="hidden"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              {...problems.field('files')}
              onClick={() => {
                const input = document.getElementById('portal-message-attachments') as HTMLInputElement | null;
                input?.click();
              }}
              disabled={isSending || isReadingFiles || attachments.length >= MAX_ATTACHMENTS}
            >
              {isReadingFiles ? 'Ekler Hazırlanıyor...' : 'Ek Ekle'}
            </Button>
            <span className="text-xs text-slate-500">
              Maksimum {MAX_ATTACHMENTS} dosya, dosya başına {bytesToHumanSize(MAX_ATTACHMENT_BYTES)}
            </span>
          </div>
          {problems.message('files')}

          {attachments.length > 0 ? (
            <ul className="space-y-1 text-xs text-slate-600">
              {attachments.map((item) => (
                <li key={item.id} className="flex items-center justify-between rounded-md border border-border px-2 py-1">
                  <span>
                    {item.fileName} • {bytesToHumanSize(item.fileSize)}
                  </span>
                  <button
                    type="button"
                    className="text-red-600"
                    onClick={() => removeAttachment(item.id)}
                    disabled={isSending}
                  >
                    Kaldır
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <Button type="button" onClick={submitMessage} disabled={isSending || isReadingFiles}>
          {isSending ? 'Gönderiliyor...' : 'Gönder'}
        </Button>

        {status ? <p role="status" className="text-sm text-slate-600">{status}</p> : null}
      </CardContent>
    </Card>
  );
}
