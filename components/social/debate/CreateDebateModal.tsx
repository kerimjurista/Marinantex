'use client';

import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Sparkles, Loader2, Gavel, Plus } from "lucide-react";
import { useState, useTransition } from "react";
// HATA GİDERİLDİ: use-toast yerine react-hot-toast import edildi
import toast from 'react-hot-toast'; 
import { cn } from "@/utils/cn";
import { motion, AnimatePresence } from "framer-motion";

// Server Actions
import { createDebate, generateSmartTitles } from "@/app/actions/debate";

interface CreateDebateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated?: () => void;
}

const CATEGORIES = [
  { id: 'general', label: 'Genel Gündem', icon: '🌍' },
  { id: 'politics', label: 'Siyaset', icon: '🏛️' },
  { id: 'technology', label: 'Teknoloji', icon: '🤖' },
  { id: 'law', label: 'Hukuk & Adalet', icon: '⚖️' },
  { id: 'economy', label: 'Ekonomi', icon: '💰' },
  { id: 'sports', label: 'Spor', icon: '⚽' },
];

export default function CreateDebateModal({ isOpen, onClose, onCreated }: CreateDebateModalProps) {
  // HATA GİDERİLDİ: const { toast } = useToast(); satırı kaldırıldı
  const [isPending, startTransition] = useTransition();
  const [isGenerating, setIsGenerating] = useState(false);

  // Form State
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("general");
  
  // AI State
  const [generatedTitles, setGeneratedTitles] = useState<string[]>([]);

  // --- AI BAŞLIK ÖNERİSİ ---
  const handleGenerateTitles = async () => {
    const topicBase = title || description;
    if (topicBase.length < 3) {
      // GÜNCELLENDİ: react-hot-toast kullanımı
      toast.error("Öneri için önce konuyu kısaca yaz.");
      return;
    }

    setIsGenerating(true);
    try {
      const titles = await generateSmartTitles(topicBase);
      setGeneratedTitles(titles);
      // GÜNCELLENDİ: react-hot-toast kullanımı
      toast.success("Başlık önerileri hazır, birini seçebilirsin.");
    } catch {
      toast.error("Hata: Başlık üretilemedi.");
    } finally {
      setIsGenerating(false);
    }
  };

  // --- OLUŞTURMA İŞLEMİ ---
  const handleCreate = () => {
    if (!title || !description) return;

    startTransition(async () => {
      const formData = new FormData();
      formData.append('title', title);
      formData.append('description', description);
      formData.append('category', category);

      const result = await createDebate(formData);

      if (result.success) {
        // GÜNCELLENDİ: react-hot-toast kullanımı
        toast.success("Münazara Başlatıldı! Topluluk şimdi fikirlerini tartışabilir.");
        
        setTitle("");
        setDescription("");
        setCategory("general");
        setGeneratedTitles([]);
        
        if (onCreated) onCreated();
        onClose();
      } else {
        toast.error(result.error || "Münazara oluşturulamadı.");
      }
    });
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !isPending && !open && onClose()}>
      <DialogContent className="lex-layer max-h-[calc(100dvh-2rem)] sm:max-w-[600px] bg-[var(--surface)] border-[var(--border)] p-0 overflow-y-auto gap-0">
        
        {/* Header */}
        <div className="bg-[color-mix(in_srgb,var(--text)_4%,var(--surface))] border-b border-[var(--border)] p-6 pb-4">
           <DialogHeader>
             <div className="flex items-center gap-3 mb-2">
               <div className="bg-[color-mix(in_srgb,var(--primary)_8%,var(--surface))] p-2.5 rounded-xl">
                 <Gavel className="w-6 h-6 text-[var(--primary)]" />
               </div>
               <DialogTitle className="text-xl font-semibold text-[var(--text)] tracking-tight">
                 Yeni Münazara Başlat
               </DialogTitle>
             </div>
             <DialogDescription className="text-[var(--secondary)] font-medium ml-1">
               Topluluğun fikrini merak ettiğin bir konu hakkında tartışma başlat.
             </DialogDescription>
           </DialogHeader>
        </div>

        {/* Form Content */}
        <div className="p-6 space-y-5">
           
           {/* Kategori Seçimi */}
           <div className="space-y-3">
              <Label className="text-xs font-bold text-[var(--secondary)] ml-1">Kategori</Label>
              <div className="grid grid-cols-3 gap-2">
                 {CATEGORIES.map((cat) => (
                    <button
                      key={cat.id}
                      onClick={() => setCategory(cat.id)}
                      className={cn(
                        "flex items-center justify-center gap-2 p-2.5 rounded-lg border text-sm font-bold transition-all",
                        category === cat.id 
                          ? "bg-[color-mix(in_srgb,var(--primary)_8%,var(--surface))] border-[color-mix(in_srgb,var(--primary)_35%,var(--surface))] text-[var(--primary)] ring-1 ring-[color-mix(in_srgb,var(--primary)_35%,var(--surface))]" 
                          : "bg-[var(--surface)] border-[var(--border)] text-[var(--secondary)] hover:border-[var(--border)] hover:bg-[color-mix(in_srgb,var(--text)_4%,var(--surface))]"
                      )}
                    >
                       <span>{cat.icon}</span>
                       <span>{cat.label}</span>
                    </button>
                 ))}
              </div>
           </div>

           {/* Başlık Alanı */}
           <div className="space-y-2 relative">
              <div className="flex justify-between items-center px-1">
                 <Label className="text-sm font-bold text-[var(--text)]">Tartışma Başlığı</Label>
                 <button 
                   onClick={handleGenerateTitles}
                   disabled={isGenerating || isPending}
                   className="text-[10px] font-bold text-[var(--primary)] hover:text-[var(--primary)] hover:bg-[color-mix(in_srgb,var(--primary)_8%,var(--surface))] px-2 py-1 rounded-full transition-colors flex items-center gap-1 disabled:opacity-50"
                 >
                    {isGenerating ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                    Başlık öner
                 </button>
              </div>
              
              <Input 
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Örn: Yapay zeka avukatların yerini alabilir mi?"
                className="h-12 text-base font-semibold border-[var(--border)] focus-visible:ring-[color-mix(in_srgb,var(--primary)_35%,var(--surface))]"
                maxLength={100}
              />

              <AnimatePresence>
                {generatedTitles.length > 0 && (
                  <motion.div 
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className="overflow-hidden"
                  >
                    <div className="mt-2 p-3 bg-[color-mix(in_srgb,var(--primary)_8%,var(--surface))] rounded-xl border border-[color-mix(in_srgb,var(--primary)_35%,var(--surface))] space-y-2">
                       <p className="text-[10px] font-bold text-[var(--primary)] mb-1 px-1">Öneriler</p>
                       {generatedTitles.map((t, i) => (
                          <button
                            key={i}
                            onClick={() => { setTitle(t); setGeneratedTitles([]); }}
                            className="block w-full text-left text-sm font-medium text-[var(--primary)] bg-[var(--surface)] hover:bg-[var(--surface)] p-2 rounded-lg border border-transparent hover:border-[color-mix(in_srgb,var(--primary)_35%,var(--surface))] transition-all"
                          >
                             {t}
                          </button>
                       ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
           </div>

           {/* Açıklama */}
           <div className="space-y-2">
              <Label className="text-sm font-bold text-[var(--text)] px-1">Detaylı Açıklama</Label>
              <Textarea 
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="İnsanların konuyu daha iyi anlaması için bağlam ekle..."
                className="min-h-[120px] resize-none border-[var(--border)] focus-visible:ring-[color-mix(in_srgb,var(--primary)_35%,var(--surface))] text-[var(--secondary)]"
                maxLength={500}
              />
              <div className="flex justify-end">
                 <span className="text-[10px] text-[var(--secondary)]">{description.length}/500</span>
              </div>
           </div>

        </div>

        {/* Footer */}
        <div className="p-6 pt-2 bg-[var(--surface)] flex justify-end gap-3">
           <Button 
             variant="ghost" 
             onClick={onClose} 
             disabled={isPending}
             className="text-[var(--secondary)] hover:text-[var(--text)] hover:bg-[color-mix(in_srgb,var(--text)_4%,var(--surface))] font-bold"
           >
             Vazgeç
           </Button>
           <Button 
             onClick={handleCreate}
             disabled={!title || !description || isPending}
             className={cn(
                "bg-[var(--primary)] hover:bg-[var(--primary)] text-[var(--on-primary,#fff)] px-6 font-bold transition-all shadow-sm ",
                isPending && "opacity-80 scale-95"
             )}
           >
             {isPending ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Oluşturuluyor...
                </>
             ) : (
                <>
                  <Plus className="w-4 h-4 mr-2" />
                  Tartışmayı Başlat
                </>
             )}
           </Button>
        </div>

      </DialogContent>
    </Dialog>
  );
}