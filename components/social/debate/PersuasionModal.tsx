'use client';

import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { BrainCircuit, CheckCircle2 } from "lucide-react"; 
import { useState } from "react";
import { cn } from "@/utils/cn";

// --- YENİ: Listede kullanmak için Statik Mini Alkış İkonu ---
const SmallClapIcon = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" className={className}>
    <defs>
      <linearGradient id="smallClapGradient" x1="0" y1="0" x2="24" y2="24" gradientUnits="userSpaceOnUse">
        <stop stopColor="var(--primary)" /> {/* Amber */}
        <stop offset="1" stopColor="var(--primary)" /> {/* Orange */}
      </linearGradient>
    </defs>
    <path 
      d="M6.5 10C6.5 8.61929 7.61929 7.5 9 7.5H10.5V16.5H4.5C3.39543 16.5 2.5 15.6046 2.5 14.5V14C2.5 12.8954 3.39543 12 4.5 12H5V11.5C5 10.6716 5.67157 10 6.5 10Z" 
      fill="url(#smallClapGradient)" 
    />
    <path 
      d="M17.5 10C17.5 8.61929 16.3807 7.5 15 7.5H13.5V16.5H19.5C20.6046 16.5 21.5 15.6046 21.5 14.5V14C21.5 12.8954 20.6046 12 19.5 12H19V11.5C19 10.6716 18.3284 10 17.5 10Z" 
      fill="url(#smallClapGradient)"
      fillOpacity="0.8" 
    />
  </svg>
);

type Candidate = import('@/app/actions/debate/types').PersuasionCandidate;

interface Props {
  isOpen: boolean;
  onClose: () => void;
  candidates: Candidate[];
  onConfirm: (commentId: string) => void;
  isSubmitting: boolean;
  targetSide: 'A' | 'B';
}

