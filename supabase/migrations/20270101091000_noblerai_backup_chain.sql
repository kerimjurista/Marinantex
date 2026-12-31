-- Noblerai yedek zinciri: Gemma'nın durum satırı ve ana modelin neden kullanılamadığı.
insert into public.hai_health(provider) values ('gemma') on conflict (provider) do nothing;
alter table public.hai_usage add column if not exists fallback_reason text;
notify pgrst,'reload schema';
