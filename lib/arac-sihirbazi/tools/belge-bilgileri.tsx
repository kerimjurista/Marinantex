'use client';

import { useId } from 'react';
import { Button } from '@/components/ui/button';
import { METADATA_FIELDS, type MetadataField, type PdfMetadata } from '../engine/metadata-fields';
import { messages } from '../messages';
import type { ToolDefinition } from '../registry';
import { CheckboxField } from '../ui/checkbox-field';
import { infoBox, mutedText, warningBox } from '../ui/styles';
import { TextField } from '../ui/text-field';
import { WizardShell } from '../ui/wizard-shell';
import type { ReadyFile, ToolModule, ToolOptionsProps } from './types';

const t = messages.options.metadata;

export interface MetadataOptions {
  /** Metin: yazılır ("" boş değer), null: alan silinir, yok: dokunulmaz. */
  fields: Partial<Record<MetadataField, string | null>>;
  clearAll: boolean;
}

const currentOf = (files: readonly ReadyFile[]): PdfMetadata => files[0]?.info.metadata ?? {};

/** Yalnızca belgedekinden farklı olan alanlar; eski haline döndürülen alan değişiklik sayılmaz. */
export function changedFields(options: MetadataOptions, current: PdfMetadata): MetadataOptions['fields'] {
  const changes: MetadataOptions['fields'] = {};
  for (const field of METADATA_FIELDS) {
    const value = options.fields[field];
    if (value === undefined || value === current[field]) continue;
    // Belgede zaten olmayan alan silinemez; boş bırakılınca da oluşturulmaz.
    if (current[field] === undefined && !value) continue;
    changes[field] = value;
  }
  return changes;
}

function FieldRow({ field, value, current, describedBy, onChange }: {
  field: MetadataField;
  value: string | null | undefined;
  current: string | undefined;
  describedBy: string;
  onChange: (value: string | null | undefined) => void;
}) {
  const id = useId();
  const change = changedFields({ fields: { [field]: value }, clearAll: false }, { [field]: current })[field];
  const status = change === null ? t.deleted : change === '' ? t.blank : change !== undefined ? t.changed : current === undefined ? t.missing : t.present;
  return (
    <div className="space-y-1">
      <TextField
        id={id}
        label={t.fields[field]}
        hint={status}
        value={value === null ? '' : (value ?? current ?? '')}
        disabled={value === null}
        describedBy={describedBy}
        onChange={onChange}
      />
      {current !== undefined ? (
        <CheckboxField label={t.remove(t.fields[field])} checked={value === null} onChange={(checked) => onChange(checked ? null : undefined)} />
      ) : null}
    </div>
  );
}

function MetadataForm({ options, onChange, files, issueId }: ToolOptionsProps<MetadataOptions>) {
  const current = currentOf(files);
  if (options.clearAll) {
    return (
      <div className={`${warningBox} space-y-3`}>
        <p role="status">{t.clearing}</p>
        <Button variant="outline" onClick={() => onChange({ ...options, clearAll: false })}>
          {t.keepEditing}
        </Button>
      </div>
    );
  }
  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <Button variant="outline" onClick={() => onChange({ ...options, clearAll: true })}>
          {t.clearAll}
        </Button>
        <p className={`text-xs ${mutedText}`}>{t.clearHint}</p>
      </div>
      <p className={infoBox}>{t.intro}</p>
      <div className="grid gap-5 sm:grid-cols-2">
        {METADATA_FIELDS.map((field) => (
          <FieldRow
            key={field}
            field={field}
            value={options.fields[field]}
            current={current[field]}
            describedBy={issueId}
            onChange={(value) => onChange({ ...options, fields: { ...options.fields, [field]: value } })}
          />
        ))}
      </div>
      <p className={`text-xs ${mutedText}`}>{t.xmpHint}</p>
    </div>
  );
}

export const metadataTool: ToolModule<MetadataOptions> = {
  initialOptions: { fields: {}, clearAll: false },
  ownPreview: true,
  Options: MetadataForm,
  validate: (options, files) => (options.clearAll || Object.keys(changedFields(options, currentOf(files))).length > 0 ? null : t.unchanged),
  run: async ({ inputs, options, files, client, call }) => {
    const output = options.clearAll
      ? await client.call('clearMetadata', inputs[0], {}, call)
      : await client.call('writeMetadata', inputs[0], { fields: changedFields(options, currentOf(files)) }, call);
    return { ...output, operation: options.clearAll ? t.clearedOutputName : t.outputName, extension: 'pdf', mimeType: 'application/pdf' };
  },
};

export default function BelgeBilgileri({ definition }: { definition: ToolDefinition }) {
  return <WizardShell definition={definition} tool={metadataTool} />;
}