export default function PersuasionModal({ 
  isOpen, 
  onClose, 
  candidates, 
  onConfirm, 
  isSubmitting,
  targetSide 
}: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const handleConfirm = () => {
    if (selectedId) {
      onConfirm(selectedId);
    }
  };

  const isA = targetSide === 'A';
  const accentColor = isA ? "text-[var(--success)]" : "text-[var(--error)]";
  const borderRingColor = isA ? "ring-[color-mix(in_srgb,var(--success)_35%,var(--surface))] border-[color-mix(in_srgb,var(--success)_35%,var(--surface))]" : "ring-[color-mix(in_srgb,var(--error)_35%,var(--surface))] border-[color-mix(in_srgb,var(--error)_35%,var(--surface))]";
  const buttonColor = isA ? "bg-[var(--success)] hover:bg-[var(--success)]" : "bg-[var(--error)] hover:bg-[var(--error)]";

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !isSubmitting && !open && onClose()}>
      <DialogContent className="lex-layer sm:max-w-md bg-[color-mix(in_srgb,var(--text)_4%,var(--surface))] border-[var(--border)] p-0 overflow-hidden">
        
        {/* HEADER */}
        <DialogHeader className="p-6 pb-4 bg-[var(--surface)] border-b border-[var(--border)]">
          <div className="flex items-center gap-3 mb-2">
            <div className={cn("p-2.5 rounded-full bg-[color-mix(in_srgb,var(--text)_4%,var(--surface))]", accentColor)}>
                <BrainCircuit className="w-6 h-6" />
            </div>
            <div>
                <DialogTitle className="text-lg font-semibold text-[var(--text)]">
                    Fikir Değişikliği Onayı
                </DialogTitle>
                <div className="flex items-center gap-1.5 mt-1">
                    <span className="text-xs text-[var(--secondary)] font-medium">Yeni Tercihin:</span>
                    <span className={cn("text-xs font-bold px-2 py-0.5 rounded border bg-[var(--surface)]", 
                        isA ? "text-[var(--success)] border-[color-mix(in_srgb,var(--success)_35%,var(--surface))] bg-[color-mix(in_srgb,var(--success)_8%,var(--surface))]" : "text-[var(--error)] border-[color-mix(in_srgb,var(--error)_35%,var(--surface))] bg-[color-mix(in_srgb,var(--error)_8%,var(--surface))]"
                    )}>
                        {isA ? "Katılıyorum" : "Katılmıyorum"}
                    </span>
                </div>
            </div>
          </div>
          <DialogDescription className="text-[var(--secondary)] text-sm mt-2">
            Kararını değiştirmek üzeresin. Bu konuda seni ikna eden veya en çok etkileyen yorumu seçerek sahibine puan kazandırabilirsin.
          </DialogDescription>
        </DialogHeader>

        {/* LİSTE */}
        <div className="p-4 space-y-3 max-h-[50vh] overflow-y-auto bg-[color-mix(in_srgb,var(--text)_4%,var(--surface))]">
           {candidates.map((item) => (
             <div 
               key={item.id}
               onClick={() => setSelectedId(item.id)}
               className={cn(
                 "relative p-4 rounded-xl border-2 transition-all cursor-pointer group bg-[var(--surface)]",
                 selectedId === item.id 
                    ? cn("shadow-sm ring-2", borderRingColor)
                    : "border-transparent hover:border-[var(--border)] shadow-sm"
               )}
             >
                <div className={cn(
                    "absolute top-3 right-3 transition-all duration-300 transform",
                    selectedId === item.id ? "opacity-100 scale-100" : "opacity-0 scale-50"
                )}>
                    <CheckCircle2 className={cn("w-5 h-5 fill-white", accentColor)} />
                </div>

                <div className="flex gap-3">
                   <Avatar className="w-10 h-10 border border-[var(--border)] shadow-sm">
                     <AvatarImage src={item.profiles?.avatar_url ?? undefined} />
                     <AvatarFallback className="text-xs bg-[color-mix(in_srgb,var(--text)_12%,var(--surface))] text-[var(--secondary)]">
                        {item.profiles?.full_name?.substring(0,2).toUpperCase()}
                     </AvatarFallback>
                   </Avatar>
                   
                   <div className="flex-1 pr-6">
                      <div className="flex items-center gap-2 mb-1">
                          <span className="font-bold text-xs text-[var(--text)]">{item.profiles?.full_name}</span>
                          
                          {/* --- GÜNCELLENEN ALKIŞ ROZETİ --- */}
                          {item.persuasion_count > 0 && (
                              <span className="flex items-center gap-1 ml-2 px-1.5 py-0.5 rounded-full bg-[color-mix(in_srgb,var(--primary)_8%,var(--surface))] border border-[color-mix(in_srgb,var(--primary)_35%,var(--surface))]">
                                {/* Özel Mini SVG İkon */}
                                <SmallClapIcon className="w-3 h-3" />
                                
                                {/* Gradient Renkli Sayı */}
                                <span className="text-[10px] font-semibold text-[var(--primary)] tabular-nums">
                                    {item.persuasion_count}
                                </span>
                              </span>
                          )}
                      </div>
                      <p className="text-xs text-[var(--secondary)] leading-relaxed line-clamp-3">
                          &quot;{item.content}&quot;
                      </p>
                   </div>
                </div>
             </div>
           ))}
        </div>

        {/* FOOTER */}
        <div className="p-4 bg-[var(--surface)] border-t border-[var(--border)] flex justify-end gap-3">
            <Button variant="ghost" onClick={onClose} disabled={isSubmitting} className="text-[var(--secondary)]">
                Vazgeç
            </Button>
            <Button 
                onClick={handleConfirm} 
                disabled={!selectedId || isSubmitting}
                className={cn(
                    "font-bold transition-all text-[var(--on-primary,#fff)] shadow-sm",
                    selectedId ? buttonColor : "bg-[color-mix(in_srgb,var(--text)_12%,var(--surface))] text-[var(--secondary)] cursor-not-allowed"
                )}
            >
                {isSubmitting ? "Kaydediliyor..." : "Bu Yorum Beni İkna Etti"}
            </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}