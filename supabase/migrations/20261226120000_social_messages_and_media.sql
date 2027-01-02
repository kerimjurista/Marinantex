-- LexWoow: sohbetler, gönderi fotoğrafları ve anket sayıları.
-- Önceki sohbet kuralları kendi kendini sorguladığı için her okuma hata veriyordu (42P17).
-- Yalnızca kuralları, iki dosya alanını ve sayaçları kurar; var olan kayıtları silmez.

-- Sohbetin üyesi miyim? Kural kendi tablosunu sorgulamasın diye ayrı işlevde.
create or replace function public.is_conversation_member(p_conversation text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.conversation_participants cp
    where cp.conversation_id::text = p_conversation and cp.user_id = auth.uid()
  );
$$;
revoke all on function public.is_conversation_member(text) from public, anon;
grant execute on function public.is_conversation_member(text) to authenticated;

-- Sohbete üye eklemek yalnızca get_or_create_dm işlevinin işidir; kişi kendini başkasının sohbetine ekleyemez.
drop policy if exists conversation_participants_insert_member_social on public.conversation_participants;
drop policy if exists conversation_participants_select_own_social on public.conversation_participants;
create policy conversation_participants_select_own_social on public.conversation_participants
  for select to authenticated using (public.is_conversation_member(conversation_id::text));
drop policy if exists conversation_participants_read_mark_social on public.conversation_participants;
create policy conversation_participants_read_mark_social on public.conversation_participants
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke insert, update, delete, truncate on public.conversation_participants from anon, authenticated;
grant update (last_read_at) on public.conversation_participants to authenticated;

drop policy if exists conversations_member_select_social on public.conversations;
create policy conversations_member_select_social on public.conversations
  for select to authenticated using (public.is_conversation_member(id::text));
drop policy if exists conversations_update_member_social on public.conversations;
create policy conversations_update_member_social on public.conversations
  for update to authenticated using (public.is_conversation_member(id::text)) with check (public.is_conversation_member(id::text));

-- Eski kural her avukata bütün büroların mesajlarını açıyordu. Müvekkil mesajlarını sunucu kendi yetkisiyle okur.
drop policy if exists messages_internal_all on public.messages;
drop policy if exists messages_member_select_social on public.messages;
create policy messages_member_select_social on public.messages
  for select to authenticated using (public.is_conversation_member(conversation_id::text));
drop policy if exists messages_member_insert_social on public.messages;
create policy messages_member_insert_social on public.messages
  for insert to authenticated with check (
    sender_id = auth.uid() and sender_user_id = auth.uid()
    and client_id is null and case_id is null
    and public.is_conversation_member(conversation_id::text)
  );

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages')
  then alter publication supabase_realtime add table public.messages; end if;
end $$;

-- Gönderi fotoğrafları bağlantıyla açılır; sohbet dosyalarını yalnızca sohbetin üyeleri açar.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('post-attachments', 'post-attachments', true, 2097152, array['image/jpeg', 'image/png', 'image/webp', 'image/gif']),
  ('chat-files', 'chat-files', false, 10485760, null)
on conflict (id) do nothing;
drop policy if exists post_attachments_own_folder on storage.objects;
create policy post_attachments_own_folder on storage.objects
  for insert to authenticated with check (bucket_id = 'post-attachments' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists chat_files_member_select on storage.objects;
create policy chat_files_member_select on storage.objects
  for select to authenticated using (bucket_id = 'chat-files' and public.is_conversation_member((storage.foldername(name))[1]));
drop policy if exists chat_files_member_insert on storage.objects;
create policy chat_files_member_insert on storage.objects
  for insert to authenticated with check (bucket_id = 'chat-files' and public.is_conversation_member((storage.foldername(name))[1]));

-- Anket sayısını oylar belirler; seçenek satırını kullanıcılar değiştiremez.
create or replace function public.count_poll_votes()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.poll_options o
  set vote_count = (select count(*) from public.poll_votes v where v.option_id = o.id)
  where o.id in (
    case when tg_op <> 'INSERT' then old.option_id end,
    case when tg_op <> 'DELETE' then new.option_id end
  );
  return null;
end $$;
revoke all on function public.count_poll_votes() from public, anon, authenticated;
drop trigger if exists trg_poll_votes_count on public.poll_votes;
create trigger trg_poll_votes_count after insert or update or delete on public.poll_votes
  for each row execute function public.count_poll_votes();

-- Etkinliğe katılım: "Katıl" düğmesinin yazacağı tablo yoktu.
create table if not exists public.event_participants (
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'going' check (status = 'going'),
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index if not exists event_participants_user_idx on public.event_participants (user_id);
alter table public.event_participants enable row level security;
revoke all on public.event_participants from anon, authenticated;
grant select, insert, delete on public.event_participants to authenticated;
drop policy if exists event_participants_own on public.event_participants;
create policy event_participants_own on public.event_participants
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Münazarada kimse başkasının adına oy veremez.
create or replace function public.own_debate_vote_only()
returns trigger language plpgsql set search_path = '' as $$
begin
  if auth.role() in ('anon', 'authenticated') and new.user_id is distinct from auth.uid() then
    raise exception 'Yalnızca kendi adınıza oy verebilirsiniz.';
  end if;
  return new;
end $$;
drop trigger if exists trg_own_debate_vote on public.social_debate_votes;
create trigger trg_own_debate_vote before insert or update on public.social_debate_votes
  for each row execute function public.own_debate_vote_only();
notify pgrst, 'reload schema';
