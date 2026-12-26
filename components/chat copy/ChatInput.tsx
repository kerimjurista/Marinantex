'use client'

import { useState, useRef, useEffect } from 'react';
import toast from 'react-hot-toast';
import { Paperclip, Send, X } from 'lucide-react';

const MAX_CHARS = 1000;

interface ChatInputProps {
  conversationId: string;
  onSend: (formData: FormData) => Promise<void>;
}

export default function ChatInput({ conversationId, onSend }: ChatInputProps) {
  const [content, setContent] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // 1. DÜZELTME: Textarea Yükseklik Ayarı (Titremesiz)
  useEffect(() => {
    const textarea = textareaRef.current;
    if (textarea) {
      // Önce yüksekliği sıfırla ki küçülme varsa algılasın
      textarea.style.height = 'auto';
      // Sonra içeriğe göre ayarla (Max 150px)
      textarea.style.height = `${Math.min(textarea.scrollHeight, 150)}px`;
    }
  }, [content]);

  // 2. DÜZELTME: 'e' parametresi opsiyonel yapıldı (Hem form hem klavye tetikleyebilsin diye)
  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    
    if ((!content.trim() && !selectedFile) || content.length > MAX_CHARS || isSending) return;

    setIsSending(true);
    const formData = new FormData();
    formData.append('conversationId', conversationId);
    formData.append('content', content);
    if (selectedFile) formData.append('file', selectedFile);

    try {
      await onSend(formData);
      
      // Başarılı olursa temizle
      setContent('');
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      
      // Not: useEffect(content) zaten yüksekliği otomatk sıfırlayacak,
      // buraya ekstra kod yazmaya gerek yok.
      
    } catch (error) {
      console.error(error);
      toast.error('Mesaj gönderilemedi.');
    } finally {
      setIsSending(false);
      // İşlem bitince inputa tekrar odaklan (kullanıcı deneyimi için)
      textareaRef.current?.focus();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      // Argümansız çağırıyoruz, TypeScript kızmıyor
      handleSubmit();
    }
  };

  const charsRemaining = MAX_CHARS - content.length;
  const isOverLimit = charsRemaining < 0;

  return (
    <div className="px-3 py-3 w-full relative bg-[var(--surface)]">
      
      {/* Dosya Önizleme */}
      {selectedFile && (
        <div className="flex items-center gap-2 mb-2 p-2 bg-[color-mix(in_srgb,var(--primary)_8%,var(--surface))] border border-[color-mix(in_srgb,var(--primary)_35%,var(--surface))] rounded-lg w-fit">
            <span className="text-xs text-[var(--primary)] truncate max-w-[200px]">{selectedFile.name}</span>
            <button 
                onClick={() => { setSelectedFile(null); if(fileInputRef.current) fileInputRef.current.value=''; }}
                className="text-[var(--primary)] hover:text-[var(--error)]"
            >
                <X size={14} />
            </button>
        </div>
      )}

      {/* items-end: Butonların hep en altta kalmasını sağlar */}
      <form onSubmit={handleSubmit} className="flex items-end gap-2">
        
        {/* Dosya Butonu */}
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="p-3 text-[var(--secondary)] hover:text-[var(--primary)] hover:bg-[color-mix(in_srgb,var(--primary)_8%,var(--surface))] rounded-full transition-colors shrink-0 mb-[2px]"
        >
          <Paperclip size={20} />
        </button>
        <input 
            type="file" 
            ref={fileInputRef} 
            onChange={(e) => { if (e.target.files?.[0]) setSelectedFile(e.target.files[0]); }}
            className="hidden" 
            accept="image/*,video/*,application/pdf"
        />

        {/* INPUT KUTUSU */}
        <div className={`
            flex-1 bg-[color-mix(in_srgb,var(--text)_4%,var(--surface))] rounded-2xl overflow-hidden transition-all duration-200
            border border-[var(--border)] 
            focus-within:border-[color-mix(in_srgb,var(--primary)_35%,var(--surface))] focus-within:bg-[var(--surface)]
            focus-within:ring-0 focus-within:shadow-sm
        `}>
            <textarea
              ref={textareaRef}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Bir mesaj yazın..."
              className="w-full p-3 bg-transparent text-[var(--text)] placeholder:text-[var(--secondary)] resize-none scrollbar-hide !outline-none focus:ring-0 block leading-normal"
              rows={1}
              style={{ minHeight: "48px", maxHeight: "76px" }} 
            />
        </div>

        {/* Gönder Butonu */}
        <button
          type="submit"
          disabled={isSending || isOverLimit || (!content.trim() && !selectedFile)}
          className={`p-3 rounded-full mb-[2px] transition-all duration-200 flex items-center justify-center shrink-0
            ${(isSending || isOverLimit || (!content.trim() && !selectedFile))
              ? 'bg-[color-mix(in_srgb,var(--text)_4%,var(--surface))] text-[var(--secondary)] cursor-not-allowed' 
              : 'bg-[var(--primary)] hover:bg-[var(--primary)] text-[var(--on-primary,#fff)] shadow-sm hover:shadow-md transform hover:-translate-y-0.5'
            }`}
        >
          {isSending ? (
            <div className="w-5 h-5 border-2 border-[var(--border)] border-t-[var(--border)] rounded-full animate-spin" />
          ) : (
            <Send size={20} />
          )}
        </button>
      </form>
    </div>
  );
}
