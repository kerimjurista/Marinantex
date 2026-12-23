'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import { FileType, Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { activeLimits, assertInputLimits } from '../engine/limits';
import { applyDeviceLimits } from '../hooks/device';
import { describeError, toWizardError, type WizardError } from '../hooks/errors';
import { handTo, holdFiles, pickedFiles, pickFiles, type PickedFiles } from '../hooks/picked-files';
import { useDocumentLink, useSourceDocument } from '../hooks/use-document-source';
import { useFileDrop } from '../hooks/use-file-drop';
import { formatBytes, messages } from '../messages';
import { ACCEPT_ATTRIBUTE, CATEGORY_ORDER, POPULAR_FIRST, searchTools, TOOLS, toolsForFiles, type AcceptedKind, type ToolDefinition } from '../registry';
import { DocBadge } from './doc-badge';
import { categoryTone, errorBox, focusRing, infoBox, mutedText, panel, warningBadge } from './styles';

const t = messages.grid;
const KINDS: readonly AcceptedKind[] = ['pdf', 'word', 'udf', 'excel', 'image', 'text'];
const ACCEPT_ALL = Object.values(ACCEPT_ATTRIBUTE).join(',');
/** Seçilen dosyalardan adı yazılanlar; kalanı sayı olarak gösterilir. */
const SHOWN_NAMES = 4;

const chip =
  'flex h-full min-h-[52px] items-center gap-3 rounded-[var(--radius-sm)] border border-[var(--main-border,var(--border))] bg-[var(--surface)] px-3 py-2 text-left text-sm font-semibold text-[var(--main-text,var(--text))] transition-[border-color,box-shadow] hover:border-[var(--primary)] hover:shadow-[var(--shadow-elev-1)]';

interface Group {
  title: string;
  tools: readonly ToolDefinition[];
}

/** Dosya seçiliyken dönüştürmeler tek başlıkta toplanır ("Word yap"); bütün araçlar listesinde yönü adında yazar. */
function groupsOf(tools: readonly ToolDefinition[], picked: boolean): Group[] {
  const groups: Group[] = CATEGORY_ORDER.map((category) => ({ title: t.categories[category], tools: tools.filter((tool) => tool.category === category && !(picked && tool.output)) }));
  if (picked) groups.unshift({ title: t.convert, tools: tools.filter((tool) => tool.output) });
  return groups.filter((group) => group.tools.length > 0);
}

/** picked: seçili dosya bu araca verilecek. */
function ToolChip({ tool, picked, query, describe }: { tool: ToolDefinition; picked: boolean; query: string; describe?: boolean }) {
  const Icon = tool.icon;
  return (
    <Link href={`/tools/arac-sihirbazi/${tool.slug}${query}` as Route} onClick={() => handTo(picked ? tool.slug : null)} className={cn(chip, focusRing)}>
      {tool.output ? (
        // Bütün araçlar listesinde "PDF'e dönüştür" satırındaki simgeler aynı olmasın diye gelen dosyanın türü gösterilir.
        <DocBadge kind={!picked && tool.output === 'pdf' ? tool.accepts : tool.output} className="h-9 w-7 shrink-0" />
      ) : (
        <span className="shrink-0" style={{ color: categoryTone[tool.category].color }}>
          <Icon className="h-5 w-5" aria-hidden />
        </span>
      )}
      <span className="min-w-0">
        <span className="block">{picked && tool.output && !describe ? t.make[tool.output] : tool.name}</span>
        {describe ? <span className={cn('block text-xs font-normal', mutedText)}>{tool.description}</span> : null}
      </span>
    </Link>
  );
}

function ToolGroups({ groups, picked, query, extra }: { groups: readonly Group[]; picked: boolean; query: string; extra?: React.ReactNode }) {
  const id = useId();
  return (
    <div className="space-y-5">
      {groups.map((group, index) => (
        <div key={group.title} className="grid gap-2 lg:grid-cols-[9rem_minmax(0,1fr)] lg:gap-4">
          <h3 id={`${id}-${index}`} className="text-sm font-semibold lg:pt-4">
            {group.title}
          </h3>
          <ul aria-labelledby={`${id}-${index}`} className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
            {group.tools.map((tool) => (
              <li key={tool.slug}>
                <ToolChip tool={tool} picked={picked} query={query} />
              </li>
            ))}
          </ul>
        </div>
      ))}
      {extra}
    </div>
  );
}

/** UDF Editörü'ne dosya aktarılamaz; kullanıcı orada yeniden seçeceğini önceden bilir. */
function UdfEditorLink() {
  return (
    <div className="grid gap-2 lg:grid-cols-[9rem_minmax(0,1fr)] lg:gap-4">
      <h3 className="text-sm font-semibold lg:pt-4">{t.write}</h3>
      <Link href={'/tools/udf' as Route} className={cn(chip, 'sm:max-w-sm', focusRing)}>
        <span className="shrink-0" style={{ color: categoryTone.belge.color }}>
          <FileType className="h-5 w-5" aria-hidden />
        </span>
        <span>
          <span className="block">{t.udfEditor}</span>
          <span className={cn('block text-xs font-normal', mutedText)}>{t.udfEditorHint}</span>
        </span>
      </Link>
    </div>
  );
}

