'use client';

import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import type { AssistantTaskFormPayload } from '@/types/assistant';

const schema = z.object({
  title: z.string().min(2).max(220),
  description: z.string().max(1200).optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']),
  dueDate: z.string().optional(),
  dueTime: z.string().optional(),
});

type Values = z.infer<typeof schema>;

interface AssistantInlineTaskFormProps {
  disabled?: boolean;
  onSubmit: (payload: AssistantTaskFormPayload) => void;
}

function buildDueAtIso(dueDate?: string, dueTime?: string) {
  if (!dueDate) {
    return undefined;
  }

  const timePart = dueTime && /^\d{2}:\d{2}$/.test(dueTime) ? dueTime : '09:00';
  const composed = new Date(`${dueDate}T${timePart}:00`);
  if (Number.isNaN(composed.getTime())) {
    return undefined;
  }
  return composed.toISOString();
}

export function AssistantInlineTaskForm({ disabled, onSubmit }: AssistantInlineTaskFormProps) {
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      title: '',
      description: '',
      priority: 'MEDIUM',
      dueDate: '',
      dueTime: '',
    },
  });

  const submit = form.handleSubmit((values) => {
    const dueAt = buildDueAtIso(values.dueDate, values.dueTime);
    onSubmit({
      title: values.title.trim(),
      description: values.description?.trim() || undefined,
      priority: values.priority,
      dueAt,
    });
    form.reset({
      title: '',
      description: '',
      priority: values.priority,
      dueDate: '',
      dueTime: '',
    });
  });

  return (
    <form
      onSubmit={submit}
      className="mx-3 mt-2 rounded-xl border border-[var(--main-border,var(--border))] bg-[color-mix(in_srgb,var(--main-surface-1,var(--surface)),white_10%)] p-2"
    >
      <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--main-muted,var(--secondary))]">Mini görev formu</p>
      <div className="grid grid-cols-2 gap-2">
        <input
          {...form.register('title')}
          placeholder="Görev başlığı"
          disabled={disabled}
          className="col-span-2 h-8 rounded-lg border border-[var(--main-border,var(--border))] bg-transparent px-2 text-xs"
        />
        <input
          {...form.register('dueDate')}
          type="date"
          disabled={disabled}
          className="h-8 rounded-lg border border-[var(--main-border,var(--border))] bg-transparent px-2 text-xs"
        />
        <input
          {...form.register('dueTime')}
          type="time"
          disabled={disabled}
          className="h-8 rounded-lg border border-[var(--main-border,var(--border))] bg-transparent px-2 text-xs"
        />
        <select
          {...form.register('priority')}
          disabled={disabled}
          className="h-8 rounded-lg border border-[var(--main-border,var(--border))] bg-transparent px-2 text-xs"
        >
          <option value="LOW">Düşük</option>
          <option value="MEDIUM">Orta</option>
          <option value="HIGH">Yüksek</option>
          <option value="URGENT">Acil</option>
        </select>
        <button
          type="submit"
          disabled={disabled}
          className="h-8 rounded-lg border border-[color-mix(in_srgb,var(--primary),white_35%)] bg-[color-mix(in_srgb,var(--primary),white_86%)] px-2 text-xs font-semibold text-[var(--primary)] disabled:opacity-60"
        >
          Görevi Hazırla
        </button>
        <textarea
          {...form.register('description')}
          disabled={disabled}
          placeholder="Açıklama (opsiyonel)"
          rows={2}
          className="col-span-2 min-h-14 rounded-lg border border-[var(--main-border,var(--border))] bg-transparent px-2 py-1.5 text-xs"
        />
      </div>
    </form>
  );
}
