-- Upstash yanıt vermezse istek sınırı burada sayılır; bütün sunucular aynı sayacı kullanır.
-- Anahtar özet olarak yazılır: IP adresi veya e-posta tutulmaz. Süresi dolan satırlar kendiliğinden silinir.
create table if not exists public.rate_limit_counters (
  key_hash text primary key,
  hits integer not null,
  reset_at timestamptz not null
);
create index if not exists rate_limit_counters_reset_at on public.rate_limit_counters (reset_at);
alter table public.rate_limit_counters enable row level security;
revoke all on public.rate_limit_counters from public, anon, authenticated;

create or replace function public.consume_rate_limit(p_key_hash text, p_limit integer, p_window_ms bigint)
returns table (allowed boolean, remaining integer, reset_at_ms bigint)
language plpgsql security definer set search_path = '' as $$
declare
  counted integer;
  resets timestamptz;
begin
  if p_key_hash !~ '^[0-9a-f]{64}$' or p_limit < 1 or p_window_ms not between 1000 and 86400000 then
    raise exception 'Geçersiz istek sınırı';
  end if;

  -- Satır kilidi eşzamanlı istekleri sıraya koyar; sınır aşılınca sayaç büyümez.
  insert into public.rate_limit_counters as c (key_hash, hits, reset_at)
  values (p_key_hash, 1, clock_timestamp() + p_window_ms * interval '1 millisecond')
  on conflict (key_hash) do update set
    hits = case when c.reset_at <= clock_timestamp() then 1 else least(c.hits + 1, p_limit + 1) end,
    reset_at = case when c.reset_at <= clock_timestamp() then excluded.reset_at else c.reset_at end
  returning c.hits, c.reset_at into counted, resets;

  delete from public.rate_limit_counters old
  where old.key_hash in (
    select expired.key_hash from public.rate_limit_counters expired
    where expired.reset_at < clock_timestamp() - interval '1 minute'
    order by expired.reset_at limit 20
    for update skip locked
  );

  return query select counted <= p_limit, greatest(p_limit - counted, 0), (extract(epoch from resets) * 1000)::bigint;
end $$;
revoke all on function public.consume_rate_limit(text, integer, bigint) from public, anon, authenticated;
grant execute on function public.consume_rate_limit(text, integer, bigint) to service_role;
