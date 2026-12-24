'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Contact, Download, Mail, RotateCw, Share2 } from 'lucide-react';
import qrcode from 'qrcode-generator';
import { Button } from '@/components/ui/button';
import { barLine, cardData, signatureHtml, signatureText, vcard, type CardData } from '@/lib/personalization/business-card';
import { CARD_STYLES, type BusinessCard as Card, type CardStyle } from '@/lib/personalization/settings';
import { cn } from '@/lib/utils';
import { TextField } from './profile-card';
import { usePersonalization } from './provider';

// 85 × 55 mm, baskıya uygun yaklaşık 300 dpi.
const WIDTH = 1020;
const HEIGHT = 660;
const EDGE = 84;
const FONT = 'Lexlieu Kart';
type Palette = (typeof CARD_STYLES)[CardStyle];

let fontReady: Promise<unknown> | undefined;
/** Yazı tipi yüklenemezse kart cihazın tırnaklı yazı tipiyle çizilir. */
function loadFont() {
  fontReady ??= new FontFace(FONT, 'url(/fonts/EBGaramond-Regular.ttf)').load().then((face) => document.fonts.add(face)).catch(() => {});
  return fontReady;
}

/** Yazıyı genişliğe sığana kadar küçültür. */
function fit(context: CanvasRenderingContext2D, text: string, size: number, width: number) {
  let next = size;
  do context.font = `${next}px "${FONT}", Georgia, serif`;
  while (context.measureText(text).width > width && (next -= 2) > 16);
  return next;
}

function wrap(context: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && context.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  return line ? [...lines, line] : lines;
}

function paper(canvas: HTMLCanvasElement, { paper: background, line }: Palette) {
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const context = canvas.getContext('2d')!;
  context.fillStyle = background;
  context.fillRect(0, 0, WIDTH, HEIGHT);
  context.strokeStyle = line;
  context.globalAlpha = 0.55;
  context.lineWidth = 2;
  context.strokeRect(36, 36, WIDTH - 72, HEIGHT - 72);
  context.globalAlpha = 1;
  context.textBaseline = 'alphabetic';
  return context;
}

function drawFront(canvas: HTMLCanvasElement, data: CardData, palette: Palette) {
  const context = paper(canvas, palette);
  const width = WIDTH - EDGE * 2;
  context.fillStyle = palette.ink;
  fit(context, data.name, 72, width);
  context.fillText(data.name, EDGE, 166);
  context.fillStyle = palette.line;
  context.fillRect(EDGE, 200, 96, 3);
  const bar = barLine(data);
  if (bar) {
    fit(context, bar, 32, width);
    context.fillText(bar, EDGE, 256);
  }
  context.fillStyle = palette.ink;
  const size = 29;
  const rows = [data.phone, data.email, data.kep && `KEP: ${data.kep}`, data.web].filter(Boolean) as string[];
  context.font = `${size}px "${FONT}", Georgia, serif`;
  if (data.address) rows.push(...wrap(context, data.address, width).slice(0, 3));
  const gap = 41;
  rows.forEach((row, index) => {
    fit(context, row, size, width);
    context.fillText(row, EDGE, HEIGHT - EDGE - 4 - (rows.length - 1 - index) * gap);
  });
}

function drawBack(canvas: HTMLCanvasElement, data: CardData, plainName: string, palette: Palette) {
  const context = paper(canvas, palette);
  qrcode.stringToBytes = (text) => [...new TextEncoder().encode(text)];
  const code = qrcode(0, 'M');
  code.addData(vcard(data, plainName, true));
  code.make();
  const count = code.getModuleCount();
  // Okunabilirlik için kare her temada beyaz zeminde siyahtır ve dört birim boşluğu vardır.
  const cell = Math.floor(424 / (count + 8));
  const side = cell * (count + 8);
  const left = (WIDTH - side) / 2;
  const top = 72;
  context.fillStyle = '#fff';
  context.fillRect(left, top, side, side);
  context.fillStyle = '#000';
  for (let row = 0; row < count; row += 1)
    for (let column = 0; column < count; column += 1)
      if (code.isDark(row, column)) context.fillRect(left + (column + 4) * cell, top + (row + 4) * cell, cell, cell);
  context.textAlign = 'center';
  context.fillStyle = palette.ink;
  fit(context, data.name, 38, WIDTH - EDGE * 2);
  context.fillText(data.name, WIDTH / 2, 548);
  context.fillStyle = palette.line;
  context.font = `26px "${FONT}", Georgia, serif`;
  context.fillText('Rehbere eklemek için okutun', WIDTH / 2, 590);
}

