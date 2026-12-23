'use client';

import { fitInside } from '../engine/stamp-layout';
import type { SignatureStamp } from '../engine/stamp';
import { PdfEngineError } from '../engine/types';
import { useObjectUrl, type StampImage } from '../hooks/use-stamp-image';
import { messages } from '../messages';
import type { ToolDefinition } from '../registry';
import { CheckboxField } from '../ui/checkbox-field';
import { PlacementBox } from '../ui/placement-box';
import { RangeField } from '../ui/range-field';
import { StampImageField } from '../ui/stamp-image-field';
import { StampStage } from '../ui/stamp-stage';
import { infoBox, mutedText } from '../ui/styles';
import { WizardShell } from '../ui/wizard-shell';
import { pageSizeOf, StampLayout } from './stamp-shared';
import type { ReadyFile, ToolModule, ToolOptionsProps } from './types';

const t = messages.options.signature;
const s = messages.options.stamp;
const MIN_WIDTH = 20;
const MAX_WIDTH = 600;

export interface SignatureToolOptions extends Omit<SignatureStamp, 'page'> {
  /** Yerleşim hangi dosyaya ait? Başka dosya seçilirse sayfa ve konum yeniden kurulur, görsel kalır. */
  fileId: string | null;
  image: StampImage | null;
  page: number;
  allPages: boolean;
}

/** Başlangıç yeri: son sayfanın sağ altı (dilekçelerde imza genellikle oradadır). */
export function signatureFor(options: SignatureToolOptions, files: readonly ReadyFile[]): SignatureToolOptions {
  const file = files[0];
  if (!file || options.fileId === file.id) return options;
  const page = file.info.pageCount ?? 1;
  const size = pageSizeOf(file, page);
  const width = Math.min(160, size.width / 2);
  return { ...options, fileId: file.id, page, allPages: false, width, left: size.width - width - 56, top: size.height * 0.75 };
}

function SignatureForm({ options, onChange, files }: ToolOptionsProps<SignatureToolOptions>) {
  const file = files[0];
  const state = signatureFor(options, files);
  const url = useObjectUrl(state.image?.file);
  const update = (patch: Partial<SignatureToolOptions>) => onChange({ ...state, ...patch });
  const { image } = state;
  return (
    <div className="space-y-4">
      <p className={infoBox}>{t.legal}</p>
      <StampLayout
        controls={
          <>
            <StampImageField label={t.image} image={image} onChange={(next) => update({ image: next })} />
            {image ? (
              <>
                <RangeField
                  label={t.width}
                  value={Math.round(state.width)}
                  min={MIN_WIDTH}
                  max={MAX_WIDTH}
                  format={s.points}
                  onChange={(width) => update({ width })}
                />
                <CheckboxField label={t.allPages} hint={t.allPagesHint} checked={state.allPages} onChange={(allPages) => update({ allPages })} />
              </>
            ) : null}
          </>
        }
        preview={
          <>
            <p className={`text-xs ${mutedText}`}>
              {state.allPages ? '' : `${t.pageHint} `}
              {s.dragHint}
            </p>
            <StampStage file={file?.file} pageCount={file?.info.pageCount ?? 0} page={state.page} onPageChange={(page) => update({ page })}>
              {(view) => {
                if (!image || !url) return null;
                const size = fitInside({ width: state.width, height: (state.width * image.height) / image.width }, view);
                return (
                  <PlacementBox
                    view={view}
                    position={state}
                    size={size}
                    label={t.box}
                    selected
                    onMove={(position) => update(position)}
                    resize={{ label: t.resize, onResize: (width) => update({ width }) }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- tarayıcıdaki yerel dosya; sunucuya gitmez */}
                    <img src={url} alt="" draggable={false} className="h-full w-full max-w-none" />
                  </PlacementBox>
                );
              }}
            </StampStage>
          </>
        }
      />
    </div>
  );
}

export const signatureTool: ToolModule<SignatureToolOptions> = {
  initialOptions: { fileId: null, image: null, page: 1, allPages: false, width: 160, left: 0, top: 0 },
  Options: SignatureForm,
  ownPreview: true,
  validate: (options) => (options.image ? null : messages.options.stampImage.missing),
  run: async ({ inputs, options, files, client, call }) => {
    const { image, page, allPages, width, left, top } = signatureFor(options, files);
    if (!image) throw new PdfEngineError('INVALID_OPTIONS');
    const png = new Uint8Array(await image.file.arrayBuffer());
    const output = await client.call('addSignatureImage', [inputs[0], png], { page: allPages ? null : page, width, left, top }, call);
    return { bytes: output.bytes, pageCount: output.pageCount, operation: t.outputName, extension: 'pdf', mimeType: 'application/pdf' };
  },
};

export default function ImzaEkle({ definition }: { definition: ToolDefinition }) {
  return <WizardShell definition={definition} tool={signatureTool} />;
}
