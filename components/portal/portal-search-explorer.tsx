'use client';

import Link from 'next/link';
import type { Route } from 'next';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useFieldErrors } from '@/components/ui/field-errors';
import { Input } from '@/components/ui/input';
import { fetchPortalWithSessionRefresh } from '@/lib/portal/client-fetch';

interface SearchCaseItem {
  id: string;
  title: string;
  status: string;
  updatedAt: string;
}

interface SearchDocumentItem {
  id: string;
  caseId: string;
  caseTitle: string;
  fileName: string;
  mimeType: string;
  createdAt: string;
}

interface SearchMessageItem {
  id: string;
  caseId: string;
  caseTitle: string;
  snippet: string;
  createdAt: string;
}

interface PortalSearchPayload {
  query: string;
  cases: SearchCaseItem[];
  documents: SearchDocumentItem[];
  messages: SearchMessageItem[];
}

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return date.toLocaleString('tr-TR');
}

export function PortalSearchExplorer() {
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  const problems = useFieldErrors();

  const searchQuery = useQuery({
    queryKey: ['portal', 'search', query],
    enabled: query.trim().length >= 2,
    queryFn: async () => {
      const params = new URLSearchParams({ q: query.trim(), limit: '20' });
      const response = await fetchPortalWithSessionRefresh(`/api/portal/search?${params.toString()}`, {
        cache: 'no-store',
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(payload.error ?? 'Arama sonucu alınamadı.');
      }
      return (await response.json()) as PortalSearchPayload;
    },
  });

  const result = useMemo(() => searchQuery.data, [searchQuery.data]);

  function submit() {
    const trimmed = input.trim();
    if (problems.check({ q: trimmed.length < 2 && 'Arama için en az 2 karakter girin.' })) return;
    setQuery(trimmed);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Portal Arama</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            aria-label="Dosya, belge veya mesaj ara"
            {...problems.field('q')}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder="Dosya, belge veya mesaj ara"
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                submit();
              }
            }}
          />
          <Button type="button" onClick={submit}>
            Ara
          </Button>
        </div>
        {problems.message('q')}

        {query.trim().length < 2 ? <p className="text-sm text-slate-500">Arama için en az 2 karakter girin.</p> : null}
        {searchQuery.isLoading ? <p className="text-sm text-slate-500">Arama yapılıyor...</p> : null}
        {searchQuery.isError ? (
          <p role="alert" className="text-sm text-orange-700">
            {searchQuery.error instanceof Error ? searchQuery.error.message : 'Arama sonucu alınamadı.'}
          </p>
        ) : null}

        {!searchQuery.isLoading && !searchQuery.isError && result ? (
          <div className="space-y-4">
            <section className="space-y-2">
              <h3 className="text-sm font-semibold text-slate-900">Dosyalar ({result.cases.length})</h3>
              {result.cases.length === 0 ? (
                <p className="text-sm text-slate-600">Eşleşen dosya bulunamadı.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {result.cases.map((item) => (
                    <li key={item.id} className="rounded-md border border-border p-3">
                      <Link href={`/portal/cases/${item.id}` as Route} className="font-medium text-blue-700 hover:underline">
                        {item.title}
                      </Link>
                      <p className="mt-1 text-xs text-slate-500">Durum: {item.status} • {formatDate(item.updatedAt)}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="space-y-2">
              <h3 className="text-sm font-semibold text-slate-900">Belgeler ({result.documents.length})</h3>
              {result.documents.length === 0 ? (
                <p className="text-sm text-slate-600">Eşleşen belge bulunamadı.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {result.documents.map((item) => (
                    <li key={item.id} className="rounded-md border border-border p-3">
                      <p className="font-medium text-slate-900">{item.fileName}</p>
                      <p className="mt-1 text-xs text-slate-500">{item.caseTitle} • {item.mimeType} • {formatDate(item.createdAt)}</p>
                      <Link href={`/portal/cases/${item.caseId}` as Route} className="mt-1 inline-block text-xs text-blue-700 hover:underline">
                        Dosyayı Aç
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="space-y-2">
              <h3 className="text-sm font-semibold text-slate-900">Mesajlar ({result.messages.length})</h3>
              {result.messages.length === 0 ? (
                <p className="text-sm text-slate-600">Eşleşen mesaj bulunamadı.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {result.messages.map((item) => (
                    <li key={item.id} className="rounded-md border border-border p-3">
                      <p className="text-slate-900">{item.snippet}</p>
                      <p className="mt-1 text-xs text-slate-500">{item.caseTitle} • {formatDate(item.createdAt)}</p>
                      <Link href={`/portal/cases/${item.caseId}` as Route} className="mt-1 inline-block text-xs text-blue-700 hover:underline">
                        Mesajı Gör
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
