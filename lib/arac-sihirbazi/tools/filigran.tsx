'use client';

import { useId, useState } from 'react';
import { cleanStampText, GRID_POSITIONS, placeWatermark, textBoxSize, type WatermarkPosition } from '../engine/stamp-layout';
import type { WatermarkOptions } from '../engine/stamp';
import { PdfEngineError } from '../engine/types';
import { useStampFont, type StampFont } from '../hooks/use-stamp-font';
import { useObjectUrl, type StampImage } from '../hooks/use-stamp-image';
import { messages } from '../messages';
import type { ToolDefinition } from '../registry';
import { CheckboxField } from '../ui/checkbox-field';
import { ColorField } from '../ui/color-field';
import { RadioGroup, toOptions } from '../ui/radio-group';
import { RangeField } from '../ui/range-field';
import { StampImageField } from '../ui/stamp-image-field';
import { StampStage, StampText, type StageView } from '../ui/stamp-stage';
import { errorBox, mutedText, warningBox } from '../ui/styles';
import { TextField } from '../ui/text-field';
import { WizardShell } from '../ui/wizard-shell';
import { PageScopeField, scopePages, StampLayout, textIssue, type PageScope } from './stamp-shared';
import type { ToolModule, ToolOptionsProps } from './types';

const t = messages.options.watermark;
const s = messages.options.stamp;
const POSITIONS = [...GRID_POSITIONS, 'capraz'] as const;

export interface WatermarkToolOptions extends PageScope {
  kind: 'metin' | 'gorsel';
  text: string;
  fontSize: number;
  bold: boolean;
  color: string;
  image: StampImage | null;
  widthPercent: number;
  /** Yüzde: 5 – 100. */
  opacity: number;
  angle: number;
  position: WatermarkPosition;
  layer: WatermarkOptions['layer'];
}

function WatermarkOverlay({ options, view, font, url }: { options: WatermarkToolOptions; view: StageView; font: StampFont; url: string | null }) {
  let content: { width: number; height: number };
  let lines: string[] = [];
  if (options.kind === 'metin') {
    if (font.status !== 'ready' || textIssue(options.text)) return null;
    const text = textBoxSize(cleanStampText(options.text), options.fontSize, font.measure(options.bold));
    content = text;
    lines = text.lines;
  } else {
    if (!options.image || !url) return null;
    const width = (view.width * options.widthPercent) / 100;
    content = { width, height: (width * options.image.height) / options.image.width };
  }
  const place = placeWatermark(view, content, options);
  return (
    <>
      <div
        data-watermark
        className="pointer-events-none absolute"
        style={{
          left: (place.centerX - place.width / 2) * view.scale,
          top: (view.height - place.centerY - place.height / 2) * view.scale,
          width: place.width * view.scale,
          height: place.height * view.scale,
          // CSS'te artı açı saat yönündedir, PDF'te tersi.
          transform: `rotate(${-place.angle}deg)`,
          opacity: options.opacity / 100,
          // Alttaki katman: yazılar filigranın üstünde kalır.
          mixBlendMode: options.layer === 'alt' ? 'multiply' : 'normal',
        }}
      >
        {options.kind === 'metin' ? (
          <StampText lines={lines} size={place} fontSize={options.fontSize * place.scale} scale={view.scale} bold={options.bold} color={options.color} />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- tarayıcıdaki yerel dosya; sunucuya gitmez
          <img src={url ?? ''} alt="" className="h-full w-full max-w-none" />
        )}
      </div>
      {place.scale < 0.999 ? <p className="absolute bottom-1 left-1 rounded bg-white/90 px-2 py-0.5 text-xs text-slate-700">{t.shrunk}</p> : null}
    </>
  );
}

