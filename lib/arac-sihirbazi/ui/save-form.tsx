'use client';

import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { fetchDashboardCases } from '@/lib/queries';
import { cleanDocumentName, DocumentError, documentFileName, saveDocument, type PendingUpload } from '../hooks/documents';
import { describeError } from '../hooks/errors';
import { useLeaveWarning } from '../hooks/use-leave-warning';
import type { WizardResult } from '../hooks/wizard-machine';
import { messages } from '../messages';
import { SelectField } from './select-field';
import { errorBox, mutedText, outlineLinkButton, warningBox } from './styles';
import { TextField } from './text-field';

const t = messages.wizard.save;
const PAGE_SIZE = 50;

export interface SaveFormProps {
  result: WizardResult;
  /** Belge bir dosyadan açıldıysa o dosya; seçili gelir. */
  sourceCaseId: string | null;
  onSaving: (saving: boolean) => void;
  onCancel: () => void;
}

/** Çıktıyı bir dosyanın belgelerine kaydetme onayı: hangi dosya, hangi ad, ve yüklemenin açık bildirimi. */
export default function SaveForm({ result, sourceCaseId, onSaving, onCancel }: SaveFormProps) {
  const id = useId();
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<{ id: string; label: string } | null>(sourceCaseId ? { id: sourceCaseId, label: t.sourceCase } : null);
  const [name, setName] = useState(result.documentName);
  const [status, setStatus] = useState<'editing' | 'saving' | 'saved'>('editing');
  const [error, setError] = useState<string | null>(null);
  // Çift tıklama: durum güncellenmeden gelen ikinci tıklamayı da bu kilit durdurur.
  const busy = useRef(false);
  const pending = useRef<PendingUpload | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const queryClient = useQueryClient();
  useLeaveWarning(status === 'saving');

  useEffect(() => headingRef.current?.focus(), [status]);
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const cases = useQuery({
    queryKey: ['arac-sihirbazi', 'dosyalar', query],
    queryFn: () => fetchDashboardCases({ itemsOnly: true, pageSize: PAGE_SIZE, query }),
  });
  const listed = (cases.data?.items ?? []).map((item) => ({ value: item.id, label: t.caseLabel(item.title, item.fileNo ?? null, item.clientName) }));
  // Seçili dosya arama sonucunda yoksa da listede kalır; arama seçimi sessizce değiştirmez.
  const missing = selected && !listed.some((option) => option.value === selected.id) ? [{ value: selected.id, label: selected.label }] : [];
  const options = [{ value: '', label: t.chooseCase }, ...missing, ...listed];
  // Az dosyası olan aramaz, listeden seçer; arama kutusu ancak liste uzunsa çıkar.
  const searchable = search !== '' || listed.length > 8;
  const ready = selected !== null && cleanDocumentName(name) !== '';

  async function save() {
    if (busy.current || !selected || !ready) return;
    busy.current = true;
    setStatus('saving');
    setError(null);
    onSaving(true);
    try {
      const blob = await (await fetch(result.url)).blob();
      await saveDocument({ caseId: selected.id, fileName: documentFileName(name, result.extension), blob, mimeType: result.mimeType, pending: pending.current });
      // Dosya sayfası az önce açıldıysa listesi önbellektedir; yeni belge orada hemen görünsün.
      for (const list of ['documents', 'timeline']) void queryClient.invalidateQueries({ queryKey: ['dashboard', 'case-detail', selected.id, list] });
      setStatus('saved');
    } catch (cause) {
      const failure = cause instanceof DocumentError ? cause : new DocumentError('DOC_SAVE_FAILED', null, pending.current);
      pending.current = failure.pending;
      setError([describeError(failure), failure.reason].filter(Boolean).join(' '));
      setStatus('editing');
    } finally {
      busy.current = false;
      onSaving(false);
    }
  }

  const heading = (
    <h3 id={`${id}-baslik`} ref={headingRef} tabIndex={-1} className="font-semibold focus:outline-none">
      {status === 'saved' ? t.saved : t.heading}
    </h3>
  );
  const box = 'space-y-4 rounded-[var(--radius-sm)] border border-[var(--main-border,var(--border))] p-4';

  if (status === 'saved' && selected) {
    return (
      <section aria-labelledby={`${id}-baslik`} className={box}>
        {heading}
        <p role="status" className="text-sm">
          {t.savedHint}
        </p>
        <Link href={`/dashboard/cases/${selected.id}` as Route} className={outlineLinkButton}>
          {t.open}
        </Link>
      </section>
    );
  }

  const saving = status === 'saving';
  return (
    <section aria-labelledby={`${id}-baslik`} className={box}>
      {heading}
      {searchable ? (
        <div className="space-y-1">
          <TextField id={`${id}-ara`} label={t.search} hint={t.searchHint} value={search} disabled={saving} describedBy="" onChange={setSearch} />
        </div>
      ) : null}
      {cases.isError ? (
        <div role="alert" className={cn(errorBox, 'space-y-2')}>
          <p>{t.casesFailed}</p>
          <Button variant="outline" onClick={() => void cases.refetch()}>
            {t.retryCases}
          </Button>
        </div>
      ) : null}
      <p role="status" className={cn('text-sm', mutedText, !cases.isLoading && (cases.isError || listed.length > 0) && 'sr-only')}>
        {cases.isLoading ? t.loadingCases : !cases.isError && listed.length === 0 ? t.noCases : ''}
      </p>
      <SelectField
        label={t.case}
        value={selected?.id ?? ''}
        options={options}
        disabled={saving}
        onChange={(value) => setSelected(value ? { id: value, label: options.find((option) => option.value === value)?.label ?? '' } : null)}
      />
      <div className="space-y-1">
        <TextField id={`${id}-ad`} label={t.name} hint={t.nameHint(result.extension)} value={name} disabled={saving} describedBy="" onChange={setName} />
      </div>
      {error ? (
        <p role="alert" className={errorBox}>
          {error}
        </p>
      ) : null}
      <p className={warningBox}>
        <strong>{t.upload}</strong> {t.visibility}
      </p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button disabled={saving || !ready} onClick={() => void save()}>
          {saving ? t.saving : t.confirm}
        </Button>
        <Button variant="outline" disabled={saving} onClick={onCancel}>
          {t.cancel}
        </Button>
      </div>
    </section>
  );
}
