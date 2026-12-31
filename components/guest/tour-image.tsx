import Image from 'next/image';

export function TourImage({ name, alt }: { name: string; alt: string }) {
  const base = '/tour/' + name;
  return (
    <picture>
      <source media="(max-width: 600px)" srcSet={base + '-telefon.webp'} width={390} height={620} />
      <source
        srcSet={base + '.webp 1440w, ' + base + '@2x.webp 2880w'}
        sizes="(max-width: 780px) 86vw, (max-width: 1530px) 60vw, 900px"
      />
      <Image src={base + '.webp'} alt={alt} width={1440} height={900} unoptimized loading="lazy" />
    </picture>
  );
}
