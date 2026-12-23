'use client';

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Button } from '@/components/ui/button';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';
import { AVATAR_SIZE, MAX_AVATAR_BYTES, cropRect, type Crop } from '@/lib/personalization/avatar-image';

const VIEW = 256;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Fotoğraf cihazda kırpılıp küçültülür; özgün dosya ve konum bilgisi sunucuya gitmez. */
async function toJpeg(image: HTMLImageElement, crop: Crop): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = AVATAR_SIZE;
  const context = canvas.getContext('2d')!;
  // Saydam görsellerin zemini siyah çıkmasın.
  context.fillStyle = '#fff';
  context.fillRect(0, 0, AVATAR_SIZE, AVATAR_SIZE);
  context.imageSmoothingQuality = 'high';
  const { side, left, top } = cropRect(image.naturalWidth, image.naturalHeight, crop);
  context.drawImage(image, left, top, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE);
  for (const quality of [0.88, 0.7, 0.5]) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (blob && blob.size <= MAX_AVATAR_BYTES) return blob;
  }
  throw new Error('Fotoğraf hazırlanamadı. Başka bir fotoğraf seçin.');
}

export function PhotoDialog({ file, close, upload }: {
  file: File;
  close: () => void;
  upload: (blob: Blob) => Promise<void>;
}) {
  const [url, setUrl] = useState('');
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [crop, setCrop] = useState<Crop>({ zoom: 1, x: 0, y: 0 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const drag = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const next = URL.createObjectURL(file);
    const probe = new Image();
    probe.onload = () => setImage(probe);
    probe.onerror = () => setError('Bu dosya açılamadı. JPG, PNG veya WebP bir fotoğraf seçin.');
    probe.src = next;
    setUrl(next);
    return () => {
      probe.onload = probe.onerror = null;
      URL.revokeObjectURL(next);
    };
  }, [file]);

  const rect = image && cropRect(image.naturalWidth, image.naturalHeight, crop);
  const scale = rect ? VIEW / rect.side : 1;

  function move(dx: number, dy: number) {
    if (!image || !rect) return;
    const freeX = (image.naturalWidth - rect.side) * scale;
    const freeY = (image.naturalHeight - rect.side) * scale;
    setCrop((value) => ({
      ...value,
      x: freeX > 0.5 ? clamp(value.x - (2 * dx) / freeX, -1, 1) : 0,
      y: freeY > 0.5 ? clamp(value.y - (2 * dy) / freeY, -1, 1) : 0,
    }));
  }
  function onPointerMove(event: PointerEvent) {
    if (!drag.current) return;
    move(event.clientX - drag.current.x, event.clientY - drag.current.y);
    drag.current = { x: event.clientX, y: event.clientY };
  }
  function onKeyDown(event: KeyboardEvent) {
    const step = { ArrowLeft: [10, 0], ArrowRight: [-10, 0], ArrowUp: [0, 10], ArrowDown: [0, -10] }[event.key];
    if (!step) return;
    event.preventDefault();
    move(step[0], step[1]);
  }
  async function submit() {
    if (!image) return;
    setBusy(true);
    setError('');
    try {
      await upload(await toJpeg(image, crop));
      close();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Fotoğraf kaydedilemedi.');
      setBusy(false);
    }
  }

  return (
    <WorkspaceDialog label="Profil fotoğrafını ayarla" close={close} busy={busy}>
      <div className="w-[min(92vw,24rem)] space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <h2 className="text-lg font-semibold">Fotoğrafı ayarla</h2>
        {image && rect && (
          <>
            <div
              role="group"
              tabIndex={0}
              aria-label="Fotoğrafın konumu. Ok tuşlarıyla kaydırın."
              onKeyDown={onKeyDown}
              onPointerDown={(event) => {
                event.currentTarget.setPointerCapture(event.pointerId);
                drag.current = { x: event.clientX, y: event.clientY };
              }}
              onPointerMove={onPointerMove}
              onPointerUp={() => (drag.current = null)}
              onPointerCancel={() => (drag.current = null)}
              className="relative mx-auto cursor-grab touch-none overflow-hidden rounded-full border border-[var(--border)] bg-white active:cursor-grabbing"
              style={{ width: VIEW, height: VIEW }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={url}
                alt=""
                draggable={false}
                className="pointer-events-none absolute left-0 top-0 max-w-none origin-top-left"
                style={{
                  width: image.naturalWidth * scale,
                  height: image.naturalHeight * scale,
                  transform: `translate(${-rect.left * scale}px, ${-rect.top * scale}px)`,
                }}
              />
            </div>
            <label className="block text-sm">
              Yakınlaştır
              <input
                type="range"
                min={1}
                max={4}
                step={0.05}
                value={crop.zoom}
                onChange={(event) => setCrop((value) => ({ ...value, zoom: Number(event.target.value) }))}
                className="mt-2 block w-full accent-[var(--primary)]"
              />
            </label>
            <p className="text-xs text-[var(--secondary)]">Fotoğrafı sürükleyerek yerleştirin.</p>
          </>
        )}
        {!image && !error && <p role="status">Fotoğraf açılıyor…</p>}
        {error && <p role="alert" className="text-sm text-[var(--error)]">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={close} disabled={busy}>Vazgeç</Button>
          <Button onClick={submit} disabled={!image || busy}>{busy ? 'Kaydediliyor…' : 'Fotoğrafı kaydet'}</Button>
        </div>
      </div>
    </WorkspaceDialog>
  );
}
