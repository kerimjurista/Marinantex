-- Çalışma ve tahsilat kayıtları: dosya başına ücret, masraf ve tahsilat.
-- Yalnızca sunucu okur ve yazar; tarayıcıdan doğrudan erişim yoktur.
create table if not exists public.time_billing_entries (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.cases(id) on delete cascade,
  kind text not null check (kind in ('ucret', 'masraf', 'tahsilat')),
  entry_date date not null,
  minutes int check (minutes between 1 and 1440),
  amount numeric(14, 2) not null check (amount >= 0),
  note text not null check (length(trim(note)) between 1 and 300),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists time_billing_entries_case on public.time_billing_entries (case_id, entry_date desc);
alter table public.time_billing_entries enable row level security;
revoke all on public.time_billing_entries from public, anon, authenticated;
grant select, insert, update, delete on public.time_billing_entries to service_role;

-- Ofis akışı ve duyurular yalnızca aynı büronun ekibine açılır.
-- Önceki kurallar, herhangi bir bürodaki avukat veya asistana bütün büroların kayıtlarını açıyordu.
drop policy if exists feed_posts_bureau_scope on public.feed_posts;
create policy feed_posts_bureau_scope on public.feed_posts
  as restrictive for all to authenticated
  using (
    author_id in (
      select member.id from public.profiles member
      where member.bureau_id = (select me.bureau_id from public.profiles me where me.id = (select auth.uid()))
    )
  );

drop policy if exists feed_comments_bureau_scope on public.feed_comments;
create policy feed_comments_bureau_scope on public.feed_comments
  as restrictive for all to authenticated
  using (
    author_id in (
      select member.id from public.profiles member
      where member.bureau_id = (select me.bureau_id from public.profiles me where me.id = (select auth.uid()))
    )
  );

drop policy if exists office_broadcasts_bureau_scope on public.office_broadcasts;
create policy office_broadcasts_bureau_scope on public.office_broadcasts
  as restrictive for select to authenticated
  using (
    sender_id = (select auth.uid())
    or sender_id in (
      select member.id from public.profiles member
      where member.bureau_id = (select me.bureau_id from public.profiles me where me.id = (select auth.uid()))
    )
  );
