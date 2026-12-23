'use client';

import { useState, type FormEvent } from 'react';
import { MARGIN_LIMITS_PT } from '@/apps/web/lib/editor/udf/xmlBuilder';
import type { PageMarginsPt } from '@/apps/web/lib/editor/udf/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatDecimal, parseDecimal } from './decimal';
import { DialogError, DialogFrame } from './dialog-frame';

const PT_PER_CM = 72 / 2.54;
const MIN_CM = Math.ceil((MARGIN_LIMITS_PT.min / PT_PER_CM) * 10) / 10;
const MAX_CM = Math.floor((MARGIN_LIMITS_PT.max / PT_PER_CM) * 10) / 10;
const EDGES = [
  ['top', 'Üst'],
  ['bottom', 'Alt'],
  ['left', 'Sol'],
  ['right', 'Sağ'],
] as const;

export function MarginsDialog({ margins, close, onApply }: { margins: PageMarginsPt; close: () => void; onApply: (margins: PageMarginsPt) => void }) {
  const [values, setValues] = useState(() => Object.fromEntries(EDGES.map(([edge]) => [edge, formatDecimal(margins[edge] / PT_PER_CM)])) as Record<keyof PageMarginsPt, string>);
  const [error, setError] = useState('');

  function submit(event: FormEvent) {
    event.preventDefault();
    const next = { ...margins };
    for (const [edge, label] of EDGES) {
      // Dokunulmayan kenar, dosyadaki tam ölçüsünde kalır.
      if (values[edge] === formatDecimal(margins[edge] / PT_PER_CM)) continue;
      const cm = parseDecimal(values[edge]);
      if (cm === null || cm < MIN_CM || cm > MAX_CM) {
        setError(`${label} boşluk ${formatDecimal(MIN_CM)} ile ${formatDecimal(MAX_CM)} cm arasında olmalı.`);
        return;
      }
      next[edge] = Math.round(cm * PT_PER_CM * 1000) / 1000;
    }
    onApply(next);
  }

  return (
    <DialogFrame title="Kenar boşlukları" close={close}>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          {EDGES.map(([edge, label]) => (
            <label key={edge} className="block space-y-1 text-sm">
              <span>
                {label} <span className="text-[var(--secondary)]">(cm)</span>
              </span>
              <Input inputMode="decimal" value={values[edge]} onChange={(event) => setValues({ ...values, [edge]: event.target.value })} />
            </label>
          ))}
        </div>
        <DialogError>{error}</DialogError>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={close}>
            Vazgeç
          </Button>
          <Button type="submit">Uygula</Button>
        </div>
      </form>
    </DialogFrame>
  );
}
