import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { ImageResponse } from 'next/og';
import { barLine, fullName, type SiteContent } from './content';
import { colors, designOf, PALETTES } from './designs';

export const SHARE_SIZE = { width: 1200, height: 630 };
const font = (file: string) => readFile(path.join(process.cwd(), 'public/fonts', file));

/** Bağlantı WhatsApp veya LinkedIn'de paylaşılınca görünen resim: sitenin renginde ad ve baro bilgisi. */
export async function shareImage(content: SiteContent, key: string, palette: number): Promise<ArrayBuffer> {
  const design = designOf(key);
  const tones = colors(PALETTES[design.palettes[palette] ?? design.palettes[0]]);
  const name = fullName(content);
  const longest = Math.max(...name.split(/\s+/).map((word) => word.length));
  const size = Math.round(Math.min(name.length > 60 ? 64 : name.length > 32 ? 82 : 104, 1700 / longest));
  const [serif, sans] = await Promise.all([font('LiberationSerif-Regular.ttf'), font('LiberationSans-Regular.ttf')]);
  const image = new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: '84px 96px', background: tones.bg, color: tones.fg, borderLeft: `28px solid ${tones.ac}` }}>
        <div style={{ display: 'flex', width: 120, height: 6, background: tones.ac }} />
        <div style={{ display: 'flex', fontFamily: 'Serif', fontSize: size, lineHeight: 1.1 }}>{name}</div>
        <div style={{ display: 'flex', flexDirection: 'column', fontFamily: 'Sans', fontSize: 32, lineHeight: 1.4 }}>
          {[barLine(content), content.city].filter(Boolean).map((line) => <div key={line} style={{ display: 'flex' }}>{line.replace(/\u00a0/g, ' ')}</div>)}
        </div>
      </div>
    ),
    { ...SHARE_SIZE, fonts: [{ name: 'Serif', data: serif, weight: 400 }, { name: 'Sans', data: sans, weight: 400 }] },
  );
  return image.arrayBuffer();
}
