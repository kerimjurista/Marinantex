-- Haberlerde okundu ve kaydedildi durumu. Kişi yalnızca kendi kayıtlarını görür.
create table if not exists public.office_news_interactions (
  user_id uuid not null references public.profiles(id) on delete cascade,
  news_id text not null check (length(news_id) between 3 and 180),
  is_read boolean not null default false,
  is_saved boolean not null default false,
  share_count int not null default 0 check (share_count >= 0),
  last_shared_at timestamptz,
  title text check (length(title) <= 500),
  source text check (length(source) <= 200),
  source_url text check (source_url ~ '^https://' and length(source_url) <= 1000),
  updated_at timestamptz not null default now(),
  primary key (user_id, news_id)
);
create index if not exists office_news_interactions_saved
  on public.office_news_interactions (user_id, updated_at desc) where is_saved;
alter table public.office_news_interactions enable row level security;
revoke all on public.office_news_interactions from public, anon, authenticated;
grant select, insert, update on public.office_news_interactions to authenticated;
grant select, insert, update, delete on public.office_news_interactions to service_role;
drop policy if exists office_news_interactions_own on public.office_news_interactions;
create policy office_news_interactions_own on public.office_news_interactions
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Profil satırında telefon ve adres de var. Önceki kural, giriş yapan herkese bütün büroların
-- profillerini açıyordu. Artık kişi kendini, ekip kendi bürosunu, müvekkil bürosunun ekibini görür;
-- ortak bir dosya varsa taraflar da birbirini görür.
create or replace function lexlieu_access.can_see_profile(target uuid, target_bureau uuid, target_role text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select target = auth.uid()
    or exists (
      select 1 from public.profiles me
      where me.id = auth.uid() and me.bureau_id = target_bureau
        and (me.role::text in ('lawyer', 'assistant') or target_role in ('lawyer', 'assistant'))
    )
    or exists (
      select 1 from public.cases c
      where target in (c.client_id, c.lawyer_id)
        and (auth.uid() in (c.client_id, c.lawyer_id) or c.bureau_id = (
          select me.bureau_id from public.profiles me
          where me.id = auth.uid() and me.role::text in ('lawyer', 'assistant')
        ))
    )
$$;
revoke all on function lexlieu_access.can_see_profile(uuid, uuid, text) from public, anon;
grant execute on function lexlieu_access.can_see_profile(uuid, uuid, text) to authenticated;
drop policy if exists profiles_select_public_social on public.profiles;
drop policy if exists profiles_select_scope on public.profiles;
create policy profiles_select_scope on public.profiles
  for select to authenticated
  using (lexlieu_access.can_see_profile(id, bureau_id, role::text));

notify pgrst, 'reload schema';
