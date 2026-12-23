'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import { ArrowLeft, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { applyDeviceLimits } from '../hooks/device';
import { describeError, isTemporary } from '../hooks/errors';
import { useDocumentLink, useSourceDocument } from '../hooks/use-document-source';
import { useWizard } from '../hooks/use-wizard';
import { hasSignedFile, selectionBlocker, type WizardStep } from '../hooks/wizard-machine';
import { messages } from '../messages';
import type { ToolDefinition } from '../registry';
import type { ToolModule } from '../tools/types';
import { ConfigureStep } from './configure-step';
import { PrivacyNote } from './privacy-note';
import { ProcessStep } from './process-step';
import { ResultStep } from './result-step';
import { SelectStep } from './select-step';
import { errorBox, focusRing, iconTile, infoBox, mutedText, onPrimary, panel } from './styles';

const t = messages.wizard;

function stepIndex(step: WizardStep): number {
  if (step === 'idle' || step === 'selecting') return 0;
  if (step === 'configuring') return 1;
  if (step === 'processing') return 2;
  return 3;
}

function Stepper({ current }: { current: number }) {
  return (
    <ol aria-label={t.stepsLabel} className="grid grid-cols-4 gap-1 sm:gap-2">
      {t.steps.map((name, index) => {
        const done = index < current;
        const active = index === current;
        return (
          <li key={name} aria-current={active ? 'step' : undefined} className="flex min-w-0 flex-col items-center gap-1 text-center sm:flex-row sm:gap-2 sm:text-left">
            <span
              className={cn(
                'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold',
                active && 'border-[var(--primary)] bg-[var(--primary)]', active && onPrimary,
                done && 'border-[var(--primary)] text-[var(--primary)]',
                !active && !done && 'border-[var(--main-border,var(--border))]',
              )}
              aria-hidden
            >
              {done ? <Check className="h-4 w-4" /> : index + 1}
            </span>
            <span className={cn('truncate text-xs sm:text-sm', active ? 'font-semibold' : mutedText)}>
              {name}
              {done ? <span className="sr-only"> {t.stepDone}</span> : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function WizardShell<O>({ definition, tool }: { definition: ToolDefinition; tool: ToolModule<O> }) {
  // Kabuk yalnızca tarayıcıda çizilir; sınırlar dosya seçilmeden ÖNCE belli olur.
  const [device] = useState(applyDeviceLimits);
  const wizard = useWizard(definition, tool);
  const { state, ready } = wizard;
  const link = useDocumentLink();
  // Belge tek dosyalık araçta doğrudan 2. adımı açar; araç daha fazla dosya istiyorsa ya da belge kullanılamıyorsa seçim adımında kalır.
  const incoming = useSourceDocument(link.source, async (file) => {
    await wizard.addFiles([file]);
    wizard.configure();
  });
  const waiting = incoming.state.status !== 'none';
  const current = stepIndex(state.step);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const mounted = useRef(false);
  const lastMilestone = useRef(-1);
  const [announcement, setAnnouncement] = useState('');
  const issueId = useId();
  const Icon = definition.icon;
  const Options = tool.Options;

  // Adım değişince kart ekranın üstüne gelir, odak yeni adımın başlığına gider (klavye ve ekran okuyucu kullanıcıları için).
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    headingRef.current?.focus({ preventScroll: true });
    sectionRef.current?.scrollIntoView({ block: 'start' });
  }, [current, state.step]);

  // İlerleme her %25'te bir duyurulur; her yüzdeyi okumak ekran okuyucuyu boğar.
  useEffect(() => {
    if (state.step !== 'processing') {
      // Başlık zaten odakta olduğu için bitiş ve iptal ayrıca duyurulur (hata role="alert" ile okunur).
      if (state.step === 'done') setAnnouncement(t.result.ready);
      else if (state.cancelled) setAnnouncement(t.configure.cancelled);
      lastMilestone.current = -1;
      return;
    }
    const milestone = Math.floor(state.progress / 25) * 25;
    if (milestone !== lastMilestone.current) {
      lastMilestone.current = milestone;
      setAnnouncement(t.process.announce(milestone));
    }
  }, [state.step, state.progress, state.cancelled]);

  const onFiles = useCallback(
    (files: File[]) => {
      if (files.length === 0) return;
      setAnnouncement(t.select.added(files.length));
      void wizard.addFiles(files);
    },
    [wizard],
  );

  const handles = useMemo(() => new Map(state.files.map((file) => [file.id, file.file])), [state.files]);
  const signed = hasSignedFile(state.files);
  const issue = state.step === 'configuring' ? tool.validate(state.options, ready) : null;
  const highlight = state.step === 'configuring' && tool.highlightPages ? tool.highlightPages(state.options, ready) : null;
  const firstPageCount = ready[0]?.info.pageCount ?? null;
  const recovered = tool.recovery && state.error?.code === tool.recovery.code ? tool.recovery.apply(state.options) : null;
  // Parola gibi bir kez kullanılan girdi silindiyse aynı ayarlarla denenemez; kullanıcı ayarlara döner.
  const canRepeat = state.step === 'error' && isTemporary(state.error) && tool.validate(state.options, ready) === null;
  const heading = incoming.state.status === 'failed' ? t.source.heading : state.step === 'error' ? t.error.heading : t.stepStatus(current + 1, t.steps.length, t.steps[current]);

  return (
    // Koyu temada ana renk açık mavidir; üstündeki beyaz yazı okunmaz, yüzey rengi okunur.
    <div className="space-y-5 [&_.text-white:not(:disabled)]:!text-[var(--surface)]">
      <div className="space-y-3">
        <Link href={`/tools/arac-sihirbazi${link.query}` as Route} className={cn('inline-flex min-h-[44px] items-center gap-1 text-sm underline-offset-2 hover:underline', mutedText, focusRing)}>
          <ArrowLeft className="h-4 w-4" aria-hidden />
          {t.back}
        </Link>
        <div className="flex items-start gap-3">
          <span className={cn(iconTile, 'h-11 w-11')}>
            <Icon className="h-6 w-6" aria-hidden />
          </span>
          <div className="min-w-0">
            <h1 className="text-xl font-semibold tracking-[-0.01em] sm:text-2xl">{definition.name}</h1>
            <p className={cn('text-sm', mutedText)}>{definition.description}</p>
          </div>
        </div>
      </div>

      <Stepper current={current} />

      <section ref={sectionRef} data-wizard-card className={cn(panel, 'scroll-mt-20')} aria-labelledby={`${issueId}-adim`}>
        <h2 id={`${issueId}-adim`} ref={headingRef} tabIndex={-1} className="mb-4 text-base font-semibold focus:outline-none">
          {heading}
        </h2>

        {incoming.state.status === 'loading' ? (
          <div className="space-y-3">
            <p role="status" className={cn('text-sm', mutedText)}>
              {t.source.loading}
            </p>
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-10 w-1/3" />
          </div>
        ) : null}

        {incoming.state.status === 'failed' ? (
          <div className="space-y-4">
            <p role="alert" className={errorBox}>
              {describeError(incoming.state.error)}
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              {incoming.retry ? <Button onClick={incoming.retry}>{t.source.retry}</Button> : null}
              <Button variant="outline" onClick={incoming.dismiss}>
                {t.source.choose}
              </Button>
            </div>
          </div>
        ) : null}

        {!waiting && (state.step === 'idle' || state.step === 'selecting') ? (
          <SelectStep
            definition={definition}
            device={device}
            files={state.files}
            selectionError={state.selectionError ? describeError(state.selectionError) : null}
            blocker={selectionBlocker(state, wizard.config)}
            signed={signed}
            onFiles={onFiles}
            onRemove={(id) => {
              wizard.removeFile(id);
              setAnnouncement(t.select.removed);
            }}
            onMove={(id, to) => {
              wizard.moveFile(id, to);
              setAnnouncement(t.select.moved(to + 1));
            }}
            onNext={wizard.configure}
          />
        ) : null}

        {state.step === 'configuring' ? (
          <ConfigureStep
            definition={definition}
            files={ready}
            handles={handles}
            options={<Options options={state.options} onChange={wizard.setOptions} files={ready} issue={issue} issueId={issueId} />}
            issue={issue}
            issueId={issueId}
            signed={signed}
            consent={state.consent}
            cancelled={state.cancelled}
            highlight={highlight}
            ownPreview={tool.ownPreview}
            onConsent={wizard.setConsent}
            onBack={wizard.back}
            onStart={() => void wizard.start()}
          />
        ) : null}

        {state.step === 'processing' ? <ProcessStep progress={state.progress} onCancel={wizard.cancel} /> : null}

        {state.step === 'done' && state.result ? <ResultStep result={state.result} sourceCaseId={link.source && link.source !== 'invalid' ? link.source.caseId : null} onNew={wizard.reset} /> : null}

        {state.step === 'error' ? (
          <div className="space-y-4">
            <p role="alert" className={errorBox}>
              {describeError(state.error, { pageCount: firstPageCount })}
            </p>
            {tool.recovery && recovered ? (
              <div className={cn(infoBox, 'space-y-3')}>
                <p>{tool.recovery.hint}</p>
                <Button
                  onClick={() => {
                    wizard.back();
                    wizard.setOptions(recovered);
                  }}
                >
                  {tool.recovery.label}
                </Button>
              </div>
            ) : null}
            <div className="flex flex-col gap-2 sm:flex-row">
              {canRepeat ? <Button onClick={() => void wizard.start()}>{t.error.again}</Button> : null}
              <Button variant={recovered || canRepeat ? 'outline' : 'default'} onClick={wizard.back}>
                {t.error.retry}
              </Button>
              <Button variant="outline" onClick={wizard.reset}>
                {t.error.restart}
              </Button>
            </div>
          </div>
        ) : null}
      </section>

      <p className="sr-only" aria-live="polite" role="status">
        {announcement}
      </p>

      <PrivacyNote />
    </div>
  );
}
