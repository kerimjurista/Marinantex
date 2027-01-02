'use client';

import { cn } from "@/utils/cn";
import { Loader2 } from "lucide-react";
import { motion } from "framer-motion"; // Animasyon için (yoksa npm install framer-motion)

interface VotingProps {
  stats: { a: number; b: number; total: number };
  userVote: 'A' | 'B' | null;
  onVote: (side: 'A' | 'B') => void;
  isPending: boolean;
}

export default function DebateVotingButtons({ stats, userVote, onVote, isPending }: VotingProps) {
  // Yüzdeleri hesapla (0'a bölme hatasını önle)
  const total = stats.a + stats.b;
  const percentA = total > 0 ? Math.round((stats.a / total) * 100) : 0;
  const percentB = total > 0 ? Math.round((stats.b / total) * 100) : 0;

  // Oy verilip verilmediğini kontrol et
  const hasVoted = !!userVote;

  return (
    <div className="flex gap-3 w-full mt-4 mb-6">
      
      {/* --- A TARAFI (KATILIYORUM) BUTONU --- */}
      <button
        onClick={() => onVote('A')}
        disabled={isPending}
        className={cn(
          "relative flex-1 h-12 rounded-xl overflow-hidden transition-all duration-300 group",
          // Temel stil (Border ve Renkler)
          hasVoted 
            ? "border-[color-mix(in_srgb,var(--success)_35%,var(--surface))] bg-[color-mix(in_srgb,var(--success)_8%,var(--surface))]" // Oy verildikten sonra zemin
            : "border-2 border-[color-mix(in_srgb,var(--success)_35%,var(--surface))] bg-[var(--surface)] hover:border-[color-mix(in_srgb,var(--success)_35%,var(--surface))] hover:bg-[color-mix(in_srgb,var(--success)_8%,var(--surface))]" // Oy vermeden önce
        )}
      >
        {/* DOLULUK ÇUBUĞU (PROGRESS BAR) - Sadece oy verildiyse görünür */}
        {hasVoted && (
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${percentA}%` }}
            transition={{ duration: 1, ease: "easeOut" }}
            className="absolute top-0 left-0 h-full bg-[var(--success)] border-r border-[color-mix(in_srgb,var(--success)_35%,var(--surface))]"
          />
        )}

        {/* METİN VE YÜZDE */}
        <div className="relative z-10 flex items-center justify-center w-full h-full gap-2">
            {isPending && userVote === 'A' ? (
                <Loader2 className="w-5 h-5 animate-spin text-[var(--success)]" />
            ) : (
                <span className={cn(
                    "font-bold uppercase tracking-wide transition-all",
                    hasVoted ? "text-[var(--success)] text-sm" : "text-[var(--success)] text-base"
                )}>
                    KATILIYORUM
                    {/* Yüzde, sadece oy verildikten sonra belirir */}
                    {hasVoted && <span className="ml-1 opacity-100">({percentA}%)</span>}
                </span>
            )}
        </div>
      </button>


      {/* --- B TARAFI (KATILMIYORUM) BUTONU --- */}
      <button
        onClick={() => onVote('B')}
        disabled={isPending}
        className={cn(
          "relative flex-1 h-12 rounded-xl overflow-hidden transition-all duration-300 group",
          hasVoted 
            ? "border-[color-mix(in_srgb,var(--error)_35%,var(--surface))] bg-[color-mix(in_srgb,var(--error)_8%,var(--surface))]" 
            : "border-2 border-[color-mix(in_srgb,var(--error)_35%,var(--surface))] bg-[var(--surface)] hover:border-[color-mix(in_srgb,var(--error)_35%,var(--surface))] hover:bg-[color-mix(in_srgb,var(--error)_8%,var(--surface))]"
        )}
      >
        {/* DOLULUK ÇUBUĞU */}
        {hasVoted && (
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${percentB}%` }}
            transition={{ duration: 1, ease: "easeOut" }}
            className="absolute top-0 left-0 h-full bg-[var(--error)] border-r border-[color-mix(in_srgb,var(--error)_35%,var(--surface))]"
          />
        )}

        {/* METİN */}
        <div className="relative z-10 flex items-center justify-center w-full h-full gap-2">
            {isPending && userVote === 'B' ? (
                <Loader2 className="w-5 h-5 animate-spin text-[var(--error)]" />
            ) : (
                <span className={cn(
                    "font-bold uppercase tracking-wide transition-all",
                    hasVoted ? "text-[var(--error)] text-sm" : "text-[var(--error)] text-base"
                )}>
                    KATILMIYORUM
                    {hasVoted && <span className="ml-1 opacity-100">({percentB}%)</span>}
                </span>
            )}
        </div>
      </button>

    </div>
  );
}