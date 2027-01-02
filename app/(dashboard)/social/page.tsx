'use client';

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bell, CalendarDays, Home, MessageCircle, Plus, Scale, User } from 'lucide-react';
import { Toaster } from 'react-hot-toast';
import { createClient } from '@/utils/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import PostList from '@/components/PostList';
import CreatePost from '@/components/CreatePost';
import InboxDialog from '@/components/chat copy/InboxDialog';
import { NotificationDrawer } from '@/components/notifications/NotificationDrawer';
import { useNotifications } from '@/hooks/useNotifications';
import CreateDebateModal from '@/components/social/debate/CreateDebateModal';
import DebateList from '@/components/social/debate/DebateList';

const TABS = [
  { id: 'woow', label: 'Akış', icon: Home },
  { id: 'debate', label: 'Münazara', icon: Scale },
  { id: 'events', label: 'Etkinlikler', icon: CalendarDays },
  { id: 'profile', label: 'Paylaşımlarım', icon: User },
] as const;

type Tab = (typeof TABS)[number]['id'];

export default function LexwoowPage() {
  const supabase = useMemo(() => createClient(), []);
  const [userId, setUserId] = useState<string>();
  const [tab, setTab] = useState<Tab>('debate');
  const [refreshKey, setRefreshKey] = useState(0);
  const [inboxOpen, setInboxOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [debateFormOpen, setDebateFormOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const { unreadCount } = useNotifications(userId);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUserId(data.user?.id));
  }, [supabase]);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 500);
    return () => clearTimeout(timer);
  }, [search]);

  function openTab(next: Tab) {
    setTab(next);
    setSearch('');
    setQuery('');
    setRefreshKey((key) => key + 1);
  }

  return (
    <div className="space-y-5">
      <CreateDebateModal
        isOpen={debateFormOpen}
        onClose={() => setDebateFormOpen(false)}
        onCreated={() => setRefreshKey((key) => key + 1)}
      />
      {/* Pencereler menünün de üstünde açılsın diye sayfanın köküne taşınır. */}
      {userId &&
        createPortal(
          <div className="lex-layer">
            <Toaster position="top-center" />
            <InboxDialog isOpen={inboxOpen} onClose={() => setInboxOpen(false)} currentUserId={userId} />
            <NotificationDrawer isOpen={notificationsOpen} onClose={() => setNotificationsOpen(false)} userId={userId} />
          </div>,
          document.body,
        )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="LexWoow bölümleri" className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1 sm:mx-0 sm:px-0">
          {TABS.map(({ id, label, icon: Icon }) => (
            <Button
              key={id}
              variant={tab === id ? 'default' : 'outline'}
              aria-current={tab === id ? 'page' : undefined}
              onClick={() => openTab(id)}
              className="shrink-0 px-4"
            >
              <Icon size={16} aria-hidden />
              {label}
            </Button>
          ))}
        </nav>
        <div className="flex gap-2">
          <Button variant="outline" className="px-4" onClick={() => setInboxOpen(true)}>
            <MessageCircle size={16} aria-hidden />
            Mesajlar
          </Button>
          <Button variant="outline" className="px-4" onClick={() => setNotificationsOpen(true)}>
            <Bell size={16} aria-hidden />
            Bildirimler
            {unreadCount > 0 && (
              <span className="rounded-full bg-[var(--error)] px-1.5 text-xs text-white">{unreadCount}</span>
            )}
          </Button>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-5 max-lg:order-2">
          {tab === 'debate' ? (
            <>
              <Card>
                <CardHeader className="flex flex-wrap items-center justify-between gap-3 !pb-5">
                  <div>
                    <CardTitle>Münazara</CardTitle>
                    <p className="mt-1 text-sm text-[var(--secondary)]">Tarafını seç, görüşünü yaz, meslektaşlarını ikna et.</p>
                  </div>
                  <Button onClick={() => setDebateFormOpen(true)}>
                    <Plus size={16} aria-hidden />
                    Yeni münazara
                  </Button>
                </CardHeader>
              </Card>
              <DebateList key={`${refreshKey}-${query}`} search={query} />
            </>
          ) : (
            <>
              {userId && tab !== 'profile' && <CreatePost userId={userId} />}
              {(tab !== 'profile' || userId) && (
                <PostList
                  key={refreshKey}
                  userId={tab === 'profile' ? userId : undefined}
                  filter={tab === 'events' ? 'events' : 'all'}
                  searchQuery={query}
                />
              )}
            </>
          )}
        </div>

        <aside className="space-y-5 lg:sticky lg:top-24 lg:self-start max-lg:order-1">
          <div>
            <Input
              type="search"
              aria-label="LexWoow içinde ara"
              placeholder={tab === 'debate' ? 'Münazaralarda ara' : 'Paylaşımlarda ara'}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <Card className="max-lg:hidden">
            <CardHeader>
              <CardTitle>LexWoow hakkında</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm leading-relaxed text-[var(--secondary)]">
              <p>Meslektaşlarınla görüş, etkinlik ve anket paylaştığın alan.</p>
              <p>Paylaşımları Lexlieu kullanan bütün bürolar görür. Müvekkil adı ve dosya bilgisi yazma.</p>
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );
}
