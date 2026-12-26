'use client';

import { Notification } from '@/app/types/notification';
import { formatDistanceToNow } from 'date-fns';
import { tr } from 'date-fns/locale';
import { useRouter } from 'next/navigation';
import { Heart, MessageCircle, UserPlus, Zap } from 'lucide-react';
import Image from 'next/image';

interface NotificationItemProps {
  notification: Notification;
  onRead: () => void;
}

export const NotificationItem = ({ notification, onRead }: NotificationItemProps) => {
  const router = useRouter();
  const { actor, type, created_at, is_read, resource_id, resource_type } = notification;
  const navigate = (href: string) => router.push(href as never);

  // 1. Tipine Göre İkon ve Renk Seçimi
  const getIcon = () => {
    switch (type) {
      case 'like': return <Heart size={14} className="text-[var(--on-primary,#fff)] fill-white" />;
      case 'comment': return <MessageCircle size={14} className="text-[var(--on-primary,#fff)] fill-white" />;
      case 'follow': return <UserPlus size={14} className="text-[var(--on-primary,#fff)] fill-white" />;
      case 'reply': return <MessageCircle size={14} className="text-[var(--on-primary,#fff)] fill-white" />;
      default: return <Zap size={14} className="text-[var(--on-primary,#fff)]" />;
    }
  };

  const getIconBgColor = () => {
    switch (type) {
      case 'like': return 'bg-[var(--error)]';
      case 'comment': case 'reply': return 'bg-[var(--primary)]';
      case 'follow': return 'bg-[var(--primary)]';
      default: return 'bg-[color-mix(in_srgb,var(--text)_12%,var(--surface))]';
    }
  };

  // 2. Tipine Göre Mesaj Metni
  const getMessage = () => {
    switch (type) {
      case 'like': return <span>gönderini beğendi.</span>;
      case 'comment': return <span>bir yorum yaptı: &quot;...&quot;</span>;
      case 'reply': return <span>yorumuna yanıt verdi.</span>;
      case 'follow': return <span>seni takip etmeye başladı.</span>;
      default: return <span>bir etkileşimde bulundu.</span>;
    }
  };

  // 3. Akıllı Yönlendirme (Smart Navigation)
  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation(); // Parent tıklamalarını engelle
    onRead(); // Okundu işaretle

    // Yönlendirme Mantığı
    if (type === 'follow' && notification.actor_id) {
        navigate(`/profile/${notification.actor_id}`);
    } else if ((type === 'like' || type === 'comment' || type === 'reply') && resource_id) {
        navigate(`/post/${resource_id}`);
    } else if (resource_type === 'poll' && resource_id) {
        navigate(`/poll/${resource_id}`);
    } else if (resource_type === 'question' && resource_id) {
        navigate(`/questions/${resource_id}`);
    }
  };

  return (
    <div 
      onClick={handleClick}
      className={`
        relative flex items-center gap-4 p-4 cursor-pointer transition-all border-b border-[var(--border)] last:border-none
        ${!is_read ? 'bg-[color-mix(in_srgb,var(--primary)_8%,var(--surface))]' : 'bg-[var(--surface)] hover:bg-[color-mix(in_srgb,var(--text)_4%,var(--surface))]'}
      `}
    >
      {/* Sol Taraf: Avatar ve İkon Rozeti */}
      <div className="relative flex-shrink-0">
        <div className="w-12 h-12 relative rounded-full overflow-hidden border border-[var(--border)]">
           {actor?.avatar_url ? (
           <Image unoptimized 
             src={actor.avatar_url} 
             alt={actor.username || 'User'} 
             fill 
             className="object-cover"
           />
           ) : (
             <span className="flex h-full w-full items-center justify-center bg-[color-mix(in_srgb,var(--text)_4%,var(--surface))] font-bold text-[var(--secondary)]">{actor?.username?.[0]?.toUpperCase() || '?'}</span>
           )}
        </div>
        {/* İkon Rozeti (Sağ Alt) */}
        <div className={`absolute -bottom-1 -right-1 w-6 h-6 rounded-full border-2 border-[var(--border)] flex items-center justify-center ${getIconBgColor()}`}>
           {getIcon()}
        </div>
      </div>

      {/* Orta Taraf: Metin */}
      <div className="flex-1 min-w-0">
        <p className="text-sm text-[var(--text)] leading-snug">
          <span className="font-bold text-[var(--text)] mr-1">{actor?.username}</span>
          {getMessage()}
        </p>
        <p className="text-xs text-[var(--secondary)] mt-1 font-medium">
          {formatDistanceToNow(new Date(created_at), { addSuffix: true, locale: tr })}
        </p>
      </div>

      {/* Sağ Taraf: Okunmamış İşareti veya Takip Butonu */}
      {!is_read && (
        <div className="w-2.5 h-2.5 bg-[var(--primary)] rounded-full flex-shrink-0"></div>
      )}
    </div>
  );
};
