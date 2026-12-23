'use client';

import { messages } from '../messages';
import { LivePreview } from '../ui/live-preview';
import { mutedText } from '../ui/styles';
import { getEngineClient } from '../worker/client';
import { describeNotes } from './document-notes';
import { StampLayout } from './stamp-shared';
import type { ToolModule, ToolOptionsProps } from './types';

// Word ↔ UDF araçlarının ortak parçası. Önizleme gerçek çıktıdır: üretilen dosya PDF'e çevrilip gösterilir.

type NoOptions = Record<string, never>;

interface Target {
  op: 'docxToUdf' | 'udfToDocx';
  back: 'udfToPdf' | 'docxToPdf';
  texts: (typeof messages.options)['wordToUdf' | 'udfToWord'];
  extension: 'docx' | 'udf';
  mimeType: string;
}

export function createSwapTool({ op, back, texts, extension, mimeType }: Target): ToolModule<NoOptions> {
  function SwapForm({ files }: ToolOptionsProps<NoOptions>) {
    const file = files[0]?.file;
    return (
      <StampLayout
        controls={
          <div className="space-y-3 text-sm">
            <p className="font-medium">{texts.heading}</p>
            <p className={mutedText}>{texts.kept}</p>
            <p className={mutedText}>{texts.check}</p>
          </div>
        }
        preview={
          file ? (
            <LivePreview
              file={file}
              settings={op}
              build={async (input, signal) => {
                const client = getEngineClient();
                const output = await client.call(op, input, {}, { signal });
                const shown = await client.call(back, output.bytes, {}, { signal });
                return { bytes: shown.bytes, pageCount: shown.pageCount, notes: describeNotes(output.notes) };
              }}
            />
          ) : null
        }
      />
    );
  }

  return {
    initialOptions: {},
    Options: SwapForm,
    ownPreview: true,
    validate: () => null,
    run: async ({ inputs, client, call }) => {
      const output = await client.call(op, inputs[0], {}, call);
      return { bytes: output.bytes, pageCount: null, operation: texts.outputName, extension, mimeType, notes: describeNotes(output.notes) };
    },
  };
}
