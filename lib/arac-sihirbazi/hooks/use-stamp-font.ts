'use client';

import { useEffect, useMemo, useState } from 'react';
import { UNICODE_BOLD_FONT_PATH, UNICODE_FONT_PATH } from '../engine/font-paths';
import type { MeasureText } from '../engine/stamp-layout';

// Önizlemedeki metin, PDF'e gömülen yazı tipiyle AYNI dosyadan çizilir ve ölçülür.

export const STAMP_FONT_FAMILY = 'LexSihirbazDamga';
const MEASURE_SIZE = 100;

let loading: Promise<void> | null = null;

function loadStampFonts(): Promise<void> {
  if (!loading) {
    const faces = [
      new FontFace(STAMP_FONT_FAMILY, `url(${UNICODE_FONT_PATH})`, { weight: '400' }),
      new FontFace(STAMP_FONT_FAMILY, `url(${UNICODE_BOLD_FONT_PATH})`, { weight: '700' }),
    ];
    loading = Promise.all(faces.map((face) => face.load())).then((loaded) => {
      for (const face of loaded) document.fonts.add(face);
    });
    loading.catch(() => {
      loading = null;
    });
  }
  return loading;
}

export interface StampFont {
  status: 'loading' | 'ready' | 'failed';
  measure: (bold: boolean) => MeasureText;
}

export function useStampFont(): StampFont {
  const [status, setStatus] = useState<StampFont['status']>('loading');
  useEffect(() => {
    let active = true;
    loadStampFonts().then(
      () => active && setStatus('ready'),
      () => active && setStatus('failed'),
    );
    return () => {
      active = false;
    };
  }, []);

  return useMemo(() => {
    const context = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
    return {
      status,
      measure: (bold) => (line) => {
        if (!context) return 0;
        context.font = `${bold ? 700 : 400} ${MEASURE_SIZE}px ${STAMP_FONT_FAMILY}`;
        // pdf-lib harf aralığı (kerning) uygulamaz; önizleme de uygulamasın.
        context.fontKerning = 'none';
        return context.measureText(line).width / MEASURE_SIZE;
      },
    };
  }, [status]);
}
