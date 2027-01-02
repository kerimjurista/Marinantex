'use client';

import { useState, useEffect, useTransition } from "react";
import { Send, Lock, Loader2, Leaf, ThumbsUp, ThumbsDown, ShieldCheck, PenTool } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import toast from "react-hot-toast";
import { cn } from "@/utils/cn";
import { formatDistanceToNow } from "date-fns";
import { tr } from "date-fns/locale";
import { createClient } from "@/utils/supabase/client";

// Actions & Components
import { getDebateComments, postDebateComment } from "@/app/actions/debate";
import PersuasionButton from "./PersuasionButton";

interface Props {
  debateId: string;
  userVote: 'A' | 'B' | null;
  isOpen: boolean;
}

export default function DebateCommentColumn({ debateId, userVote, isOpen }: Props) {
  const [comments, setComments] = useState<import('@/app/actions/debate').Comment[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasCommented, setHasCommented] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  
  const [content, setContent] = useState("");
  const [isPosting, startPosting] = useTransition();

  // Kullanıcı ID'sini al
  useEffect(() => {
      const supabase = createClient();
      supabase.auth.getUser().then(({ data }) => {
          if (data.user) setCurrentUserId(data.user.id);
      });
  }, []);

  // Yorumları Çek
  useEffect(() => {
    if (isOpen) {
        setLoading(true);
        getDebateComments(debateId)
            .then(data => {
                const list = data || [];
                setComments(list);
                if (currentUserId) {
                    const myComment = list.find((c) => c.profiles?.id === currentUserId);
                    if (myComment) setHasCommented(true);
                }
            })
            .finally(() => setLoading(false));
    }
  }, [isOpen, debateId, currentUserId]);

  const commentsA = comments.filter(c => c.side === 'A');
  const commentsB = comments.filter(c => c.side === 'B');

  // --- YORUM GÖNDERME ---
  const handlePost = () => {
      if (!content.trim()) return;
      if (!userVote) {
          toast.error("Önce tarafını seçmelisin!");
          return;
      }

      startPosting(async () => {
          // 1. Sunucuya Gönder
          const result = await postDebateComment(debateId, content, userVote);
          
          if (result.success && result.savedData) {
              toast.success("Argümanınız başarıyla kayda geçti.", {
                  icon: '⚖️',
                  style: { borderRadius: '8px', background: '#333', color: '#fff' }
              });
              
              // 2. Gerçek Veriyi Listeye Ekle (Temp ID kullanmıyoruz artık)
              const saved = result.savedData;
            setComments(prev => [saved, ...prev]);
              setContent(""); 
              setHasCommented(true);
          } else {
              toast.error(result.error || "Bir hata oluştu, tekrar deneyin.");
          }
      });
  };

  if (!isOpen) return null;

  // Taraf renkleri
  const borderColor = userVote === 'A' ? "border-[color-mix(in_srgb,var(--success)_35%,var(--surface))]" : userVote === 'B' ? "border-[color-mix(in_srgb,var(--error)_35%,var(--surface))]" : "border-[var(--border)]";
  const bgSoft = userVote === 'A' ? "bg-[color-mix(in_srgb,var(--success)_8%,var(--surface))]" : userVote === 'B' ? "bg-[color-mix(in_srgb,var(--error)_8%,var(--surface))]" : "bg-[color-mix(in_srgb,var(--text)_4%,var(--surface))]";

  return (
    <div className="bg-[color-mix(in_srgb,var(--text)_4%,var(--surface))] border-t border-[var(--border)] min-h-[500px] relative font-sans">
       
       {/* ORTA GÖVDE ÇİZGİSİ */}
       <div className="absolute left-1/2 top-0 bottom-0 w-[2px] to-transparent -translate-x-1/2 z-0 hidden md:block"></div>

       {/* --- PROFESYONEL YORUM YAZMA ALANI --- */}
       <div className="sticky top-0 z-30 bg-[var(--surface)] backdrop-blur-md border-b border-[var(--border)] shadow-sm pt-6 pb-6 px-4">
           <div className="max-w-3xl mx-auto">
              
              <div className={cn(
                  "relative rounded-xl border transition-all duration-500 overflow-hidden group",
                  hasCommented ? "bg-[color-mix(in_srgb,var(--text)_4%,var(--surface))] border-[var(--border)]" : `bg-[var(--surface)] ${borderColor} shadow-sm hover:shadow-sm`
              )}>
                 
                 {/* KİLİT EKRANI (Yorum yapıldıysa veya taraf seçilmediyse) */}
                 {(!userVote || hasCommented) && (
                     <div className="absolute inset-0 flex flex-col items-center justify-center text-[var(--secondary)] bg-[color-mix(in_srgb,var(--text)_4%,var(--surface))] z-20 backdrop-blur-[2px]">
                         {hasCommented ? (
                             <div className="flex flex-col items-center animate-in zoom-in duration-300">
                                <div className="bg-[color-mix(in_srgb,var(--success)_8%,var(--surface))] p-3 rounded-full mb-2">
                                    <ShieldCheck size={32} className="text-[var(--success)]" />
                                </div>
                                <span className="text-sm font-bold text-[var(--text)]">Görüşün Kaydedildi</span>
                                <span className="text-xs text-[var(--secondary)]">Bu tartışmada tek yorum hakkın var.</span>
                             </div>
                         ) : (
                             <div className="flex items-center gap-2 bg-[var(--surface)] px-4 py-2 rounded-full shadow-sm border border-[var(--border)]">
                                <Lock size={16} />
                                <span className="text-xs font-bold">Yazmak için taraf seçmelisin</span>
                             </div>
                         )}
                     </div>
                 )}

                 {/* TEXTAREA HEADER */}
                 {!hasCommented && userVote && (
                     <div className={cn("px-4 py-2 border-b flex items-center gap-2 text-xs font-bold", bgSoft, 
                        userVote === 'A' ? "text-[var(--success)] border-[color-mix(in_srgb,var(--success)_35%,var(--surface))]" : "text-[var(--error)] border-[color-mix(in_srgb,var(--error)_35%,var(--surface))]"
                     )}>
                        <PenTool size={12} />
                        {userVote === 'A' ? "Katılıyorum Çünkü..." : "Katılmıyorum Çünkü..."}
                     </div>
                 )}

                 <Textarea 
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    disabled={!userVote || isPosting || hasCommented}
                    placeholder="En güçlü argümanlarını buraya yaz. Topluluğu ikna et..."
                    className="min-h-[100px] border-0 focus-visible:ring-0 resize-none bg-transparent p-4 text-sm leading-relaxed placeholder:text-[var(--secondary)]"
                 />
                 
                 {/* FOOTER & BUTTON */}
                 {!hasCommented && (
                     <div className="bg-[color-mix(in_srgb,var(--text)_4%,var(--surface))] px-4 py-3 flex justify-between items-center border-t border-[var(--border)]">
                        <span className="text-[10px] text-[var(--secondary)] font-medium hidden sm:inline-block">
                            *Hakaret ve nefret söylemi yasaktır.
                        </span>
                        
                        <Button 
                            onClick={handlePost}
                            disabled={!content.trim() || !userVote || isPosting}
                            className={cn(
                                "ml-auto px-6 font-bold text-xs transition-all transform active:scale-95 shadow-sm",
                                userVote === 'A' 
                                    ? "bg-[var(--success)] hover:bg-[var(--success)] text-[var(--on-primary,#fff)] " 
                                    : "bg-[var(--error)] hover:bg-[var(--error)] text-[var(--on-primary,#fff)] "
                            )}
                        >
                            {isPosting ? (
                                <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Kaydediliyor...</>
                            ) : (
                                <><Send className="w-4 h-4 mr-2" /> Argümanı Yayınla</>
                            )}
                        </Button>
                     </div>
                 )}
              </div>
           </div>
       </div>

       {/* --- YORUM AĞACI --- */}
       {loading ? (
           <div className="flex flex-col items-center justify-center py-20 text-[var(--secondary)]">
               <Loader2 className="animate-spin w-8 h-8 mb-2" />
               <span className="text-xs">Argümanlar yükleniyor...</span>
           </div>
       ) : (
           <div className="grid grid-cols-1 md:grid-cols-2 gap-0 relative z-10 max-w-6xl mx-auto">
               
               {/* SOL SÜTUN (A - YEŞİL) */}
               <div className="p-4 md:p-8 space-y-6 md:border-r border-[var(--border)]">
                   <div className="sticky top-24 z-10 flex justify-center md:justify-start mb-6">
                       <span className="bg-[var(--surface)] backdrop-blur border border-[color-mix(in_srgb,var(--success)_35%,var(--surface))] text-[var(--success)] px-4 py-1.5 rounded-full text-xs font-semibold shadow-sm flex items-center gap-2">
                           <ThumbsUp size={14} className="fill-[color-mix(in_srgb,var(--success)_12%,var(--surface))]" /> Katılanlar ({commentsA.length})
                       </span>
                   </div>
                   
                   {commentsA.length === 0 && (
                       <div className="text-center py-12 opacity-50 border-2 border-dashed border-[color-mix(in_srgb,var(--success)_35%,var(--surface))] rounded-xl bg-[color-mix(in_srgb,var(--success)_8%,var(--surface))]">
                           <Leaf className="w-10 h-10 mx-auto mb-2 text-[var(--success)]" />
                           <p className="text-xs font-medium text-[var(--success)]">Henüz katılan bir ses yok.</p>
                       </div>
                   )}

                   {commentsA.map((comment) => (
                       <div key={comment.id} className="flex gap-4 group animate-in fade-in slide-in-from-left-6 duration-700">
                           <Avatar className="w-10 h-10 border-2 border-[var(--border)] shadow-sm mt-1 shrink-0 ring-2 ring-[color-mix(in_srgb,var(--success)_35%,var(--surface))]">
                               <AvatarImage src={comment.profiles?.avatar_url ?? undefined} />
                               <AvatarFallback className="text-xs bg-[color-mix(in_srgb,var(--success)_8%,var(--surface))] text-[var(--success)] font-bold">
                                   {comment.profiles?.full_name?.substring(0,2).toUpperCase()}
                               </AvatarFallback>
                           </Avatar>
                           <div className="flex-1 relative">
                               <div className="bg-[var(--surface)] p-4 rounded-2xl rounded-tl-none border border-[var(--border)] shadow-sm hover:shadow-sm transition-all relative overflow-hidden">
                                   <div className="absolute top-0 left-0 w-1 h-full bg-[var(--success)]"></div>
                                   <div className="flex justify-between items-start mb-2">
                                       <div>
                                           <h4 className="text-sm font-bold text-[var(--text)]">{comment.profiles?.full_name}</h4>
                                           <span className="text-[10px] text-[var(--secondary)] font-medium">
                                               {comment.profiles?.job_title || "Üye"}
                                           </span>
                                       </div>
                                       <span className="text-[10px] text-[var(--secondary)]">
                                           {formatDistanceToNow(new Date(comment.created_at), { addSuffix: true, locale: tr })}
                                       </span>
                                   </div>
                                   <p className="text-sm text-[var(--secondary)] leading-relaxed whitespace-pre-wrap">
                                       {comment.content}
                                   </p>
                               </div>
                               <div className="mt-2 ml-2">
                                   <PersuasionButton 
                                       debateId={debateId}
                                       commentId={comment.id}
                                       authorId={comment.profiles?.id}
                                       initialCount={comment.persuasion_count || 0}
                                       userSide={userVote}
                                       commentSide="A"
                                   />
                               </div>
                           </div>
                       </div>
                   ))}
               </div>

               {/* SAĞ SÜTUN (B - KIRMIZI) */}
               <div className="p-4 md:p-8 space-y-6">
                   <div className="sticky top-24 z-10 flex justify-center md:justify-end mb-6">
                       <span className="bg-[var(--surface)] backdrop-blur border border-[color-mix(in_srgb,var(--error)_35%,var(--surface))] text-[var(--error)] px-4 py-1.5 rounded-full text-xs font-semibold shadow-sm flex items-center gap-2">
                           Katılmayanlar ({commentsB.length}) <ThumbsDown size={14} className="fill-[color-mix(in_srgb,var(--error)_12%,var(--surface))]" />
                       </span>
                   </div>

                   {commentsB.length === 0 && (
                       <div className="text-center py-12 opacity-50 border-2 border-dashed border-[color-mix(in_srgb,var(--error)_35%,var(--surface))] rounded-xl bg-[color-mix(in_srgb,var(--error)_8%,var(--surface))]">
                           <Leaf className="w-10 h-10 mx-auto mb-2 text-[var(--error)]" />
                           <p className="text-xs font-medium text-[var(--error)]">Henüz karşıt bir ses yok.</p>
                       </div>
                   )}

                   {commentsB.map((comment) => (
                       <div key={comment.id} className="flex flex-row-reverse gap-4 group animate-in fade-in slide-in-from-right-6 duration-700">
                           <Avatar className="w-10 h-10 border-2 border-[var(--border)] shadow-sm mt-1 shrink-0 ring-2 ring-[color-mix(in_srgb,var(--error)_35%,var(--surface))]">
                               <AvatarImage src={comment.profiles?.avatar_url ?? undefined} />
                               <AvatarFallback className="text-xs bg-[color-mix(in_srgb,var(--error)_8%,var(--surface))] text-[var(--error)] font-bold">
                                   {comment.profiles?.full_name?.substring(0,2).toUpperCase()}
                               </AvatarFallback>
                           </Avatar>
                           <div className="flex-1 relative text-right">
                               <div className="bg-[var(--surface)] p-4 rounded-2xl rounded-tr-none border border-[var(--border)] shadow-sm hover:shadow-sm transition-all relative overflow-hidden">
                                   <div className="absolute top-0 right-0 w-1 h-full bg-[var(--error)]"></div>
                                   <div className="flex justify-between items-start mb-2 flex-row-reverse">
                                       <div>
                                           <h4 className="text-sm font-bold text-[var(--text)]">{comment.profiles?.full_name}</h4>
                                           <span className="text-[10px] text-[var(--secondary)] font-medium">
                                               {comment.profiles?.job_title || "Üye"}
                                           </span>
                                       </div>
                                       <span className="text-[10px] text-[var(--secondary)]">
                                           {formatDistanceToNow(new Date(comment.created_at), { addSuffix: true, locale: tr })}
                                       </span>
                                   </div>
                                   <p className="text-sm text-[var(--secondary)] leading-relaxed whitespace-pre-wrap">
                                       {comment.content}
                                   </p>
                               </div>
                               <div className="mt-2 mr-2 flex justify-end">
                                   <PersuasionButton 
                                       debateId={debateId}
                                       commentId={comment.id}
                                       authorId={comment.profiles?.id}
                                       initialCount={comment.persuasion_count || 0}
                                       userSide={userVote}
                                       commentSide="B"
                                   />
                               </div>
                           </div>
                       </div>
                   ))}
               </div>

           </div>
       )}
    </div>
  );
}