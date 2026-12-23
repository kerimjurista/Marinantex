'use client';

import { messages } from '../messages';
import type { ToolDefinition } from '../registry';
import { PageOrganizer } from '../ui/page-organizer';
import { WizardShell } from '../ui/wizard-shell';
import { emptyOrganize, isUnchanged, movePage, organizeFor, removePage, rotateAll, rotatePage, undo, type OrganizeOptions } from './organize-state';
import type { ToolModule, ToolOptionsProps } from './types';

const t = messages.options.organize;

function OrganizeOptionsForm({ options, onChange, files }: ToolOptionsProps<OrganizeOptions>) {
  const state = organizeFor(options, files);
  const file = files[0];
  return (
    <PageOrganizer
      key={file?.id}
      file={file?.file}
      pageCount={file?.info.pageCount ?? 0}
      items={state.items}
      canUndo={state.past.length > 0}
      onMove={(page, to) => onChange(movePage(state, page, to))}
      onRotate={(page) => onChange(rotatePage(state, page))}
      onRemove={(page) => onChange(removePage(state, page))}
      onRotateAll={() => onChange(rotateAll(state))}
      onUndo={() => onChange(undo(state))}
    />
  );
}

export const organizeTool: ToolModule<OrganizeOptions> = {
  initialOptions: emptyOrganize,
  Options: OrganizeOptionsForm,
  ownPreview: true,
  validate: (options, files) => {
    const state = organizeFor(options, files);
    if (state.items.length === 0) return t.empty;
    return isUnchanged(state, files[0]?.info.pageCount ?? 0) ? t.unchanged : null;
  },
  run: async ({ inputs, options, files, client, call }) => {
    const { items } = organizeFor(options, files);
    const steps = items.map(({ page, rotate }) => ({ page, rotate }));
    const output = await client.call('organizePages', inputs[0], { steps }, call);
    return { bytes: output.bytes, pageCount: output.pageCount, operation: t.outputName, extension: 'pdf', mimeType: 'application/pdf' };
  },
};

export default function SayfaDuzenle({ definition }: { definition: ToolDefinition }) {
  return <WizardShell definition={definition} tool={organizeTool} />;
}
