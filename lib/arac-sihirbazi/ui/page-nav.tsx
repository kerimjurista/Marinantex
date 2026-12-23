import { useId } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { messages } from '../messages';
import { focusRing } from './styles';

const t = messages.options.stamp;

/** Büyük önizlemede sayfa değiştirme: önceki, sayfa listesi, sonraki. */
export function PageNav({ page, pageCount, onChange }: { page: number; pageCount: number; onChange: (page: number) => void }) {
  const id = useId();
  return (
    <div className="flex items-center gap-1">
      <Button variant="ghost" size="icon" aria-label={t.previousPage} disabled={page <= 1} onClick={() => onChange(page - 1)}>
        <ChevronLeft className="h-4 w-4" aria-hidden />
      </Button>
      <label htmlFor={id} className="sr-only">
        {t.page}
      </label>
      <select
        id={id}
        value={page}
        onChange={(event) => onChange(Number(event.target.value))}
        className={cn('min-h-[44px] rounded-[var(--radius-sm)] border border-[var(--main-border,var(--border))] bg-[var(--main-surface-3,var(--surface))] px-3 text-sm', focusRing)}
      >
        {Array.from({ length: pageCount }, (_, index) => (
          <option key={index} value={index + 1}>
            {t.pageOption(index + 1, pageCount)}
          </option>
        ))}
      </select>
      <Button variant="ghost" size="icon" aria-label={t.nextPage} disabled={page >= pageCount} onClick={() => onChange(page + 1)}>
        <ChevronRight className="h-4 w-4" aria-hidden />
      </Button>
    </div>
  );
}
