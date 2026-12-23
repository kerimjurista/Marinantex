import * as React from 'react';
import { cn } from '@/lib/utils';

type ButtonVariant = 'default' | 'accent' | 'outline' | 'ghost' | 'destructive' | 'glass';
type ButtonSize = 'default' | 'sm' | 'lg' | 'icon';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const TURKISH_BUTTON_TEXT_RULES: ReadonlyArray<readonly [RegExp, string]> = [
  [/Paylaşılıyor/g, 'Paylaşılıyor'],
  [/Paylaşılan/g, 'Paylaşılan'],
  [/Paylaşım/g, 'Paylaşım'],
  [/\bPaylas\b/g, 'Paylaş'],
  [/Gönderiliyor/g, 'Gönderiliyor'],
  [/Gönderimi/g, 'Gönderimi'],
  [/\bGonder\b/g, 'Gönder'],
  [/Yükleniyor/g, 'Yükleniyor'],
  [/Yüklenen/g, 'Yüklenen'],
  [/Yükleme/g, 'Yükleme'],
  [/\bYukle\b/g, 'Yükle'],
  [/Görünüm/g, 'Görünüm'],
  [/Görünümü/g, 'Görünümü'],
  [/Görsel/g, 'Görsel'],
  [/Düzenleme/g, 'Düzenleme'],
  [/Düzenlemeyi/g, 'Düzenlemeyi'],
  [/\bDuzenle\b/g, 'Düzenle'],
  [/\bDuzen\b/g, 'Düzen'],
  [/İçindekiler/g, 'İçindekiler'],
  [/Başvurular/g, 'Başvurular'],
  [/Açıklama/g, 'Açıklama'],
  [/Önizleme/g, 'Önizleme'],
  [/\bOnizle\b/g, 'Önizle'],
  [/Öneriler/g, 'Öneriler'],
  [/\bOneri\b/g, 'Öneri'],
  [/Yakınlaştırma/g, 'Yakınlaştırma'],
  [/\bYakinlastir\b/g, 'Yakınlaştır'],
  [/\bUzaklastir\b/g, 'Uzaklaştır'],
  [/\bKucult\b/g, 'Küçült'],
  [/\bBuyut\b/g, 'Büyüt'],
  [/Sözcük/g, 'Sözcük'],
  [/Seçili/g, 'Seçili'],
  [/Seçim/g, 'Seçim'],
  [/\bSec\b/g, 'Seç'],
  [/\bDegistir\b/g, 'Değiştir'],
  [/Numaralı/g, 'Numaralı'],
  [/\bAlinti\b/g, 'Alıntı'],
];

function normalizeTurkishButtonText(input: string): string {
  return TURKISH_BUTTON_TEXT_RULES.reduce(
    (value, [pattern, replacement]) => value.replace(pattern, replacement),
    input,
  );
}

function normalizeButtonChildren(node: React.ReactNode): React.ReactNode {
  if (typeof node === 'string') {
    return normalizeTurkishButtonText(node);
  }
  if (Array.isArray(node)) {
    return node.map((item) => normalizeButtonChildren(item));
  }
  return node;
}

const variantClasses: Record<ButtonVariant, string> = {
  default:
    'border border-transparent bg-[linear-gradient(140deg,color-mix(in_srgb,var(--primary),white_8%),var(--primary))] text-[var(--on-primary,#fff)] shadow-[var(--shadow-elev-1)] hover:-translate-y-px hover:brightness-110 hover:shadow-[var(--shadow-elev-2)] active:translate-y-0 active:brightness-105',
  accent:
    'border border-transparent bg-[linear-gradient(140deg,color-mix(in_srgb,var(--accent),white_12%),var(--accent))] text-[var(--on-primary,#fff)] shadow-[var(--shadow-elev-1)] hover:-translate-y-px hover:brightness-110 hover:shadow-[var(--shadow-elev-2)] active:translate-y-0 active:brightness-105',
  outline:
    'border border-[var(--main-border,var(--border))] bg-[color-mix(in_srgb,var(--main-surface-3,var(--surface)),transparent_6%)] text-[var(--main-text,var(--text))] shadow-[var(--shadow-elev-0)] hover:border-[color-mix(in_srgb,var(--primary),var(--main-border,var(--border))_56%)] hover:bg-[color-mix(in_srgb,var(--main-surface-2,var(--surface)),var(--primary)_8%)]',
  ghost:
    'border border-transparent bg-transparent text-[var(--main-text,var(--text))] hover:bg-[color-mix(in_srgb,var(--main-surface-2,var(--surface)),var(--primary)_10%)]',
  destructive:
    'border border-transparent bg-[linear-gradient(140deg,color-mix(in_srgb,var(--error),white_8%),var(--error))] text-white shadow-[var(--shadow-elev-1)] hover:-translate-y-px hover:brightness-110 hover:shadow-[var(--shadow-elev-2)] active:translate-y-0 active:brightness-105',
  glass:
    'border border-[var(--main-border,var(--border))] bg-[color-mix(in_srgb,var(--main-surface-2,var(--surface)),transparent_4%)] text-[var(--main-text,var(--text))] shadow-[var(--shadow-elev-1)] backdrop-blur-[var(--blur-light)] hover:border-[color-mix(in_srgb,var(--primary),var(--main-border,var(--border))_50%)] hover:bg-[color-mix(in_srgb,var(--main-surface-2,var(--surface)),var(--primary)_6%)]',
};

const sizeClasses: Record<ButtonSize, string> = {
  default: 'min-h-[44px] px-5 py-2.5',
  sm: 'min-h-[36px] rounded-[var(--radius-xs)] px-3 py-1.5 text-xs',
  lg: 'min-h-[52px] rounded-[var(--radius-md)] px-8 py-3 text-base',
  icon: 'min-h-[44px] min-w-[44px] p-0',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'default', size = 'default', type = 'button', children, title, 'aria-label': ariaLabel, ...props }, ref) => {
    const normalizedTitle = typeof title === 'string' ? normalizeTurkishButtonText(title) : title;
    const normalizedAriaLabel =
      typeof ariaLabel === 'string' ? normalizeTurkishButtonText(ariaLabel) : ariaLabel;
    const normalizedChildren = normalizeButtonChildren(children);

    return (
      <button
        ref={ref}
        type={type}
        title={normalizedTitle}
        aria-label={normalizedAriaLabel}
        className={cn(
          'ui-button inline-flex select-none items-center justify-center gap-2 rounded-[var(--radius-sm)] text-sm font-semibold tracking-[0.01em]',
          'transition-all duration-200',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring,var(--primary))] focus-visible:ring-offset-2 focus-visible:ring-offset-transparent',
          'disabled:pointer-events-none',
          variantClasses[variant],
          sizeClasses[size],
          className,
        )}
        {...props}
      >
        {normalizedChildren}
      </button>
    );
  },
);

Button.displayName = 'Button';
