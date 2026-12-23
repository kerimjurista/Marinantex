-- UDF Editörü: kullanıcının hazır paragrafları ve kendi şablonları. Yalnızca sunucu yazar; tarayıcıdan doğrudan erişim yoktur.
-- Yalnızca yeni nesne ekler, var olan tablo ve verilere dokunmaz.
create table public.udf_library (
  id uuid primary key,
  owner uuid not null references auth.users(id) on delete cascade,
  bureau uuid not null references public.bureaus(id) on delete cascade,
  kind text not null check (kind in ('paragraph', 'template')),
  name text not null check (length(name) between 1 and 160),
  content jsonb not null check (jsonb_typeof(content) = 'object'),
  saved_at timestamptz not null default now()
);
create index udf_library_list on public.udf_library(owner, bureau, kind, saved_at desc);

alter table public.udf_library enable row level security;
revoke all on public.udf_library from public, anon, authenticated;
grant select, insert, update, delete on public.udf_library to service_role;
notify pgrst, 'reload schema';
