import * as React from 'react';
import { cn } from '@/lib/utils';

export type BadgeVariant =
  | 'blue'
  | 'orange'
  | 'muted'
  | 'outline'
  | 'success'
  | 'warning'
  | 'critical'
  | 'tier-1'
  | 'tier-2'
  | 'tier-3'
  | 'tier-4';

interface BadgeProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: BadgeVariant;
}

// Zemin ve yazı aynı temanın --surface ve --text renkleriyle karışır; dört temada da kontrast en az 4,5:1 kalır.
const variantClasses: Record<BadgeVariant, string> = {
  blue:
    'border border-[color-mix(in_srgb,var(--primary)_45%,var(--surface))] bg-[color-mix(in_srgb,var(--primary)_12%,var(--surface))] text-[color-mix(in_srgb,var(--primary)_50%,var(--text))]',
  orange:
    'border border-[color-mix(in_srgb,var(--warning)_45%,var(--surface))] bg-[color-mix(in_srgb,var(--warning)_12%,var(--surface))] text-[color-mix(in_srgb,var(--warning)_50%,var(--text))]',
  muted:
    'border border-[var(--main-border,var(--border))] bg-[color-mix(in_srgb,var(--border)_35%,var(--surface))] text-[color-mix(in_srgb,var(--secondary)_60%,var(--text))]',
  outline: 'border border-[var(--main-border,var(--border))] bg-[var(--surface)] text-[var(--text)]',
  success:
    'border border-[color-mix(in_srgb,var(--success)_45%,var(--surface))] bg-[color-mix(in_srgb,var(--success)_12%,var(--surface))] text-[color-mix(in_srgb,var(--success)_50%,var(--text))]',
  warning:
    'border border-[color-mix(in_srgb,var(--warning)_45%,var(--surface))] bg-[color-mix(in_srgb,var(--warning)_12%,var(--surface))] text-[color-mix(in_srgb,var(--warning)_50%,var(--text))]',
  critical:
    'border border-[color-mix(in_srgb,var(--error)_45%,var(--surface))] bg-[color-mix(in_srgb,var(--error)_12%,var(--surface))] text-[color-mix(in_srgb,var(--error)_50%,var(--text))]',
  'tier-1':
    'border border-[color-mix(in_srgb,var(--success)_45%,var(--surface))] bg-[color-mix(in_srgb,var(--success)_12%,var(--surface))] text-[color-mix(in_srgb,var(--success)_50%,var(--text))]',
  'tier-2':
    'border border-[color-mix(in_srgb,var(--primary)_45%,var(--surface))] bg-[color-mix(in_srgb,var(--primary)_12%,var(--surface))] text-[color-mix(in_srgb,var(--primary)_50%,var(--text))]',
  'tier-3':
    'border border-[color-mix(in_srgb,var(--accent)_45%,var(--surface))] bg-[color-mix(in_srgb,var(--accent)_12%,var(--surface))] text-[color-mix(in_srgb,var(--accent)_50%,var(--text))]',
  'tier-4':
    'border border-[color-mix(in_srgb,var(--warning)_45%,var(--surface))] bg-[color-mix(in_srgb,var(--warning)_12%,var(--surface))] text-[color-mix(in_srgb,var(--warning)_50%,var(--text))]',
};

export function Badge({ className, variant = 'muted', ...props }: BadgeProps) {
  return (
    <div
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-[0.01em]',
        variantClasses[variant],
        className,
      )}
      {...props}
    />
  );
}
