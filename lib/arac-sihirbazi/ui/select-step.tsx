'use client';

import { useEffect, useId, useRef, useState, type DragEvent } from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import { ArrowDown, ArrowUp, FileText, GripVertical, ImageIcon, Upload, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { activeLimits } from '../engine/limits';
import type { DeviceClass } from '../hooks/device';
import { describeError } from '../hooks/errors';
import { useDocumentLink } from '../hooks/use-document-source';
import { totalPages, type SelectionBlocker, type WizardFile } from '../hooks/wizard-machine';
import { formatBytes, messages } from '../messages';
import { ACCEPT_ATTRIBUTE, type ToolDefinition } from '../registry';
import { FirstPage } from './first-page';
import { PasteText } from './paste-text';
import { actionBar, errorBadge, errorBox, focusRing, infoBox, mutedText, warningBadge, warningBox } from './styles';

const t = messages.wizard.select;
const b = messages.wizard.badges;

interface DropZoneProps {
  definition: ToolDefinition;
  /** Dosya seçildikten sonra alan tek satıra iner; liste ve düğme yukarı gelir. */
  compact: boolean;
  onFiles: (files: File[]) => void;
}

function DropZone({ definition, compact, onFiles }: DropZoneProps) {
  const [active, setActive] = useState(false);
  const depth = useRef(0);
  const hintId = useId();

  // Alanın dışına bırakılan dosyayı tarayıcı açmasın (sayfadan çıkıp seçimi kaybettirir).
  useEffect(() => {
    const prevent = (event: globalThis.DragEvent) => {
      if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
    };
    window.addEventListener('dragover', prevent);
    window.addEventListener('drop', prevent);
    return () => {
      window.removeEventListener('dragover', prevent);
      window.removeEventListener('drop', prevent);
    };
  }, []);

  const isFileDrag = (event: DragEvent) => event.dataTransfer.types.includes('Files');

  return (
    <div
      onDragEnter={(event) => {
        if (!isFileDrag(event)) return;
        depth.current += 1;
        setActive(true);
      }}
      onDragLeave={() => {
        depth.current = Math.max(0, depth.current - 1);
        if (depth.current === 0) setActive(false);
      }}
      onDragOver={(event) => {
        if (isFileDrag(event)) event.preventDefault();
      }}
      onDrop={(event) => {
        if (!isFileDrag(event)) return;
        event.preventDefault();
        depth.current = 0;
        setActive(false);
        onFiles(Array.from(event.dataTransfer.files));
      }}
      className={cn(
        'flex rounded-[var(--radius-md)] border-2 border-dashed transition-colors',
        compact ? 'flex-wrap items-center gap-x-3 gap-y-2 p-3' : 'flex-col items-center gap-2 p-6 text-center sm:p-10',
        active
          ? 'border-[var(--primary)] bg-[color-mix(in_srgb,var(--primary)_8%,var(--surface))]'
          : 'border-[var(--main-border,var(--border))]',
      )}
    >
      <Upload className={cn('shrink-0 text-[var(--primary)]', compact ? 'h-5 w-5' : 'h-8 w-8')} aria-hidden />
      <p className={compact ? 'min-w-0 flex-1 basis-48 text-sm' : 'font-medium'}>
        {compact ? t.moreTitle(definition.multiple) : definition.accepts === 'pdf' ? t.dropTitle(definition.multiple) : t.dropTitleOther[definition.accepts]}
      </p>
      {compact ? null : <p className={cn('text-sm', mutedText)}>{t.dropOr}</p>}
      <label
        className={cn(
          'inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-[var(--radius-sm)] border px-5 py-2.5 text-sm font-semibold',
          compact ? 'border-[var(--main-border,var(--border))] hover:border-[var(--primary)]' : 'border-transparent bg-[var(--primary)] text-white',
          'focus-within:outline-none focus-within:ring-2 focus-within:ring-[var(--focus-ring,var(--primary))] focus-within:ring-offset-2',
        )}
      >
        <input
          type="file"
          className="sr-only"
          accept={ACCEPT_ATTRIBUTE[definition.accepts]}
          multiple={definition.multiple}
          aria-describedby={hintId}
          onChange={(event) => {
            const files = event.target.files ? Array.from(event.target.files) : [];
            // Aynı dosya yeniden seçilebilsin.
            event.target.value = '';
            onFiles(files);
          }}
        />
        {compact ? t.more(definition.multiple) : t.choose(definition.multiple)}
      </label>
      <p id={hintId} className={cn('text-xs', mutedText, compact && 'w-full')}>
        {t.limits(Math.min(definition.maxFiles, activeLimits().maxFiles), activeLimits().maxFileBytes)}
      </p>
    </div>
  );
}

interface FileListProps {
  files: readonly WizardFile[];
  reorderable: boolean;
  /** Dosyaların ilk sayfası gösterilir (birden fazla PDF alan araçlar). */
  thumbnails: boolean;
  onRemove: (id: string) => void;
  onMove: (id: string, to: number) => void;
}

function FileRow({ file, index, count, reorderable, thumbnail, onRemove, onMove, onDragStart, onDropAt }: {
  file: WizardFile;
  index: number;
  count: number;
  reorderable: boolean;
  thumbnail: boolean;
  onRemove: (id: string) => void;
  onMove: (id: string, to: number) => void;
  onDragStart: (id: string) => void;
  onDropAt: (index: number) => void;
}) {
  const info = file.info;
  const Icon = info?.image ? ImageIcon : FileText;
  return (
    <li
      data-file-id={file.id}
      draggable={reorderable}
      onDragStart={(event) => {
        if (!reorderable) return;
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', file.id);
        onDragStart(file.id);
      }}
      onDragOver={(event) => {
        if (reorderable && !event.dataTransfer.types.includes('Files')) event.preventDefault();
      }}
      onDrop={(event) => {
        if (!reorderable || event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        onDropAt(index);
      }}
      className={cn(
        'flex items-start gap-2 rounded-[var(--radius-sm)] border border-[var(--main-border,var(--border))] bg-[var(--main-surface-3,var(--surface))] p-3',
        // Telefonda üç düğme ada yer bırakmaz; alt satıra iner.
        reorderable && 'max-sm:flex-wrap',
      )}
    >
      {reorderable ? (
        <span className={cn('mt-1 hidden cursor-grab sm:block', mutedText)} title={t.dragHandle(file.name)} aria-hidden>
          <GripVertical className="h-4 w-4" />
        </span>
      ) : null}
      {thumbnail && file.status === 'ready' && !info?.image ? (
        <FirstPage file={file.file} />
      ) : (
        <Icon className="mt-1 h-4 w-4 shrink-0 text-[var(--primary)]" aria-hidden />
      )}
      <div className="min-w-0 flex-1 space-y-1.5">
        <p className="break-all text-sm font-medium">
          {reorderable ? <span className={cn('mr-1', mutedText)}>{index + 1}.</span> : null}
          {file.name}
        </p>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="outline">{formatBytes(file.size)}</Badge>
          {file.status === 'checking' ? <span className={cn('text-xs', mutedText)}>{t.checking}</span> : null}
          {info?.pageCount ? <Badge variant="outline">{b.pages(info.pageCount)}</Badge> : null}
          {info?.image ? <Badge variant="outline">{b.pixels(info.image.width, info.image.height)}</Badge> : null}
          {info?.encrypted ? <Badge variant="warning" className={warningBadge}>{b.encrypted}</Badge> : null}
          {info?.hasSignature ? <Badge variant="warning" className={warningBadge}>{b.signed}</Badge> : null}
          {file.status === 'invalid' ? <Badge variant="critical" className={errorBadge}>{b.invalid}</Badge> : null}
        </div>
        {file.status === 'invalid' ? (
          <p className="text-sm text-[var(--error)]">{describeError(file.error, { pageCount: info?.pageCount })}</p>
        ) : null}
        {file.error?.code === 'ENCRYPTED' ? <UnlockLink /> : null}
      </div>
      <div className={cn('flex shrink-0 items-center gap-1', reorderable && 'max-sm:w-full max-sm:justify-end')}>
        {reorderable ? (
          <>
            <Button
              variant="ghost"
              size="icon"
              data-move={`${file.id}:up`}
              aria-label={t.moveUp(file.name)}
              disabled={index === 0}
              onClick={() => onMove(file.id, index - 1)}
            >
              <ArrowUp className="h-4 w-4" aria-hidden />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              data-move={`${file.id}:down`}
              aria-label={t.moveDown(file.name)}
              disabled={index === count - 1}
              onClick={() => onMove(file.id, index + 1)}
            >
              <ArrowDown className="h-4 w-4" aria-hidden />
            </Button>
          </>
        ) : null}
        <Button variant="ghost" size="icon" aria-label={t.remove(file.name)} onClick={() => onRemove(file.id)}>
          <X className="h-4 w-4" aria-hidden />
        </Button>
      </div>
    </li>
  );
}

/** Parolalı dosyanın çözümü başka araçtadır. Belgeler'den açılan belge oraya da taşınır; diskten seçilen dosya yeniden seçilir. */
function UnlockLink() {
  const { query } = useDocumentLink();
  return (
    <Link href={`/tools/arac-sihirbazi/parola-kaldir${query}` as Route} className={cn('inline-flex min-h-[24px] items-center text-sm font-medium underline underline-offset-2', focusRing)}>
      {t.unlock}
    </Link>
  );
}

function FileList({ files, reorderable, thumbnails, onRemove, onMove }: FileListProps) {
  const dragging = useRef<string | null>(null);
  const listRef = useRef<HTMLUListElement>(null);

  // Taşıma düğmesiyle sıra değişince odak, taşınan dosyanın aynı (ya da karşı) düğmesinde kalır.
  function move(id: string, to: number, direction: 'up' | 'down') {
    onMove(id, to);
    requestAnimationFrame(() => {
      const list = listRef.current;
      if (!list) return;
      const same = list.querySelector<HTMLButtonElement>(`[data-move="${id}:${direction}"]`);
      const other = list.querySelector<HTMLButtonElement>(`[data-move="${id}:${direction === 'up' ? 'down' : 'up'}"]`);
      (same && !same.disabled ? same : other)?.focus();
    });
  }

  return (
    <ul ref={listRef} aria-label={t.listLabel} className="space-y-2">
      {files.map((file, index) => (
        <FileRow
          key={file.id}
          file={file}
          index={index}
          count={files.length}
          reorderable={reorderable}
          thumbnail={thumbnails}
          onRemove={onRemove}
          onMove={(id, to) => move(id, to, to < index ? 'up' : 'down')}
          onDragStart={(id) => {
            dragging.current = id;
          }}
          onDropAt={(to) => {
            if (dragging.current) onMove(dragging.current, to);
            dragging.current = null;
          }}
        />
      ))}
    </ul>
  );
}

export interface SelectStepProps {
  definition: ToolDefinition;
  device: DeviceClass;
  files: readonly WizardFile[];
  selectionError: ReturnType<typeof describeError> | null;
  blocker: SelectionBlocker | null;
  signed: boolean;
  onFiles: (files: File[]) => void;
  onRemove: (id: string) => void;
  onMove: (id: string, to: number) => void;
  onNext: () => void;
}

export function SelectStep({ definition, device, files, selectionError, blocker, signed, onFiles, onRemove, onMove, onNext }: SelectStepProps) {
  const blockerId = useId();
  const reorderable = definition.multiple && files.length > 1;
  const blockerText =
    files.length === 0
      ? null
      : blocker === 'checking'
        ? t.waitChecking
        : blocker === 'invalid'
          ? t.fixErrors
          : blocker === 'needMore'
            ? t.needMore(definition.minFiles)
            : blocker === 'tooManyPages'
              ? t.tooManyPages(totalPages(files), activeLimits().maxPages)
              : null;

  return (
    <div className="space-y-4">
      <DropZone definition={definition} compact={files.length > 0} onFiles={onFiles} />
      {definition.accepts === 'text' && files.length === 0 ? <PasteText onFiles={onFiles} /> : null}
      {device !== 'normal' ? <p className={infoBox}>{t.device[device]}</p> : null}
      {selectionError ? (
        <p role="alert" className={errorBox}>
          {selectionError}
        </p>
      ) : null}
      {files.length > 0 ? (
        <>
          {reorderable ? <p className={cn('text-sm', mutedText)}>{definition.accepts === 'image' ? t.orderHintImage : t.orderHint}</p> : null}
          <FileList files={files} reorderable={reorderable} thumbnails={definition.multiple && definition.accepts === 'pdf'} onRemove={onRemove} onMove={onMove} />
        </>
      ) : null}
      {signed ? (
        <p role="alert" className={warningBox}>
          {messages.wizard.warnings.signed}
        </p>
      ) : null}
      {files.length > 0 ? (
        <div className={actionBar}>
          <Button onClick={onNext} disabled={blocker !== null} aria-describedby={blockerText ? blockerId : undefined} className={focusRing}>
            {t.next}
          </Button>
          {blockerText ? (
            <p id={blockerId} className={cn('text-sm max-sm:order-first', mutedText)}>
              {blockerText}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
