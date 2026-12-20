'use client';

import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { calculateMunzamDamage } from '@/lib/finance/munzam';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { LedgerEntry } from '@/types/finance';

function money(value: string | undefined) {
  if (!value || !/^-?\d+(?:\.\d+)?$/.test(value)) return '—';
  const [whole, fraction = ''] = value.split('.');
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + fraction.padEnd(2, '0');
}
interface CaseFinancePanelProps {
  caseId: string;
}

interface LedgerApiResponse {
  entries: LedgerEntry[];
}

async function fetchLedger(caseId: string): Promise<LedgerEntry[]> {
  const response = await fetch(`/api/finance/cases/${caseId}/ledger`, {
    method: 'GET',
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error('Finans defteri verisi alınamadı.');
  }

  const payload = (await response.json()) as LedgerApiResponse;
  return payload.entries;
}

export function CaseFinancePanel({ caseId }: CaseFinancePanelProps) {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['case-finance-ledger', caseId],
    queryFn: () => fetchLedger(caseId),
  });

  const munzam = useMemo(() => {
    return calculateMunzamDamage({
      principal: '100000',
      inflationRatePercent: '58',
      legalInterestRatePercent: '24',
      usdChangePercent: '32',
      goldChangePercent: '44',
    });
  }, []);

  const handleExportPdf = async () => {
    const reactPdf = await import('@react-pdf/renderer');

    reactPdf.Font.register({
      family: 'LexlieuSans',
      src: window.location.origin + '/fonts/LiberationSans-Regular.ttf',
    });
    const FinanceReportDocument = (
      <reactPdf.Document>
        <reactPdf.Page size="A4" style={{ padding: 36, fontFamily: 'LexlieuSans', fontSize: 12, lineHeight: 1.6 }}>
          <reactPdf.Text style={{ fontSize: 14, marginBottom: 12 }}>Örnek finans karşılaştırması</reactPdf.Text>
          <reactPdf.Text>
            Varsayımsal hesap · 100.000,00 TL · Enflasyon %58 · Faiz %24. Hukuki sonuç değildir.
          </reactPdf.Text>
          <reactPdf.Text>Örnek fark: {money(munzam.munzamDamage)} TL</reactPdf.Text>
          <reactPdf.Text>Enflasyon Bazlı: {money(munzam.inflationAdjusted)} TL</reactPdf.Text>
          <reactPdf.Text>Yasal Faiz Bazlı: {money(munzam.legalInterestAdjusted)} TL</reactPdf.Text>
        </reactPdf.Page>
      </reactPdf.Document>
    );

    const blob = await reactPdf.pdf(FinanceReportDocument).toBlob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `dosya-${caseId}-finans-raporu.pdf`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Örnek finans karşılaştırması</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-slate-700">
          <p>
            Örnek tutar 100.000,00 TL. Varsayımlar enflasyon %58, faiz %24, dolar %32 ve altın %44. Bu hesap dosya
            verilerine dayanmaz ve hukuki sonuç göstermez.
          </p>
          <p>Enflasyon Bazlı Artış: {money(munzam.inflationAdjusted)} TL</p>
          <p>Yasal Faiz Bazlı Artış: {money(munzam.legalInterestAdjusted)} TL</p>
          <p>Örnek fark: {money(munzam.munzamDamage)} TL</p>
          <p>USD Kıyas: {money(munzam.usdBenchmark)} TL</p>
          <p>Altın Kıyas: {money(munzam.goldBenchmark)} TL</p>
          <Button variant="outline" onClick={handleExportPdf}>
            PDF Raporu Oluştur
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Finans Defteri</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? <p className="text-sm text-slate-500">Defter yükleniyor...</p> : null}
          {isError ? <p className="text-sm text-orange-600">Defter verisi alınamadı.</p> : null}
          {data && data.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left">
                    <th className="px-2 py-2">Tarih</th>
                    <th className="px-2 py-2">Tür</th>
                    <th className="px-2 py-2">Kategori</th>
                    <th className="px-2 py-2">Tutar</th>
                  </tr>
                </thead>
                <tbody>
                  {data.map((entry) => (
                    <tr key={entry.id} className="border-b border-border">
                      <td className="px-2 py-2">{entry.transactionDate}</td>
                      <td className="px-2 py-2">{entry.type}</td>
                      <td className="px-2 py-2">{entry.category}</td>
                      <td className="px-2 py-2">
                        {money(entry.amount)} {entry.currency}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