function save(blob: Blob, name: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}
const png = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('png'))), 'image/png'));

export function BusinessCard() {
  const { status, account, settings, save: store } = usePersonalization();
  const front = useRef<HTMLCanvasElement>(null);
  const back = useRef<HTMLCanvasElement>(null);
  const [turned, setTurned] = useState(false);
  const [message, setMessage] = useState('');
  const [canShare, setCanShare] = useState(false);
  const show = status === 'ready' && account !== null && account.role !== 'client';
  const name = account?.name || '';
  const palette = CARD_STYLES[settings.card.style];
  const data = useMemo(
    () => cardData(settings.title, name || 'Ad Soyad', account?.email ?? null, settings.card),
    [settings.title, settings.card, name, account?.email],
  );

  useEffect(() => setCanShare(Boolean(navigator.canShare?.({ files: [new File(['x'], 'x.png', { type: 'image/png' })] }))), []);
  useEffect(() => {
    if (!show) return;
    let stale = false;
    void loadFont().then(() => {
      if (stale || !front.current || !back.current) return;
      drawFront(front.current, data, palette);
      drawBack(back.current, data, name || 'Ad Soyad', palette);
    });
    return () => {
      stale = true;
    };
  }, [show, data, name, palette]);

  if (!show) return null;
  const change = (patch: Partial<Card>) => store({ card: { ...settings.card, ...patch } });
  // Bazı tarayıcılar Türkçe harfli dosya adını atıyor.
  const file = name.toLocaleLowerCase('tr-TR').replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[a-z0-9]+/g)?.join('-') ?? 'kartvizit';

  async function run(action: () => Promise<string>) {
    setMessage('');
    try {
      setMessage(await action());
    } catch (error) {
      if ((error as Error).name !== 'AbortError') setMessage('İşlem tamamlanamadı. Tekrar deneyin.');
    }
  }
  const copySignature = async () => {
    const text = signatureText(data);
    if (typeof ClipboardItem === 'undefined') {
      await navigator.clipboard.writeText(text);
      return 'İmza düz metin olarak kopyalandı.';
    }
    await navigator.clipboard.write([
      new ClipboardItem({
        'text/html': new Blob([signatureHtml(data, settings.card.style === 'komur' ? '#475569' : palette.line)], { type: 'text/html' }),
        'text/plain': new Blob([text], { type: 'text/plain' }),
      }),
    ]);
    return 'İmza kopyalandı. E-posta programınızın imza ayarına yapıştırın.';
  };

  return (
    <section
      id="kartvizit"
      aria-label="Kartvizitim"
      className="scroll-mt-24 space-y-5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm sm:p-6"
    >
      <header>
        <h2 className="text-lg font-semibold">Kartvizitim</h2>
        <p className="text-sm text-[var(--secondary)]">Karşınızdaki kişi arka yüzdeki karekodu okutup sizi rehberine ekler.</p>
      </header>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,30rem)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-4">
          <div className="mx-auto w-full max-w-[30rem] [perspective:1400px]">
            <div
              className="relative transition-transform duration-700 motion-reduce:transition-none [transform-style:preserve-3d]"
              style={{ aspectRatio: `${WIDTH} / ${HEIGHT}`, transform: turned ? 'rotateY(180deg)' : 'none' }}
            >
              <canvas ref={front} role="img" aria-hidden={turned} aria-label={`Kartvizitin ön yüzü: ${signatureText(data).replace(/\n/g, ', ')}`}
                className="absolute inset-0 h-full w-full rounded-xl border border-[var(--border)] shadow-xl [backface-visibility:hidden]" />
              <canvas ref={back} role="img" aria-hidden={!turned} aria-label="Kartvizitin arka yüzü: rehbere ekleme karekodu"
                className="absolute inset-0 h-full w-full rounded-xl border border-[var(--border)] shadow-xl [backface-visibility:hidden] [transform:rotateY(180deg)]" />
            </div>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <Button size="sm" onClick={() => setTurned((value) => !value)}>
              <RotateCw size={16} aria-hidden />
              {turned ? 'Ön yüzü göster' : 'Karekodu göster'}
            </Button>
            {canShare && (
              <Button variant="outline" size="sm" onClick={() => run(async () => {
                await navigator.share({ files: [new File([await png(front.current!)], file + '.png', { type: 'image/png' })], text: signatureText(data) });
                return '';
              })}>
                <Share2 size={16} aria-hidden />
                Paylaş
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={() => run(async () => {
              save(await png((turned ? back : front).current!), `${file}-${turned ? 'arka' : 'on'}.png`);
              return 'Görsel indirildi.';
            })}>
              <Download size={16} aria-hidden />
              Bu yüzü indir
            </Button>
            <Button variant="outline" size="sm" onClick={() => run(async () => {
              save(new Blob([vcard(data, name || 'Ad Soyad')], { type: 'text/vcard;charset=utf-8' }), file + '.vcf');
              return 'Rehber dosyası indirildi.';
            })}>
              <Contact size={16} aria-hidden />
              Rehber dosyası
            </Button>
            <Button variant="outline" size="sm" onClick={() => run(copySignature)}>
              <Mail size={16} aria-hidden />
              E-posta imzasını kopyala
            </Button>
          </div>
          <p role="status" className="min-h-5 text-center text-sm">{message}</p>
        </div>
        <div className="min-w-0 space-y-5">
          <fieldset className="min-w-0">
            <legend className="mb-2 text-xs font-medium uppercase tracking-wide text-[var(--secondary)]">Kart görünümü</legend>
            <div className="flex flex-wrap gap-4">
              {(Object.keys(CARD_STYLES) as CardStyle[]).map((style) => (
                <label key={style} className="relative flex cursor-pointer flex-col items-center gap-1.5 text-xs">
                  <input type="radio" name="kart-gorunumu" checked={settings.card.style === style} onChange={() => change({ style })}
                    className="peer absolute h-px w-px opacity-0" />
                  <span
                    className={cn(
                      'grid h-10 w-16 place-items-center rounded-md border border-[var(--border)] ring-offset-2 ring-offset-[var(--surface)]',
                      'peer-checked:ring-2 peer-checked:ring-[var(--text)] peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4',
                    )}
                    style={{ background: CARD_STYLES[style].paper }}
                  >
                    <span className="h-0.5 w-8" style={{ background: CARD_STYLES[style].line }} />
                  </span>
                  {CARD_STYLES[style].label}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField id="kart-telefon" text="Telefon" max={30} value={settings.card.phone} placeholder="0212 000 00 00"
              clean={(value) => value.replace(/[^\d+()\s-]/g, '')} commit={(phone) => change({ phone })} />
            <TextField id="kart-eposta" text="E-posta" max={120} value={settings.card.email} placeholder={account.email ?? 'ad@ornek.com'}
              commit={(email) => change({ email })} />
            <TextField id="kart-baro" text="Baro" max={60} value={settings.card.bar} placeholder="Örn. İstanbul Barosu" commit={(bar) => change({ bar })} />
            <TextField id="kart-sicil" text="Baro sicil no" max={12} value={settings.card.registry} placeholder="Örn. 12345"
              clean={(value) => value.replace(/\D/g, '')} commit={(registry) => change({ registry })} />
            <TextField id="kart-web" text="Web adresi" max={120} value={settings.card.web} placeholder="ornek.av.tr" commit={(web) => change({ web })} />
            <TextField id="kart-kep" text="KEP adresi" max={120} value={settings.card.kep} placeholder="ad@hs01.kep.tr" commit={(kep) => change({ kep })} />
            <div className="sm:col-span-2">
              <TextField id="kart-adres" text="Adres" max={160} value={settings.card.address} placeholder="Mahalle, cadde, no, ilçe, il"
                commit={(address) => change({ address })} />
            </div>
          </div>
          {account.role !== 'assistant' && (
            <p className="text-xs text-[var(--secondary)]">
              Alanlar, TBB Reklam Yasağı Yönetmeliği’nin 6. maddesinde kartvizit için sayılan bilgilerden seçildi. Yönetmelik karekoddan söz
              etmez; basılı kartta kullanmadan önce baronuza danışın. Arabuluculuk unvanı karta yazılmaz.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
