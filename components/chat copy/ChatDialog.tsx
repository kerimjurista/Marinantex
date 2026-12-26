'use client'

import InlineImage from 'next/image';
import { useState, useEffect } from 'react';
import { X, Maximize2, Minimize2, Loader2, Minus, ArrowLeft } from 'lucide-react'; // ✅ ArrowLeft eklendi
import { motion, AnimatePresence } from 'framer-motion';
import ChatWindow from './ChatWindow';
import { getMessages, startConversation } from '@/app/actions/chat';
import Link from 'next/link';

interface ChatDialogProps {
  isOpen: boolean;
  onClose: () => void;
  recipientId: string;
  recipientName: string;
  recipientAvatar?: string;
  currentUser: { id: string };
}

export default function ChatDialog({ isOpen, onClose, recipientId, recipientName, recipientAvatar, currentUser }: ChatDialogProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [initialMessages, setInitialMessages] = useState<import('./MessageList').ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (isOpen && currentUser && !conversationId) {
      setLoading(true);
      const initChat = async () => {
        try {
          const convId = await startConversation(recipientId);
          setConversationId(convId);
          const msgs = await getMessages(convId, 0);
          setInitialMessages(msgs);
        } catch (error) {
          console.error("Chat başlatılamadı:", error);
        } finally {
          setLoading(false);
        }
      };
      initChat();
    }
  }, [isOpen, recipientId, currentUser, conversationId]);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0, y: 100, scale: 0.95 }}
          animate={{ 
            opacity: 1, 
            y: isMinimized ? 'calc(100% - 60px)' : 0, 
            scale: 1,
          }}
          exit={{ opacity: 0, y: 100, scale: 0.95 }}
          transition={{ type: "spring", damping: 25, stiffness: 300 }}
          className={`fixed bottom-0 right-0 bg-[var(--surface)] shadow-2xl border-x border-t border-[var(--border)] overflow-hidden flex flex-col ${
            isExpanded ? 'inset-0 z-[70]' : 'z-[60] h-[500px] max-h-[calc(100dvh-1rem)] w-full rounded-t-3xl sm:right-4 sm:w-96'
          }`}
        >
          {/* --- HEADER --- */}
          <div 
            className="flex items-center justify-between p-3 bg-[var(--surface)] border-b border-[var(--border)] cursor-pointer select-none"
            onClick={() => {
                if(isMinimized) setIsMinimized(false);
            }}
          >
            {/* SOL TARAF: Geri Butonu + Profil */}
            <div className="flex items-center gap-2">
                {/* ✅ GERİ DÖN BUTONU */}
                <button 
                    onClick={(e) => { 
                        e.stopPropagation(); 
                        onClose(); // Pencereyi kapatır, böylece alttaki Inbox görünür
                    }}
                    className="p-1.5 -ml-1 text-[var(--secondary)] hover:text-[var(--secondary)] hover:bg-[color-mix(in_srgb,var(--text)_4%,var(--surface))] rounded-full transition-colors"
                    title="Geri Dön (Inbox)"
                >
                    <ArrowLeft size={20} />
                </button>

                {/* PROFİL LİNKİ */}
                <Link 
                    href={`/profile/${recipientId}`}
                    className="flex items-center gap-3 group"
                    onClick={(e) => e.stopPropagation()} 
                >
                   <div className="relative">
                       {recipientAvatar ? (
                           <InlineImage unoptimized width={96} height={96} src={recipientAvatar} className="w-9 h-9 rounded-full object-cover border border-[var(--border)] group-hover:opacity-80 transition-opacity" alt="" />
                       ) : (
                           <div className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border)] text-sm font-semibold text-[var(--secondary)]">
                             {recipientName?.[0]?.toLocaleUpperCase('tr')}
                           </div>
                       )}
                   </div>
                   <div>
                       <h3 className="text-sm font-bold text-[var(--text)] group-hover:text-[var(--primary)] transition-colors underline-offset-2 group-hover:underline">
                            {recipientName}
                       </h3>
                       <span className="text-[11px] text-[var(--secondary)] block leading-none mt-0.5 no-underline">
                           {isMinimized ? 'Açmak için tıkla' : ''}
                       </span>
                   </div>
                </Link>
            </div>

            {/* SAĞ TARAF: Pencere Kontrolleri */}
            <div className="flex items-center gap-1">
                <button 
                    onClick={(e) => { e.stopPropagation(); setIsMinimized(!isMinimized); setIsExpanded(false); }}
                    className="p-1.5 text-[var(--secondary)] hover:text-[var(--primary)] hover:bg-[color-mix(in_srgb,var(--primary)_8%,var(--surface))] rounded-full transition-colors"
                    title="Aşağı İndir"
                >
                    <Minus size={18} />
                </button>

                {!isMinimized && (
                    <button 
                        onClick={(e) => { e.stopPropagation(); setIsExpanded(!isExpanded); }}
                        className="p-1.5 text-[var(--secondary)] hover:text-[var(--primary)] hover:bg-[color-mix(in_srgb,var(--primary)_8%,var(--surface))] rounded-full transition-colors"
                        title={isExpanded ? "Küçült" : "Tam Ekran"}
                    >
                        {isExpanded ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
                    </button>
                )}

                <button 
                    onClick={(e) => { e.stopPropagation(); onClose(); }}
                    className="p-1.5 text-[var(--secondary)] hover:text-[var(--error)] hover:bg-[color-mix(in_srgb,var(--error)_8%,var(--surface))] rounded-full transition-colors"
                    title="Kapat"
                >
                    <X size={18} />
                </button>
            </div>
          </div>

          {/* --- CONTENT --- */}
          <div className={`flex-1 bg-[var(--surface)] relative overflow-hidden ${isMinimized ? 'hidden' : 'flex flex-col'}`}>
            {loading ? (
                <div className="h-full flex flex-col items-center justify-center text-[var(--secondary)] gap-3">
                    <Loader2 className="animate-spin text-[var(--primary)]" size={32} />
                    <p className="text-xs font-medium">Sohbet yükleniyor...</p>
                </div>
            ) : (
                conversationId && (
                    <ChatWindow 
                        conversationId={conversationId} 
                        initialMessages={initialMessages} 
                        currentUser={currentUser} 
                        className="h-full w-full" 
                    />
                )
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}