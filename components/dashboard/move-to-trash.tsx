'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';

const NETWORK = 'Bağlantı kurulamadı. İnternetinizi kontrol edip yeniden deneyin.';

/** Ekranın çöp kutusuna götüren düğmesi. */
export function TrashLink({ tab, count, className }: { tab: 'belgeler' | 'dosyalar' | 'muvekkiller' | 'gorevler' | 'takvim'; count?: number; className?: string }) {
  return (
    <Link href={`/dashboard/trash?tur=${tab}` as Route} className={cn('inline-flex h-10 items-center justify-center rounded-md border border-input bg-background px-4 text-sm font-medium hover:bg-muted', className)}>
      <Trash2 size={16} aria-hidden className="mr-1.5" />
      Çöp Kutusu{count ? ` (${count})` : ''}
    </Link>
  );
}

type Target = { kind: 'case'; id: string; name: string; updatedAt: string } | { kind: 'client'; id: string; name: string };

/** Dosyayı veya müvekkili onay alıp çöp kutusuna taşır. */
export function MoveToTrash({ target, disabled, onDone }: { target: Target; disabled?: boolean; onDone: (message: string, moved: boolean) => void }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const isCase = target.kind === 'case';

  async function move() {
    setAsking(false);
    setBusy(true);
    try {
      const response = await fetch(isCase ? '/api/dashboard/cases/detail' : '/api/dashboard/trash', {
        method: isCase ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          target.kind === 'case'
            ? { caseId: target.id, updatedAt: target.updatedAt, action: 'trash' }
            : { kind: 'clients', id: target.id, action: 'trash' },
        ),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      onDone(
        response.ok
          ? `“${target.name}” çöp kutusuna taşındı.`
          : response.status === 409
            ? 'Kayıt bu sırada değişti. Yeniden deneyin.'
            : (payload.error ?? 'Çöp kutusuna taşınamadı.'),
        response.ok,
      );
    } catch {
      onDone(NETWORK, false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button type="button" size="sm" variant="outline" disabled={disabled || busy} onClick={() => setAsking(true)}>
        Sil<span className="sr-only">: {target.name}</span>
      </Button>
      {asking && (
        <ConfirmDialog title={isCase ? 'Dosya çöp kutusuna taşınsın mı?' : 'Müvekkil çöp kutusuna taşınsın mı?'} action="Çöp kutusuna taşı" cancel={() => setAsking(false)} confirm={() => void move()}>
          <p className="break-words font-medium">{target.name}</p>
          <p>
            {isCase
              ? 'Belgeleri, görevleri ve notları dosyayla birlikte durur.'
              : 'Dosyaları silinmez. Portal hesabı varsa siz geri alana kadar portala giremez.'}{' '}
            Siz kalıcı silene kadar çöp kutusunda kalır, istediğiniz zaman geri alabilirsiniz.
          </p>
        </ConfirmDialog>
      )}
    </>
  );
}
