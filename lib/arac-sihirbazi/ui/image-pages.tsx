'use client';

import { layoutImagePage, type ImagePageOptions } from '../engine/image-layout';
import { useObjectUrl } from '../hooks/use-stamp-image';
import { messages } from '../messages';
import type { ReadyFile } from '../tools/types';
import { mutedText } from './styles';

const t = messages.options.imageToPdf;
const BOX = 132;

function ImagePage({ file, index, options }: { file: ReadyFile; index: number; options: ImagePageOptions }) {
  const url = useObjectUrl(file.file);
  if (!file.info.image) return null;
  const { page, area, image } = layoutImagePage(file.info.image, options);
  const scale = BOX / Math.max(page.width, page.height);
  return (
    <li className="w-[132px] space-y-1 text-center">
      <div className="flex h-[132px] items-center justify-center">
        <div className="relative bg-white shadow-[0_0_0_1px_var(--main-border,var(--border))]" style={{ width: page.width * scale, height: page.height * scale }}>
          <div
            className="absolute overflow-hidden"
            style={{ left: area.x * scale, bottom: area.y * scale, width: area.width * scale, height: area.height * scale }}
          >
            {url ? (
              // eslint-disable-next-line @next/next/no-img-element -- tarayıcıdaki yerel dosya; sunucuya gitmez
              <img
                src={url}
                alt={t.page(index + 1, file.name)}
                decoding="async"
                className="absolute max-w-none"
                style={{ left: (image.x - area.x) * scale, bottom: (image.y - area.y) * scale, width: image.width * scale, height: image.height * scale }}
              />
            ) : null}
          </div>
        </div>
      </div>
      <span className={`block truncate text-xs ${mutedText}`} aria-hidden>
        {index + 1}. {file.name}
      </span>
    </li>
  );
}

/** Oluşacak PDF sayfalarının küçük görünümü; yerleşim motorla aynı hesaptan gelir. */
export function ImagePages({ files, options }: { files: readonly ReadyFile[]; options: ImagePageOptions }) {
  return (
    <section aria-label={t.preview} className="space-y-2">
      <h3 className="text-sm font-semibold">{t.preview}</h3>
      <ul className="flex flex-wrap gap-4">
        {files.map((file, index) => (
          <ImagePage key={file.id} file={file} index={index} options={options} />
        ))}
      </ul>
    </section>
  );
}
