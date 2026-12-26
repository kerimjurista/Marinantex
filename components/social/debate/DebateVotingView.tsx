'use client';

import { motion } from "framer-motion";
import { Scale, CheckCircle2, XCircle, ArrowRightLeft } from "lucide-react";

interface Props {
  topic: string; // Passed but often rendered in parent, kept for flexibility
  optionA: string;
  optionB: string;
  onVote: (choice: 'A' | 'B') => void;
  isVoting: boolean;
}

export default function DebateVotingView({ optionA, optionB, onVote, isVoting }: Props) {
  return (
    <div className="flex flex-col items-center justify-center py-6 md:py-10 animate-in fade-in zoom-in-95 duration-500">
      
      {/* Icon */}
      <div className="bg-[var(--surface)] p-4 rounded-full mb-6 shadow-sm border border-[var(--border)] relative">
        <Scale size={32} className="text-[var(--secondary)]" />
        <div className="absolute -top-1 -right-1 bg-[var(--primary)] rounded-full p-1 border-2 border-[var(--border)]">
             <ArrowRightLeft size={12} className="text-[var(--on-primary,#fff)]" />
        </div>
      </div>
      
      <p className="text-[var(--secondary)] mb-8 font-medium text-center max-w-md text-sm">
        Sonuçları görmek, yorumları okumak ve tartışmaya katılmak için tarafını seç.
      </p>

      {/* Buttons */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 w-full max-w-2xl">
        
        {/* Option A */}
        <motion.button
          whileHover={{ scale: 1.01, y: -2 }}
          whileTap={{ scale: 0.98 }}
          onClick={() => onVote('A')}
          disabled={isVoting}
          className="group relative overflow-hidden bg-[var(--surface)] border-2 border-[var(--border)] hover:border-[color-mix(in_srgb,var(--success)_35%,var(--surface))] rounded-2xl p-6 text-left transition-all shadow-sm hover:shadow-sm "
        >
          <div className="flex items-center justify-between mb-3">
            <span className="font-semibold text-[var(--success)] text-xs tracking-widest bg-[color-mix(in_srgb,var(--success)_8%,var(--surface))] px-2 py-1 rounded">A SEÇENEĞİ</span>
            <CheckCircle2 size={20} className="text-[var(--secondary)] group-hover:text-[var(--success)] transition-colors" />
          </div>
          <h3 className="text-lg font-bold text-[var(--text)] group-hover:text-[var(--success)] transition-colors">
            {optionA}
          </h3>
        </motion.button>

        {/* Option B */}
        <motion.button
          whileHover={{ scale: 1.01, y: -2 }}
          whileTap={{ scale: 0.98 }}
          onClick={() => onVote('B')}
          disabled={isVoting}
          className="group relative overflow-hidden bg-[var(--surface)] border-2 border-[var(--border)] hover:border-[color-mix(in_srgb,var(--error)_35%,var(--surface))] rounded-2xl p-6 text-left transition-all shadow-sm hover:shadow-sm "
        >
          <div className="flex items-center justify-between mb-3">
            <span className="font-semibold text-[var(--error)] text-xs tracking-widest bg-[color-mix(in_srgb,var(--error)_8%,var(--surface))] px-2 py-1 rounded">B SEÇENEĞİ</span>
            <XCircle size={20} className="text-[var(--secondary)] group-hover:text-[var(--error)] transition-colors" />
          </div>
          <h3 className="text-lg font-bold text-[var(--text)] group-hover:text-[var(--error)] transition-colors">
            {optionB}
          </h3>
        </motion.button>

      </div>

      {isVoting && (
        <p className="mt-6 text-[var(--secondary)] text-xs animate-pulse font-medium">Oyunuz blok zincirine olmasa da veritabanına işleniyor...</p>
      )}
    </div>
  );
}