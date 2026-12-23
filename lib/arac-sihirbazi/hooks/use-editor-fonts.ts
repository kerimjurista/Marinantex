'use client';

import { useEffect, useMemo, useState } from 'react';
import { FONT_FAMILIES, fontPath, type FontFamily } from '../engine/font-families';
import type { MeasureLine } from '../tools/editor-state';

// Düzenleyicide görünen yazı, PDF'e gömülen yazı tipiyle AYNI dosyadan çizilir. Dosya, o yazı tipi ilk
// kullanıldığında yüklenir.

const nameOf = (family: string) => `LexDuzen-${family}`;
const MEASURE_SIZE = 100;
let registered = false;

function register(): void {
  if (registered) return;
  registered = true;
  for (const family of FONT_FAMILIES) {
    for (const bold of [false, true]) {
      for (const italic of [false, true]) {
        document.fonts.add(new FontFace(nameOf(family), `url(${fontPath({ family, bold, italic })})`, { weight: bold ? '700' : '400', style: italic ? 'italic' : 'normal' }));
      }
    }
  }
  document.fonts.add(new FontFace(nameOf('symbol'), `url(${fontPath({ family: 'symbol', bold: false, italic: false })})`));
}

/** Motorla aynı yedek sırası: önce seçilen aile, sonra Arial benzeri, sonra ₺ için simge. */
export const fontStack = (family: FontFamily | string) => `${nameOf(family)}, ${nameOf('sans')}, ${nameOf('symbol')}`;

export function useEditorFonts(): { measure: MeasureLine; version: number } {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    register();
    const update = () => setVersion((value) => value + 1);
    update();
    document.fonts.addEventListener('loadingdone', update);
    return () => document.fonts.removeEventListener('loadingdone', update);
  }, []);
  return useMemo(() => {
    const context = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
    return {
      version,
      measure: (text, { family, bold, italic }) => {
        if (!context) return 0;
        context.font = `${italic ? 'italic ' : ''}${bold ? 700 : 400} ${MEASURE_SIZE}px ${fontStack(family)}`;
        context.fontKerning = 'none';
        return context.measureText(text).width / MEASURE_SIZE;
      },
    };
  }, [version]);
}