function FileInput({ label, className, describedBy, onFiles }: { label: string; className: string; describedBy?: string; onFiles: (files: File[]) => void }) {
  return (
    <label className={cn('inline-flex cursor-pointer items-center justify-center font-semibold focus-within:outline-none focus-within:ring-2 focus-within:ring-[var(--focus-ring,var(--primary))] focus-within:ring-offset-2', className)}>
      <input
        type="file"
        className="sr-only"
        accept={ACCEPT_ALL}
        multiple
        aria-describedby={describedBy}
        onChange={(event) => {
          const files = event.target.files ? Array.from(event.target.files) : [];
          // Aynı dosya yeniden seçilebilsin.
          event.target.value = '';
          onFiles(files);
        }}
      />
      {label}
    </label>
  );
}

function StartZone({ onFiles }: { onFiles: (files: File[]) => void }) {
  const { active, handlers } = useFileDrop(onFiles);
  const hintId = useId();
  return (
    <div
      {...handlers}
      className={cn(
        'flex flex-col items-center justify-center gap-6 rounded-[var(--radius-md)] border-2 border-dashed px-4 py-10 text-center transition-colors lg:flex-row lg:gap-10 lg:py-14',
        active ? 'border-[var(--primary)] bg-[color-mix(in_srgb,var(--primary)_8%,var(--surface))]' : 'border-[color-mix(in_srgb,var(--primary)_40%,var(--surface))] bg-[var(--surface)]',
      )}
    >
      <div className="flex gap-2" aria-hidden>
        {KINDS.map((kind) => (
          <DocBadge key={kind} kind={kind} className="h-12 w-[38px]" />
        ))}
      </div>
      <div className="space-y-2">
        <FileInput
          label={t.choose}
          describedBy={hintId}
          onFiles={onFiles}
          className="min-h-[64px] rounded-[var(--radius-sm)] bg-[var(--primary)] px-12 text-lg text-[var(--surface)] shadow-[var(--shadow-elev-1)] hover:brightness-110"
        />
        <p className={cn('text-sm max-sm:hidden', mutedText)}>{messages.wizard.select.drop}</p>
        <p id={hintId} className="sr-only">
          {t.kinds}
        </p>
      </div>
    </div>
  );
}

function PickedPanel({ picked, focusHeading, onFiles }: { picked: PickedFiles; focusHeading: boolean; onFiles: (files: File[]) => void }) {
  const { active, handlers } = useFileDrop(onFiles);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const { files, info, kind } = picked;
  const encrypted = info?.encrypted ?? false;
  const size = formatBytes(files.reduce((sum, file) => sum + file.size, 0));
  const facts = [files.length > 1 ? t.fileCount(files.length) : info?.pageCount ? messages.wizard.badges.pages(info.pageCount) : null, size].filter(Boolean).join(', ');
  const names = files.slice(0, SHOWN_NAMES).map((file) => file.name);

  // Dosya düğmesi ekrandan kalkar; odak kaybolmasın, ekran okuyucu yeni durumu okusun.
  useEffect(() => {
    if (focusHeading) headingRef.current?.focus();
  }, [focusHeading]);

  return (
    <section {...handlers} className={cn(panel, active && '!border-[var(--primary)]')}>
      <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-[var(--main-border,var(--border))] pb-4">
        <DocBadge kind={kind} className="h-12 w-[38px] shrink-0" />
        <div className="min-w-0 flex-1 basis-48">
          <h2 ref={headingRef} tabIndex={-1} className="break-words text-base font-semibold [overflow-wrap:anywhere] focus:outline-none">
            {names.join(', ')}
            {files.length > names.length ? ` ${t.andMore(files.length - names.length)}` : ''}
          </h2>
          <div className={cn('flex flex-wrap items-center gap-2 text-sm', mutedText)}>
            {facts}
            {encrypted ? <Badge variant="warning" className={warningBadge}>{messages.wizard.badges.encrypted}</Badge> : null}
            {info?.hasSignature ? <Badge variant="warning" className={warningBadge}>{messages.wizard.badges.signed}</Badge> : null}
          </div>
        </div>
        <FileInput label={t.replace} onFiles={onFiles} className="min-h-[44px] rounded-[var(--radius-sm)] px-2 text-sm text-[var(--primary)] underline underline-offset-2" />
      </div>
      {encrypted ? <p className={cn(infoBox, 'mb-5')}>{t.locked}</p> : null}
      <ToolGroups groups={groupsOf(toolsForFiles({ kind, count: files.length, encrypted }), true)} picked query={picked.query} extra={kind === 'udf' ? <UdfEditorLink /> : null} />
    </section>
  );
}

