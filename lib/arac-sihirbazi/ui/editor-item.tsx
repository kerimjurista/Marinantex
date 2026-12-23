import { memo } from 'react';
import { arrowParts, EDITOR_ASCENT, EDITOR_LINE_HEIGHT, ellipsePath, FOSFOR_OPACITY, smoothInk, svgPath, type EditorItem } from '../engine/editor-model';
import type { Size } from '../engine/geometry';
import { fontStack } from '../hooks/use-editor-fonts';

// Eklenen öğenin görünümü. Motorun çizdiğiyle aynı eğri, aynı yazı tipi, aynı konum.

export const textStyle = {
  letterSpacing: 0,
  wordSpacing: 0,
  fontKerning: 'none',
  fontVariantLigatures: 'none',
  textRendering: 'geometricPrecision',
} as const;

function Shape({ item }: { item: EditorItem }) {
  switch (item.kind) {
    case 'kalem':
    case 'fosfor':
      return <path d={svgPath(smoothInk(item.points))} fill="none" stroke={item.color} strokeWidth={item.width} strokeLinecap="round" strokeLinejoin="round" />;
    case 'dikdortgen':
      return <rect x={item.left} y={item.top} width={item.width} height={item.height} fill="none" stroke={item.color} strokeWidth={item.stroke} />;
    case 'elips':
      return <path d={`${svgPath(ellipsePath(item))}Z`} fill="none" stroke={item.color} strokeWidth={item.stroke} />;
    case 'cizgi':
      return <line x1={item.from[0]} y1={item.from[1]} x2={item.to[0]} y2={item.to[1]} stroke={item.color} strokeWidth={item.stroke} strokeLinecap="round" />;
    case 'ok': {
      const { end, head } = arrowParts(item.from, item.to, item.stroke);
      return (
        <>
          <line x1={item.from[0]} y1={item.from[1]} x2={end[0]} y2={end[1]} stroke={item.color} strokeWidth={item.stroke} strokeLinecap="round" />
          <polygon points={head.map((point) => point.join(',')).join(' ')} fill={item.color} />
        </>
      );
    }
    case 'ortu':
    case 'karart':
      return <rect x={item.left} y={item.top} width={item.width} height={item.height} fill={item.color} />;
    case 'yazi':
      return (
        <g style={{ ...textStyle, fontFamily: fontStack(item.family), fontSize: item.fontSize, fontWeight: item.bold ? 700 : 400, fontStyle: item.italic ? 'italic' : 'normal' }}>
          {item.text.split('\n').map((line, index) => (
            <text key={index} x={item.left} y={item.top + (index * EDITOR_LINE_HEIGHT + EDITOR_ASCENT) * item.fontSize} fill={item.color} style={{ whiteSpace: 'pre' }}>
              {line.replace(/\t/g, '    ')}
            </text>
          ))}
        </g>
      );
    default:
      return null;
  }
}

/** Her öğe kendi katmanındadır: fosforlu kalem altındaki sayfayla ancak böyle karışır (Multiply). */
export const ItemView = memo(function ItemView({ item, page, url }: { item: EditorItem; page: Size; url: string | null }) {
  if (item.kind === 'gorsel') {
    const percent = (value: number, total: number) => `${(value / total) * 100}%`;
    return url ? (
      // eslint-disable-next-line @next/next/no-img-element -- kullanıcının seçtiği yerel dosya; next/image kullanılamaz
      <img
        src={url}
        alt=""
        draggable={false}
        className="pointer-events-none absolute max-w-none"
        style={{ left: percent(item.left, page.width), top: percent(item.top, page.height), width: percent(item.width, page.width), height: percent(item.height, page.height) }}
      />
    ) : null;
  }
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${page.width} ${page.height}`}
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 h-full w-full"
      style={item.kind === 'fosfor' ? { mixBlendMode: 'multiply', opacity: FOSFOR_OPACITY } : undefined}
    >
      <Shape item={item} />
    </svg>
  );
});
