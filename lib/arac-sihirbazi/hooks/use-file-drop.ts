import { useEffect, useRef, useState, type DragEvent } from 'react';

const isFileDrag = (event: DragEvent) => event.dataTransfer.types.includes('Files');

/** Dosya bırakma alanı. active: dosya alanın üstünde; handlers alanın kabına verilir. */
export function useFileDrop(onFiles: (files: File[]) => void) {
  const [active, setActive] = useState(false);
  const depth = useRef(0);

  // Alanın dışına bırakılan dosyayı tarayıcı açmasın (sayfadan çıkıp seçimi kaybettirir).
  useEffect(() => {
    const prevent = (event: globalThis.DragEvent) => {
      if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
    };
    window.addEventListener('dragover', prevent);
    window.addEventListener('drop', prevent);
    return () => {
      window.removeEventListener('dragover', prevent);
      window.removeEventListener('drop', prevent);
    };
  }, []);

  return {
    active,
    handlers: {
      onDragEnter: (event: DragEvent) => {
        if (!isFileDrag(event)) return;
        depth.current += 1;
        setActive(true);
      },
      onDragLeave: () => {
        depth.current = Math.max(0, depth.current - 1);
        if (depth.current === 0) setActive(false);
      },
      onDragOver: (event: DragEvent) => {
        if (isFileDrag(event)) event.preventDefault();
      },
      onDrop: (event: DragEvent) => {
        if (!isFileDrag(event)) return;
        event.preventDefault();
        depth.current = 0;
        setActive(false);
        onFiles(Array.from(event.dataTransfer.files));
      },
    },
  };
}
