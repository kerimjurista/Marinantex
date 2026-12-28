'use client';

import { useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

const hasFiles = (types: readonly string[] | undefined) => Boolean(types?.includes('Files'));

/** Dosya bırakılabilen alan. */
export function FileDrop({ onFiles, disabled, className, children }: {
  onFiles: (files: File[]) => void;
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const [active, setActive] = useState(false);
  const depth = useRef(0);
  const settle = () => {
    depth.current = 0;
    setActive(false);
  };
  const ours = (event: DragEvent) => !disabled && hasFiles(event.dataTransfer.types);
  return (
    <div
      data-file-drop
      className={cn(className, active && 'rounded-xl outline-dashed outline-2 outline-offset-4 outline-[var(--primary)]')}
      onDragEnter={(event) => {
        if (!ours(event)) return;
        depth.current += 1;
        setActive(true);
      }}
      onDragLeave={() => {
        depth.current = Math.max(0, depth.current - 1);
        if (!depth.current) setActive(false);
      }}
      onDragOver={(event) => {
        if (ours(event)) event.preventDefault();
      }}
      onDrop={(event) => {
        settle();
        if (!ours(event)) return;
        event.preventDefault();
        event.stopPropagation();
        const files = Array.from(event.dataTransfer.files);
        if (files.length) onFiles(files);
      }}
    >
      {children}
    </div>
  );
}

/** Boş yere bırakılan dosyayı tarayıcı açar ve sayfadan çıkar; yazılanlar kaybolmasın diye engellenir. */
export function StrayDropGuard() {
  useEffect(() => {
    const block = (event: globalThis.DragEvent) => {
      if (event.defaultPrevented || !hasFiles(event.dataTransfer?.types)) return;
      // Dosya kutusunun kendisi bırakılan dosyayı alır.
      if (event.target instanceof Element && event.target.closest('input[type="file"]:not(:disabled)')) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'none';
    };
    window.addEventListener('dragover', block);
    window.addEventListener('drop', block);
    return () => {
      window.removeEventListener('dragover', block);
      window.removeEventListener('drop', block);
    };
  }, []);
  return null;
}
