'use client';
import Image from 'next/image';
import { useState } from 'react';

export function TourImage({ name, alt }: { name: string; alt: string }) {
  const [local, setLocal] = useState(false);
  const base = local ? '/tour/' : 'https://lexlieu-tour.lexlieu.workers.dev/v1/';
  return (
    <picture key={base}>
      <source
        srcSet={base + name + '.webp 1440w, ' + base + name + (local ? '@' : '%40') + '2x.webp 2880w'}
        sizes="(max-width: 780px) 96vw, (max-width: 1530px) 86vw, 1290px"
      />
      <Image
        src={'/tour/' + name + '.webp'}
        alt={alt}
        width={1440}
        height={900}
        unoptimized
        loading="lazy"
        onError={() => setLocal(true)}
      />
    </picture>
  );
}
