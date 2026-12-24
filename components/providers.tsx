'use client';

import { QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { createQueryClient } from '@/lib/query-client';
import { PersonalizationProvider } from '@/components/personalization/provider';
import { ThemeSettingsProvider } from '@/components/theme/theme-settings-provider';

interface ProvidersProps {
  children: ReactNode;
}

export function Providers({ children }: ProvidersProps) {
  const [queryClient] = useState(createQueryClient);

  return (
    <ThemeSettingsProvider>
      <PersonalizationProvider>
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </PersonalizationProvider>
    </ThemeSettingsProvider>
  );
}