function WatermarkForm({ options, onChange, files, issue, issueId }: ToolOptionsProps<WatermarkToolOptions>) {
  const id = useId();
  const file = files[0];
  const [page, setPage] = useState(1);
  const font = useStampFont();
  const url = useObjectUrl(options.image?.file);
  const { pages } = scopePages(options, files);
  const included = options.scope === 'tum' || (pages?.includes(page) ?? false);
  const update = (patch: Partial<WatermarkToolOptions>) => onChange({ ...options, ...patch });
  return (
    <StampLayout
      controls={
        <>
          <RadioGroup legend={t.kind} value={options.kind} options={toOptions(['metin', 'gorsel'] as const, t.kinds)} onChange={(kind) => update({ kind })} />
          {options.kind === 'metin' ? (
            <>
              <div className="space-y-1">
                <TextField
                  id={id}
                  label={t.text}
                  hint={t.textHint}
                  value={options.text}
                  invalid={issue !== null && textIssue(options.text) !== null}
                  describedBy={issueId}
                  onChange={(text) => update({ text })}
                />
              </div>
              <RangeField label={t.size} value={options.fontSize} min={8} max={200} format={s.points} onChange={(fontSize) => update({ fontSize })} />
              <CheckboxField label={t.bold} checked={options.bold} onChange={(bold) => update({ bold })} />
              <ColorField label={t.color} value={options.color} onChange={(color) => update({ color })} />
            </>
          ) : (
            <>
              <StampImageField label={t.kinds.gorsel} image={options.image} onChange={(image) => update({ image })} />
              <RangeField label={t.imageSize} value={options.widthPercent} min={5} max={100} format={s.percent} onChange={(widthPercent) => update({ widthPercent })} />
            </>
          )}
          <RangeField label={t.opacity} value={options.opacity} min={5} max={100} format={s.percent} onChange={(opacity) => update({ opacity })} />
          <RadioGroup legend={t.position} columns={3} value={options.position} options={toOptions(POSITIONS, s.positions)} onChange={(position) => update({ position })} />
          <RangeField
            label={t.angle}
            hint={options.position === 'capraz' ? t.angleDiagonal : undefined}
            value={options.angle}
            min={-90}
            max={90}
            format={s.degrees}
            disabled={options.position === 'capraz'}
            onChange={(angle) => update({ angle })}
          />
          <RadioGroup legend={t.layer} value={options.layer} options={toOptions(['ust', 'alt'] as const, t.layers)} onChange={(layer) => update({ layer })} />
          {options.layer === 'alt' ? (
            file && !file.info.hasTextLayer ? (
              <p role="alert" className={warningBox}>
                {t.layerScanned}
              </p>
            ) : (
              <p className={`text-xs ${mutedText}`}>{t.layerHint}</p>
            )
          ) : null}
          <PageScopeField value={options} onChange={(scope) => update({ scope: scope.scope, pages: scope.pages })} files={files} issueId={issueId} />
        </>
      }
      preview={
        <>
          {font.status === 'failed' && options.kind === 'metin' ? (
            <p role="alert" className={errorBox}>
              {s.fontFailed}
            </p>
          ) : null}
          <StampStage file={file?.file} pageCount={file?.info.pageCount ?? 0} page={page} onPageChange={setPage}>
            {(view) => (included ? <WatermarkOverlay options={options} view={view} font={font} url={url} /> : null)}
          </StampStage>
          <p role="status" className={`min-h-5 text-sm ${mutedText}`}>
            {included ? '' : s.notOnPage}
          </p>
        </>
      }
    />
  );
}

export const watermarkTool: ToolModule<WatermarkToolOptions> = {
  initialOptions: {
    kind: 'metin',
    text: t.defaultText,
    fontSize: 72,
    bold: true,
    color: '#7f7f7f',
    image: null,
    widthPercent: 40,
    opacity: 30,
    angle: 45,
    position: 'capraz',
    layer: 'ust',
    scope: 'tum',
    pages: '',
  },
  Options: WatermarkForm,
  ownPreview: true,
  validate: (options, files) => {
    const issue = options.kind === 'metin' ? textIssue(options.text) : options.image ? null : messages.options.stampImage.missing;
    return issue ?? scopePages(options, files).error;
  },
  run: async ({ inputs, options, files, client, call }) => {
    const request: WatermarkOptions = {
      content:
        options.kind === 'metin'
          ? { kind: 'metin', text: options.text, fontSize: options.fontSize, bold: options.bold, color: options.color }
          : { kind: 'gorsel', widthPercent: options.widthPercent },
      opacity: options.opacity / 100,
      angle: options.angle,
      position: options.position,
      layer: options.layer,
      pages: scopePages(options, files).pages,
    };
    const all = [inputs[0]];
    if (options.kind === 'gorsel') {
      if (!options.image) throw new PdfEngineError('INVALID_OPTIONS');
      all.push(new Uint8Array(await options.image.file.arrayBuffer()));
    }
    const output = await client.call('addWatermark', all, request, call);
    return { bytes: output.bytes, pageCount: output.pageCount, operation: t.outputName, extension: 'pdf', mimeType: 'application/pdf' };
  },
};

export default function Filigran({ definition }: { definition: ToolDefinition }) {
  return <WizardShell definition={definition} tool={watermarkTool} />;
}