/** Araç Sihirbazı'nın giriş sayfası: önce dosya, sonra o dosyayla yapılabilecekler. */
export function ToolGrid() {
  const link = useDocumentLink();
  // Araçtan geri dönülünce dosya yerinde durur.
  const [picked, setPicked] = useState<PickedFiles | null>(() => pickedFiles(link.query));
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<WizardError | null>(null);
  const [chosen, setChosen] = useState(false);
  const [query, setQuery] = useState('');
  const [showAll, setShowAll] = useState(false);
  const run = useRef(0);
  const statusId = useId();
  const listId = useId();

  async function choose(files: readonly File[], source = '') {
    if (files.length === 0) return;
    const current = ++run.current;
    pickFiles(null);
    setPicked(null);
    setError(null);
    setQuery('');
    setChecking(true);
    try {
      applyDeviceLimits();
      assertInputLimits(files.map((file) => ({ byteLength: file.size })), activeLimits());
      const { identifyFiles } = await import('../hooks/inspect-file');
      const next = { files, ...(await identifyFiles(files)), query: source };
      if (current !== run.current) return;
      pickFiles(next);
      setChosen(true);
      setPicked(next);
    } catch (reason) {
      if (current === run.current) setError(toWizardError(reason));
    } finally {
      if (current === run.current) setChecking(false);
    }
  }

  const incoming = useSourceDocument(picked ? null : link.source, (file) => choose([file], link.query));
  const onFiles = (files: File[]) => {
    if (files.length > 0) incoming.dismiss();
    void choose(files);
  };

  useEffect(() => {
    handTo(null);
    const release = holdFiles();
    const counter = run;
    return () => {
      // Sayfadan çıkılınca süren inceleme sonucu atılır.
      counter.current++;
      release();
    };
  }, []);

  const usable = useMemo(
    () => new Set(picked ? toolsForFiles({ kind: picked.kind, count: picked.files.length, encrypted: picked.info?.encrypted ?? false }) : []),
    [picked],
  );
  const searching = query.trim().length > 0;
  // Arama bütün araçlarda yapılır; seçili dosyayla çalışanlar başta gelir, ötekiler boş açılır.
  const results = useMemo(() => {
    const found = searching ? searchTools(query, POPULAR_FIRST).filter((tool) => tool.status === 'active') : [];
    return [...found.filter((tool) => usable.has(tool)), ...found.filter((tool) => !usable.has(tool))];
  }, [searching, query, usable]);
  const loading = checking || incoming.state.status === 'loading';
  const failure = error ?? (incoming.state.status === 'failed' ? incoming.state.error : null);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 pt-2 md:flex-row md:items-end md:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-[-0.02em] sm:text-3xl">{messages.page.heading}</h1>
          <p className={cn('text-base', mutedText)}>{t.intro}</p>
        </div>
        <div className="relative w-full md:max-w-[280px]">
          <Search className={cn('pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2', mutedText)} aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t.searchPlaceholder}
            aria-label={t.searchLabel}
            aria-describedby={statusId}
            className={cn('min-h-[44px] w-full !rounded-full border border-[var(--main-border,var(--border))] bg-[var(--surface)] py-2 !pl-11 pr-4 text-sm', focusRing)}
          />
          <p id={statusId} className="sr-only" aria-live="polite">
            {searching ? t.resultCount(results.length) : ''}
          </p>
        </div>
      </div>

      {searching ? (
        results.length === 0 ? (
          <p className={cn('text-center', mutedText)}>{t.empty}</p>
        ) : (
          <ul aria-label={t.results} className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {results.map((tool) => (
              <li key={tool.slug}>
                <ToolChip tool={tool} picked={usable.has(tool)} query={usable.has(tool) && picked ? picked.query : ''} describe />
              </li>
            ))}
          </ul>
        )
      ) : null}

      {/* Arama sürerken dosya alanı gizlenir ama kaldırılmaz; arama silinince seçim olduğu gibi durur. */}
      <div hidden={searching} className={searching ? undefined : 'space-y-6'}>
        {failure ? (
          <div role="alert" className={cn(errorBox, 'space-y-3')}>
            <p>{describeError(failure)}</p>
            {!error && incoming.retry ? (
              <Button variant="outline" onClick={incoming.retry}>
                {messages.wizard.source.retry}
              </Button>
            ) : null}
          </div>
        ) : null}

        {loading ? (
          <div className={cn(panel, 'space-y-3')}>
            <p role="status" className={cn('text-sm', mutedText)}>
              {checking ? t.checking : messages.wizard.source.loading}
            </p>
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-2/3" />
          </div>
        ) : picked ? (
          <PickedPanel picked={picked} focusHeading={chosen} onFiles={onFiles} />
        ) : (
          <>
            <StartZone onFiles={onFiles} />
            <div className="text-center">
              <button
                type="button"
                aria-expanded={showAll}
                aria-controls={listId}
                onClick={() => setShowAll((value) => !value)}
                className={cn('min-h-[44px] px-3 text-sm font-semibold text-[var(--primary)] underline underline-offset-2', focusRing)}
              >
                {showAll ? t.hideAll : t.showAll}
              </button>
            </div>
            <div id={listId} hidden={!showAll}>
              {showAll ? <ToolGroups groups={groupsOf(TOOLS.filter((tool) => tool.status === 'active'), false)} picked={false} query="" /> : null}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
