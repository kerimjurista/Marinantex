'use client';

import { Notification } from '@/app/types/notification';
import { NotificationItem } from './NotificationItem';
import { Loader2 } from 'lucide-react';

interface NotificationListProps {
  notifications: Notification[];
  loading: boolean;
  hasMore: boolean;
  onLoadMore: () => void;
  onMarkRead: (id: string) => void;
}

export const NotificationList = ({ notifications, loading, hasMore, onLoadMore, onMarkRead }: NotificationListProps) => {
  
  if (loading && notifications.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-[var(--secondary)]">
        <Loader2 className="animate-spin mb-2" size={24} />
        <p className="text-sm">Bildirimler yükleniyor...</p>
      </div>
    );
  }

  if (notifications.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
        <div className="w-16 h-16 bg-[color-mix(in_srgb,var(--text)_4%,var(--surface))] rounded-full flex items-center justify-center mb-4">
           <span className="text-3xl">📭</span>
        </div>
        <h3 className="text-[var(--text)] font-bold text-lg">Henüz bildirim yok</h3>
        <p className="text-[var(--secondary)] text-sm mt-2 max-w-xs">
          Başkalarıyla etkileşime geçtiğinde veya paylaşımlarına yorum geldiğinde burada göreceksin.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col pb-20 lg:pb-0">
      {notifications.map((note) => (
        <NotificationItem 
          key={note.id} 
          notification={note} 
          onRead={() => onMarkRead(note.id)} 
        />
      ))}

      {hasMore && (
        <button
          onClick={onLoadMore}
          disabled={loading}
          className="w-full py-4 text-sm font-medium text-[var(--primary)] hover:text-[var(--primary)] hover:bg-[color-mix(in_srgb,var(--text)_4%,var(--surface))] transition-colors border-t border-[var(--border)] flex items-center justify-center gap-2"
        >
          {loading && <Loader2 className="animate-spin" size={16} />}
          {loading ? 'Yükleniyor...' : 'Daha Eski Bildirimleri Gör'}
        </button>
      )}
    </div>
  );
};