'use client';

import { useState } from 'react';
import { AlertTriangle, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useFieldErrors } from '@/components/ui/field-errors';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { fetchPortalWithSessionRefresh } from '@/lib/portal/client-fetch';

interface ClientSummaryAssistantProps {
  caseId: string;
}

interface SummaryResult {
  requestId: string;
  summary: {
    bulletPoints: string[];
    keyFacts: string[];
    risks: string[];
    outcomeExplanation: string;
    confidenceScore: number;
    disclaimer: string;
  };
}

const REPORT_REASONS = [
  'Eksik bilgi',
  'Yanlış yorum',
  'Anlaşılması zor',
  'Risk bölümü yetersiz',
] as const;

export function ClientSummaryAssistant({ caseId }: ClientSummaryAssistantProps) {
  const [sourceText, setSourceText] = useState('');
  const [mode, setMode] = useState<'summary' | 'simplify'>('summary');
  const [result, setResult] = useState<SummaryResult | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const problems = useFieldErrors();

  const [showReportForm, setShowReportForm] = useState(false);
  const [reportReason, setReportReason] = useState<(typeof REPORT_REASONS)[number]>(REPORT_REASONS[0]);
  const [reportNote, setReportNote] = useState('');
  const [reportLoading, setReportLoading] = useState(false);

  async function generateSummary() {
    if (problems.check({ source: !sourceText.trim() && 'Özetlenecek metni girin.' })) {
      setStatus(null);
      return;
    }

    setIsLoading(true);
    setStatus(null);
    setResult(null);
    setShowReportForm(false);

    try {
      const response = await fetchPortalWithSessionRefresh('/api/portal/ai/summaries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          caseId,
          sourceText,
          mode,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        summary?: SummaryResult['summary'];
        requestId?: string;
      };

      if (!response.ok || !payload.summary || !payload.requestId) {
        problems.check({ source: payload.error ?? 'AI özet üretilemedi.' });
        return;
      }

      setResult({
        requestId: payload.requestId,
        summary: payload.summary,
      });
      setStatus('Özet başarıyla oluşturuldu.');
    } catch {
      setStatus('Özet üretimi sırasında bir hata oluştu.');
    } finally {
      setIsLoading(false);
    }
  }

  async function reportIncorrectSummary() {
    if (!result?.requestId) {
      return;
    }

    setReportLoading(true);
    setStatus(null);

    try {
      const response = await fetchPortalWithSessionRefresh(
        `/api/portal/ai/requests/${result.requestId}/report-incorrect`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            reason: reportReason,
            note: reportNote.trim() || undefined,
          }),
        },
      );

      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        problems.check({ note: payload.error ?? 'Geri bildirim gönderilemedi.' });
        return;
      }

      setShowReportForm(false);
      setReportNote('');
      setStatus('Geri bildiriminiz alındı, teşekkür ederiz.');
    } catch {
      setStatus('Geri bildirim gönderimi sırasında hata oluştu.');
    } finally {
      setReportLoading(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Sparkles className="h-4 w-4 text-orange-500" />
          AI Belge Özeti
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-xs text-slate-500">Dosya: {caseId}</p>

        <label className="space-y-1 text-sm">
          <span className="text-slate-600">Mod</span>
          <select
            className="w-full rounded-md border border-input bg-white px-3 py-2 text-sm"
            value={mode}
            onChange={(event) => setMode(event.target.value as 'summary' | 'simplify')}
          >
            <option value="summary">Belge Özeti</option>
            <option value="simplify">Sadeleştirilmiş Anlatım</option>
          </select>
        </label>

        <textarea
          aria-label="Özetlenecek belge metni"
          {...problems.field('source')}
          className="min-h-28 w-full rounded-md border border-input bg-white px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          placeholder="Özetlenecek belge metnini girin..."
          value={sourceText}
          onChange={(event) => setSourceText(event.target.value)}
        />
        {problems.message('source')}

        <Button variant="accent" onClick={generateSummary} disabled={isLoading}>
          {isLoading ? 'Özet Üretiliyor...' : 'AI Özeti Oluştur'}
        </Button>

        {result ? (
          <div className="space-y-3 rounded-md border border-border bg-slate-50 p-3 text-sm">
            <section>
              <p className="font-semibold text-slate-900">Özet Maddeleri</p>
              <ul className="mt-1 list-disc pl-5 text-slate-700">
                {result.summary.bulletPoints.map((item, index) => (
                  <li key={`${item}-${index}`}>{item}</li>
                ))}
              </ul>
            </section>

            <section>
              <p className="font-semibold text-slate-900">Temel Bulgular</p>
              <ul className="mt-1 list-disc pl-5 text-slate-700">
                {result.summary.keyFacts.map((item, index) => (
                  <li key={`${item}-${index}`}>{item}</li>
                ))}
              </ul>
            </section>

            <section>
              <p className="font-semibold text-slate-900">Riskler</p>
              <ul className="mt-1 list-disc pl-5 text-slate-700">
                {result.summary.risks.map((item, index) => (
                  <li key={`${item}-${index}`}>{item}</li>
                ))}
              </ul>
            </section>

            <section>
              <p className="font-semibold text-slate-900">Muhtemel Sonuç Açıklaması</p>
              <p className="mt-1 text-slate-700">{result.summary.outcomeExplanation}</p>
            </section>

            <p className="text-xs text-slate-600">
              Güven skoru: %{Math.round((result.summary.confidenceScore ?? 0) * 100)}
            </p>
            <p className="text-xs text-slate-500">{result.summary.disclaimer}</p>

            {!showReportForm ? (
              <Button type="button" variant="outline" size="sm" onClick={() => setShowReportForm(true)}>
                Özeti Hatalı Olarak Bildir
              </Button>
            ) : (
              <div className="space-y-2 rounded-md border border-orange-200 bg-orange-50 p-3">
                <p className="text-sm font-medium text-orange-800">Geri Bildirim</p>
                <select
                  aria-label="Bildirim nedeni"
                  className="w-full rounded-md border border-input bg-white px-3 py-2 text-sm"
                  value={reportReason}
                  onChange={(event) => setReportReason(event.target.value as (typeof REPORT_REASONS)[number])}
                >
                  {REPORT_REASONS.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
                <textarea
                  aria-label="Ek not"
                  {...problems.field('note')}
                  className="min-h-20 w-full rounded-md border border-input bg-white px-3 py-2 text-sm"
                  value={reportNote}
                  onChange={(event) => setReportNote(event.target.value)}
                  placeholder="İsterseniz ek not bırakın"
                />
                {problems.message('note')}
                <div className="flex gap-2">
                  <Button type="button" size="sm" onClick={reportIncorrectSummary} disabled={reportLoading}>
                    {reportLoading ? 'Gönderiliyor...' : 'Bildirimi Gönder'}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setShowReportForm(false)}
                    disabled={reportLoading}
                  >
                    Vazgeç
                  </Button>
                </div>
              </div>
            )}
          </div>
        ) : null}

        {status ? (
          <div role="status" className="inline-flex items-center gap-2 rounded-md border border-orange-300 bg-orange-50 px-3 py-2 text-sm text-orange-700">
            <AlertTriangle className="h-4 w-4" />
            {status}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
