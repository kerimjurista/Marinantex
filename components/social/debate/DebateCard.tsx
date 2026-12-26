'use client';

import { useState, useTransition, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { MessageCircle, Share2, Loader2, ChevronDown, ChevronUp, Users, Lock } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { tr } from "date-fns/locale";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { cn } from "@/utils/cn";
import toast from 'react-hot-toast'; 

// Server Actions
import { voteDailyDebate, confirmVoteChange, type Debate } from "@/app/actions/debate";

import PersuasionModal from "./PersuasionModal";
import DebateCommentColumn from "./DebateCommentColumn"; 

interface DebateCardProps {
  debate: Debate;
  currentUserId?: string;
}

export default function DebateCard({ debate }: DebateCardProps) {
  const [isPending, startTransition] = useTransition();

  // --- LOCAL STATE ---
  const [stats, setStats] = useState(debate.stats);
  const [userVote, setUserVote] = useState(debate.userVote);
  const [showComments, setShowComments] = useState(false);
  
  // --- YENİ EKLENDİ: Fikir Değiştirme Sayacı ---
  const [changeCount, setChangeCount] = useState(debate.changeCount || 0);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalCandidates, setModalCandidates] = useState<import('@/app/actions/debate/types').PersuasionCandidate[]>([]);
  const [pendingChoice, setPendingChoice] = useState<'A' | 'B' | null>(null);

  // Buton genişliğini ölçmek için ref (Maskeleme tekniği için gerekli)
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [btnWidth, setBtnWidth] = useState(0);

  useEffect(() => {
    if (buttonRef.current) {
        setBtnWidth(buttonRef.current.offsetWidth);
    }
  }, []);

  // --- İSTATİSTİKLER ---
  const safeStats = stats || { a: 0, b: 0 };
  const total = (safeStats.a || 0) + (safeStats.b || 0);
  
  const percentA = total > 0 ? Math.round((safeStats.a / total) * 100) : 0;
  const percentB = total > 0 ? Math.round((safeStats.b / total) * 100) : 0;
  const hasVoted = !!userVote;

  // --- OY VERME ---
  const handleVote = (choice: 'A' | 'B') => {
    if (userVote === choice) return;

    // --- YENİ EKLENDİ: LİMİT KONTROLÜ (GÜVENLİK) ---
    // Eğer kullanıcı daha önce oy vermişse ve limiti doldurmuşsa engelle
    if (userVote && changeCount >= 3) {
        toast.error("Fikir değiştirme limitiniz (3/3) doldu. Artık taraf değiştiremezsiniz.", {
            icon: '🔒',
            style: {
                border: '1px solid #EF4444',
                padding: '16px',
                color: '#EF4444',
            },
        });
        return;
    }

    startTransition(async () => {
        const previousStats = { ...safeStats };
        const previousVote = userVote;

        // Optimistic Update
        setUserVote(choice);
        setStats(prev => {
             const current = prev || { a: 0, b: 0 };
             const isSwitching = previousVote !== null;
             const prevA = current.a || 0;
             const prevB = current.b || 0;
             return {
                 ...current,
                 a: choice === 'A' ? prevA + 1 : (previousVote === 'A' ? prevA - 1 : prevA),
                 b: choice === 'B' ? prevB + 1 : (previousVote === 'B' ? prevB - 1 : prevB),
                 total: (current.total || 0) + (isSwitching ? 0 : 1)
             };
        });

        const result = await voteDailyDebate(debate.id, choice);

        if (result.success) {
            toast.success("Oyunuz Kaydedildi");
            if (result.newStats) setStats({ ...result.newStats, total: result.newStats.a + result.newStats.b });
            
            // Eğer taraf değiştirdiyse sayacı artır
            if (previousVote) {
                setChangeCount(prev => prev + 1);
            } else {
                // İlk defa oy veriyorsa yorumları aç
                setShowComments(true);
            }
        } 
        else if (result.requiresPersuasion) {
             setModalCandidates(result.candidates || []);
             setPendingChoice(choice);
             setIsModalOpen(true);
             // Rollback
             setUserVote(previousVote);
             setStats(previousStats);
        } 
        else {
             toast.error(result.error || "İşlem başarısız");
             // Rollback
             setUserVote(previousVote);
             setStats(previousStats);
        }
    });
  };

  const handlePersuasionConfirm = (commentId: string) => {
      if (!pendingChoice) return;
      startTransition(async () => {
          const result = await confirmVoteChange(debate.id, pendingChoice, commentId);
          if (result.success) {
              setIsModalOpen(false);
              setUserVote(pendingChoice);
              setChangeCount(prev => prev + 1); // İkna olduysa da sayaç artmalı
              if (result.newStats) setStats({ ...result.newStats, total: result.newStats.a + result.newStats.b });
              toast.success("Fikir Değişikliği Onaylandı!");
          } else {
              toast.error(result.error || "Hata oluştu");
          }
      });
  };

  return (
    <>
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
      <Card className="overflow-hidden border-[var(--border)] shadow-sm hover:shadow-sm transition-shadow bg-[var(--surface)] group/card">
        
        {/* HEADER */}
        <CardHeader className="p-4 pb-2 flex flex-row items-start justify-between space-y-0">
            <div className="flex gap-3">
               <Avatar className="h-10 w-10 border border-[var(--border)] shadow-sm">
                 <AvatarImage src={debate.created_by?.avatar_url ?? undefined} />
                 <AvatarFallback className="bg-[color-mix(in_srgb,var(--text)_4%,var(--surface))] text-[var(--secondary)] font-bold">
                    {debate.created_by?.full_name?.substring(0,2).toUpperCase() || "??"}
                 </AvatarFallback>
               </Avatar>
               <div>
                  <p className="text-sm font-bold text-[var(--text)]">{debate.created_by?.full_name || "Anonim"}</p>
                  <p className="text-xs text-[var(--secondary)] flex items-center gap-1.5 mt-0.5">
                      {debate.created_by?.job_title && <span className="font-medium text-[var(--secondary)]">{debate.created_by.job_title}</span>}
                      <span className="w-1 h-1 rounded-full bg-[color-mix(in_srgb,var(--text)_12%,var(--surface))]"></span>
                      {formatDistanceToNow(new Date(debate.created_at || new Date()), { addSuffix: true, locale: tr })}
                  </p>
               </div>
            </div>
            {debate.is_active && (
                <div className="flex items-center gap-1.5 bg-[color-mix(in_srgb,var(--success)_8%,var(--surface))] border border-[color-mix(in_srgb,var(--success)_35%,var(--surface))] text-[var(--success)] text-[10px] px-2.5 py-1 rounded-full font-bold shadow-sm">
                    <span className="relative flex h-2 w-2">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[var(--success)] opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-[var(--success)]"></span>
                    </span>
                    Açık
                </div>
            )}
        </CardHeader>

        <CardContent className="p-4 pt-2 space-y-4">
            <div>
                <h3 className="mb-2">
                    {debate.title}
                </h3>
                <p className="text-sm text-[var(--secondary)] line-clamp-3 whitespace-pre-wrap">
                    {debate.description}
                </p>
            </div>

            {/* --- SOLID RENK MASKİNG OYLAMA BUTONLARI --- */}
            <div className="flex gap-3 w-full mt-3">
              
              {/* === YEŞİL TARAFI (KATILIYORUM) === */}
              <button
                ref={buttonRef}
                onClick={() => handleVote('A')}
                disabled={isPending}
                className={cn(
                  "relative flex-1 h-12 rounded-lg border-2 overflow-hidden transition-all duration-200 group isolate",
                  "bg-[var(--surface)] border-[color-mix(in_srgb,var(--success)_35%,var(--surface))] hover:border-[color-mix(in_srgb,var(--success)_35%,var(--surface))]",
                  !hasVoted && "hover:bg-[var(--success)]"
                )}
              >
                {/* 2. ARKA PLAN METNİ (Yeşil Yazı) */}
                <div className={cn(
                    "absolute inset-0 flex items-center justify-center gap-1 text-xs font-bold sm:gap-2 sm:text-base sm:tracking-wide transition-colors z-0",
                    !hasVoted ? "text-[var(--success)] group-hover:opacity-0" : "text-[var(--success)]"
                )}>
                    {isPending && userVote === 'A' ? <Loader2 className="w-4 h-4 animate-spin" /> : "Katılıyorum"}
                    {hasVoted && <span className="opacity-80">%{percentA}</span>}
                </div>

                {/* 3. DOLULUK BARI (MASKELEME KATMANI) */}
                {hasVoted && (
                    <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${percentA}%` }}
                        transition={{ duration: 0.8, ease: "circOut" }}
                        className="absolute top-0 left-0 h-full bg-[var(--success)] overflow-hidden z-10"
                    >
                        {/* 4. ÖN PLAN METNİ (Beyaz Yazı) */}
                        <div 
                            className="absolute top-0 left-0 h-full flex items-center justify-center gap-1 text-xs font-bold sm:gap-2 sm:text-base sm:tracking-wide text-[var(--on-primary,#fff)] whitespace-nowrap"
                            style={{ width: btnWidth ? `${btnWidth}px` : '100%' }}
                        >
                            {isPending && userVote === 'A' ? <Loader2 className="w-4 h-4 animate-spin" /> : "Katılıyorum"}
                            <span className="opacity-90">%{percentA}</span>
                        </div>
                    </motion.div>
                )}

                {/* Hover Text */}
                {!hasVoted && (
                    <div className="absolute inset-0 flex items-center justify-center text-xs font-bold text-[var(--on-primary,#fff)] sm:text-base sm:tracking-wide opacity-0 group-hover:opacity-100 transition-opacity z-20">
                        Katılıyorum
                    </div>
                )}
              </button>


              {/* === KIRMIZI TARAFI (KATILMIYORUM) === */}
              <button
                onClick={() => handleVote('B')}
                disabled={isPending}
                className={cn(
                  "relative flex-1 h-12 rounded-lg border-2 overflow-hidden transition-all duration-200 group isolate",
                  "bg-[var(--surface)] border-[color-mix(in_srgb,var(--error)_35%,var(--surface))] hover:border-[color-mix(in_srgb,var(--error)_35%,var(--surface))]",
                  !hasVoted && "hover:bg-[var(--error)]"
                )}
              >
                {/* Arka Plan Metni (Kırmızı) */}
                <div className={cn(
                    "absolute inset-0 flex items-center justify-center gap-1 text-xs font-bold sm:gap-2 sm:text-base sm:tracking-wide transition-colors z-0",
                    !hasVoted ? "text-[var(--error)] group-hover:opacity-0" : "text-[var(--error)]"
                )}>
                    {isPending && userVote === 'B' ? <Loader2 className="w-4 h-4 animate-spin" /> : "Katılmıyorum"}
                    {hasVoted && <span className="opacity-80">%{percentB}</span>}
                </div>

                {/* Doluluk Bari (Kırmızı Solid) */}
                {hasVoted && (
                    <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${percentB}%` }}
                        transition={{ duration: 0.8, ease: "circOut" }}
                        className="absolute top-0 left-0 h-full bg-[var(--error)] overflow-hidden z-10"
                    >
                        {/* Ön Plan Metni (Beyaz) */}
                        <div 
                            className="absolute top-0 left-0 h-full flex items-center justify-center gap-1 text-xs font-bold sm:gap-2 sm:text-base sm:tracking-wide text-[var(--on-primary,#fff)] whitespace-nowrap"
                            style={{ width: btnWidth ? `${btnWidth}px` : '100%' }}
                        >
                            {isPending && userVote === 'B' ? <Loader2 className="w-4 h-4 animate-spin" /> : "Katılmıyorum"}
                            <span className="opacity-90">%{percentB}</span>
                        </div>
                    </motion.div>
                )}

                {/* Hover Text */}
                {!hasVoted && (
                    <div className="absolute inset-0 flex items-center justify-center text-xs font-bold text-[var(--on-primary,#fff)] sm:text-base sm:tracking-wide opacity-0 group-hover:opacity-100 transition-opacity z-20">
                        Katılmıyorum
                    </div>
                )}
              </button>
            </div>
            
            {/* Alt Bilgi */}
            <div className="flex justify-between items-center -mt-1 px-1">
                 {/* Sayaç Bilgisi */}
                 {hasVoted && changeCount > 0 && changeCount < 3 && (
                     <span className="text-[10px] text-[var(--primary)] bg-[color-mix(in_srgb,var(--primary)_8%,var(--surface))] px-2 py-0.5 rounded border border-[color-mix(in_srgb,var(--primary)_35%,var(--surface))]">
                        Kalan Hak: {3 - changeCount}
                     </span>
                 )}
                 {hasVoted && changeCount >= 3 && (
                     <span className="text-[10px] text-[var(--error)] bg-[color-mix(in_srgb,var(--error)_8%,var(--surface))] px-2 py-0.5 rounded border border-[color-mix(in_srgb,var(--error)_35%,var(--surface))] flex items-center gap-1">
                        <Lock className="w-3 h-3" />
                        Karar Kilitlendi
                     </span>
                 )}

                 <div className="ml-auto">
                     <p className="text-[10px] text-[var(--secondary)] font-medium flex items-center gap-1">
                        <Users className="w-3 h-3" />
                        {total} kişi
                     </p>
                 </div>
            </div>

        </CardContent>

        {/* FOOTER */}
        <CardFooter className="p-0 flex flex-col items-stretch border-t border-[var(--border)] bg-[color-mix(in_srgb,var(--text)_4%,var(--surface))]">
             <div className="flex justify-between items-center px-4 py-3 w-full">
                 <div className="flex gap-2">
                     <Button 
                        variant="ghost" 
                        size="sm"
                        onClick={() => setShowComments(!showComments)}
                        className={cn(
                            "h-8 px-2.5 text-xs font-medium text-[var(--secondary)] hover:text-[var(--text)] hover:bg-[var(--surface)] gap-1.5 transition-colors rounded-md",
                            showComments && "bg-[var(--surface)] text-[var(--primary)] shadow-sm"
                        )}
                     >
                        <MessageCircle className="w-4 h-4" />
                        <span>Tartışma</span>
                        {showComments ? <ChevronUp className="w-3 h-3 opacity-50" /> : <ChevronDown className="w-3 h-3 opacity-50" />}
                     </Button>

                     <Button 
                        variant="ghost" 
                        size="sm"
                        onClick={() => navigator.clipboard.writeText(`${debate.title}\n${window.location.origin}/social`).then(
                            () => toast.success("Başlık ve bağlantı kopyalandı"),
                            () => toast.error("Kopyalanamadı"),
                        )}
                        className="h-8 px-2.5 text-xs font-medium text-[var(--secondary)] hover:text-[var(--text)] hover:bg-[var(--surface)] gap-1.5 transition-colors rounded-md"
                     >
                        <Share2 className="w-4 h-4" />
                        <span>Paylaş</span>
                     </Button>
                 </div>
             </div>

             <AnimatePresence>
                 {showComments && (
                     <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        className="overflow-hidden border-t border-[var(--border)] bg-[color-mix(in_srgb,var(--text)_4%,var(--surface))]"
                     >
                         <DebateCommentColumn 
                            debateId={debate.id} 
                            userVote={userVote} 
                            isOpen={showComments} 
                         />
                     </motion.div>
                 )}
             </AnimatePresence>
        </CardFooter>
      </Card>
    </motion.div>

    <PersuasionModal 
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        candidates={modalCandidates}
        onConfirm={handlePersuasionConfirm}
        isSubmitting={isPending}
        targetSide={pendingChoice || 'A'}
    />
    </>
  );
}