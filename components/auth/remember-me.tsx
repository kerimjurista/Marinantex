'use client';

import { useLayoutEffect, useRef } from 'react';

export interface RememberChoice {
  remember: boolean;
  onRemember: (value: boolean) => void;
}

export function RememberMe({ remember, onRemember }: RememberChoice) {
  const box = useRef<HTMLInputElement>(null);
  // Sayfa hazır olmadan yapılan seçim ilk çizimde silinmesin.
  useLayoutEffect(() => {
    if (box.current) onRemember(box.current.checked);
  }, [onRemember]);
  return (
    <label className="flex w-fit cursor-pointer items-center gap-2 py-1 text-sm">
      <input
        ref={box}
        type="checkbox"
        name="remember"
        checked={remember}
        onChange={(event) => onRemember(event.target.checked)}
        className="h-[18px] w-[18px] shrink-0 accent-[var(--primary)]"
      />
      Beni hatırla
    </label>
  );
}
