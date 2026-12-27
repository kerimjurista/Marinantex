'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';

/** Hiçbir yere kaydedilemeyen belgeden çıkmadan önce sorar. */
export function LeaveDialog({ download, stay, leave }: { download: () => boolean; stay: () => void; leave: () => void }) {
  const [state, setState] = useState<'unsaved' | 'downloaded' | 'failed'>('unsaved');
  return (
    <ConfirmDialog
      title="Bu belge kaydedilmedi"
      action="Yine de çık"
      cancelLabel="Belgede kal"
      extra={
        <Button type="button" onClick={() => setState(download() ? 'downloaded' : 'failed')}>
          UDF olarak indir
        </Button>
      }
      cancel={stay}
      confirm={leave}
    >
      <p>Belge bu tarayıcıda saklanamadı. Şimdi çıkarsanız yazdıklarınız ve eklediğiniz görseller kaybolur.</p>
      <p role="status" className="font-medium empty:hidden">
        {state === 'downloaded' ? 'UDF indirildi. Artık çıkabilirsiniz.' : state === 'failed' ? 'UDF oluşturulamadı. Belgede kalıp Word veya PDF olarak indirin.' : ''}
      </p>
    </ConfirmDialog>
  );
}

/** Belge olarak açılmak istenen görselle ne yapılacağını sorar. */
export function ImageChoiceDialog({ name, into, readable, close, onPlace, onRead }: {
  name: string;
  into: 'open' | 'new';
  readable: boolean;
  close: () => void;
  onPlace: () => void;
  onRead: () => void;
}) {
  return (
    <ConfirmDialog
      title="Bu görselle ne yapılsın?"
      action="Görsel olarak ekle"
      destructive={false}
      extra={readable && <Button type="button" variant="outline" onClick={onRead}>Yazısını metne çevir</Button>}
      cancel={close}
      confirm={onPlace}
    >
      <p className="break-words">
        “{name}” {into === 'open' ? 'açık belgeye, imlecin olduğu yere' : 'yeni bir belgeye'} görsel olarak eklenebilir{readable ? ' ya da üstündeki yazı okunup yeni bir belgede metin olarak açılabilir' : ''}.
      </p>
    </ConfirmDialog>
  );
}
