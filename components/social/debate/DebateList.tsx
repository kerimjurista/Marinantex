'use client';

import { useCallback, useEffect, useState } from "react";
import { Loader2, AlertCircle, RefreshCw } from "lucide-react";
import { getDebateFeed, type Debate } from "@/app/actions/debate";
import DebateCard from "./DebateCard";
import { Button } from "@/components/ui/button";

export default function DebateList({ search = '' }: { search?: string }) {
  const [debates, setDebates] = useState<Debate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchDebates = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
        const data = await getDebateFeed(0, 20, search); // İlk 20 taneyi getir
        setDebates(data);
    } catch (err) {
        console.error(err);
        setError("Münazaralar yüklenirken bir hata oluştu.");
    } finally {
        setLoading(false);
    }
  }, [search]);

  // Bileşen yüklendiğinde veriyi çek
  useEffect(() => {
    fetchDebates();
  }, [fetchDebates]);

  if (loading) {
    return (
        <div className="flex flex-col items-center justify-center py-20 space-y-4">
            <Loader2 className="w-10 h-10 text-[var(--secondary)] animate-spin" />
            <p className="text-[var(--secondary)] text-sm animate-pulse">Arena hazırlanıyor...</p>
        </div>
    );
  }

  if (error) {
    return (
        <div className="text-center py-10 bg-[color-mix(in_srgb,var(--error)_8%,var(--surface))] rounded-xl border border-[color-mix(in_srgb,var(--error)_35%,var(--surface))]">
            <AlertCircle className="w-10 h-10 text-[var(--error)] mx-auto mb-3" />
            <p className="text-[var(--error)] font-medium mb-4">{error}</p>
            <Button onClick={fetchDebates} variant="outline" className="border-[color-mix(in_srgb,var(--error)_35%,var(--surface))] text-[var(--error)] hover:bg-[color-mix(in_srgb,var(--error)_8%,var(--surface))]">
                <RefreshCw size={16} className="mr-2" /> Tekrar Dene
            </Button>
        </div>
    );
  }

  if (debates.length === 0) {
      return (
        <div className="text-center py-16 px-4">
            <div className="bg-[color-mix(in_srgb,var(--text)_4%,var(--surface))] w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4">
                <AlertCircle className="text-[var(--secondary)]" size={32} />
            </div>
            <h3 className="text-[var(--text)] font-bold text-lg">{search ? 'Sonuç bulunamadı' : 'Henüz münazara yok'}</h3>
            <p className="text-[var(--secondary)] text-sm max-w-xs mx-auto mt-2">
                {search ? `"${search}" için münazara yok.` : 'İlk münazarayı sen başlatabilirsin.'}
            </p>
        </div>
      );
  }

  return (
    <div className="space-y-6">
      {debates.map((debate) => (
         <DebateCard key={debate.id} debate={debate} />
      ))}
      
      <div className="text-center pt-6 pb-10">
          <p className="text-xs text-[var(--secondary)] font-medium">Şimdilik bu kadar.</p>
      </div>
    </div>
  );
}