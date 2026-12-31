'use client';

import { useLayoutEffect } from 'react';

/** Sayfa hazır olmadan yazılan veya tarayıcının doldurduğu metin ilk çizimde silinmesin. */
export function useEarlyText(name: string, set: (value: string) => void) {
  useLayoutEffect(() => {
    const typed = document.querySelector<HTMLInputElement>(`.auth-card [name="${name}"]`)?.value;
    if (typed) set(typed);
  }, [name, set]);
}
