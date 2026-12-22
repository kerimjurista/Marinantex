'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { IMAGE_HEADER_BYTES, sniffImage } from '../engine/image-type';
import { assertInputLimits } from '../engine/limits';
import { messages } from '../messages';
import { getEngineClient } from '../worker/client';
import { describeError, toWizardError } from './errors';

/** Filigran ve imza için seçilmiş, kontrol edilmiş PNG. */
export interface StampImage {
  file: File;
  width: number;
  height: number;
  transparent: boolean;
}

export function useStampImage(onChange: (image: StampImage | null) => void) {
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);
  const notify = useRef(onChange);
  useEffect(() => {
    notify.current = onChange;
  }, [onChange]);
  // Bileşen kapandıysa ya da yeni dosya seçildiyse geç gelen sonuç yok sayılır.
  useEffect(
    () => () => {
      latest.current = -1;
    },
    [],
  );

  const choose = useCallback(async (file: File) => {
    const ticket = ++latest.current;
    setError(null);
    setChecking(true);
    try {
      assertInputLimits([{ byteLength: file.size }]);
      const head = new Uint8Array(await file.slice(0, IMAGE_HEADER_BYTES).arrayBuffer());
      if (sniffImage(head) !== 'png') {
        if (ticket === latest.current) setError(messages.options.stampImage.onlyPng);
        return;
      }
      const info = await getEngineClient().call('inspectImage', new Uint8Array(await file.arrayBuffer()), {});
      if (ticket === latest.current) notify.current({ file, width: info.width, height: info.height, transparent: info.transparent });
    } catch (cause) {
      if (ticket === latest.current) setError(describeError(toWizardError(cause)));
    } finally {
      if (ticket === latest.current) setChecking(false);
    }
  }, []);

  const clear = useCallback(() => {
    latest.current++;
    setChecking(false);
    setError(null);
    notify.current(null);
  }, []);

  return { choose, clear, checking, error };
}

/** Dosyayı <img> için geçici adrese çevirir; dosya değişince ya da bileşen kapanınca bırakır. */
export function useObjectUrl(file: File | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) {
      setUrl(null);
      return;
    }
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return url;
}
