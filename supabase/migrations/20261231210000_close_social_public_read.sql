-- Kapatılan sosyal bölümün tabloları, görünümleri ve işlevleri oturumsuz ziyaretçiye kapanır.
-- Sunucu (service_role) erişimi değişmez. Veri silinmez.

-- 1) "Herkes okuyabilir" kuralları yalnız oturum açmış kullanıcıya uygulanır.
do $$
declare item record;
begin
  for item in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and policyname like '%\_select\_all\_social'
      and permissive = 'PERMISSIVE'
      and cmd = 'SELECT'
      and qual = 'true'
  loop
    execute format('alter policy %I on %I.%I to authenticated', item.policyname, item.schemaname, item.tablename);
  end loop;
end $$;

-- 2) İki görünüm satır kurallarını atlıyordu; artık okuyanın yetkisiyle çalışır.
do $$
declare item text;
begin
  foreach item in array array['posts_with_stats', 'comments_with_stats'] loop
    if to_regclass('public.' || item) is not null then
      execute format('alter view public.%I set (security_invoker = true)', item);
      execute format('revoke all on public.%I from public, anon', item);
    end if;
  end loop;
end $$;

-- 3) Sahibinin yetkisiyle çalışan sosyal işlevler oturumsuz çağrılamaz.
do $$
declare item record;
begin
  for item in
    select p.oid::regprocedure as signature
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('fetch_feed_candidates', 'get_debate_feed', 'get_or_create_dm', 'handle_reaction')
  loop
    execute format('revoke execute on function %s from public, anon', item.signature);
    execute format('grant execute on function %s to authenticated, service_role', item.signature);
  end loop;
end $$;

-- 4) İşlem kaydına kullanıcı yalnız kendi adına satır ekleyebilir; başkasının adına kayıt düşülemez.
drop policy if exists app_audit_logs_own_actor on public.app_audit_logs;
create policy app_audit_logs_own_actor on public.app_audit_logs
  as restrictive for insert to authenticated
  with check (actor_user_id = (select auth.uid()));
