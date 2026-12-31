-- Oturumsuz ziyaretçiye ve başka büroların üyelerine açık kalan okuma yolları kapanır.
-- Sunucu (service_role) erişimi değişmez. Veri silinmez.

-- 1) Yapay zekâ kayıtlarını gösteren görünümler satır kurallarını atlıyor ve oturumsuz okunabiliyordu.
do $$
declare item text;
begin
  foreach item in array array[
    'cost_daily_summary', 'document_citations_view', 'document_citations_view_backup_20260222155155',
    'rag_audit_trace_v1', 'rag_observability_v1', 'ragas_quality_trend',
    'saved_output_citation_snapshots', 'tool_call_errors', 'tool_call_summary'
  ] loop
    if to_regclass('public.' || item) is not null then
      execute format('alter view public.%I set (security_invoker = true)', item);
      execute format('revoke all on public.%I from public, anon, authenticated', item);
    end if;
  end loop;
  -- Sosyal akış bu ikisini okur; yalnızca yazma yetkisi kalkar.
  foreach item in array array['posts_with_stats', 'comments_with_stats'] loop
    if to_regclass('public.' || item) is not null then
      execute format('revoke insert, update, delete, truncate, references, trigger on public.%I from public, anon, authenticated', item);
    end if;
  end loop;
end $$;

-- 2) Arama işlevleri sahibinin yetkisiyle çalışıp bütün büroların belgelerini döndürebiliyordu.
--    Artık çağıranın yetkisiyle çalışır; oturumsuz çağrılamaz.
do $$
declare item record;
begin
  for item in
    select p.oid::regprocedure as signature
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in (
        'hybrid_legal_search', 'hybrid_lehe_kanun_search', 'hybrid_rrf_search', 'get_must_cite_documents',
        'rag_v3_doc_shortlist', 'rag_v3_match_chunks', 'rag_v3_match_chunks_dense',
        'rag_v3_match_chunks_sparse', 'rag_v3_match_chunks_legal_exact', 'reranking_domain_stats'
      )
  loop
    execute format('alter function %s security invoker', item.signature);
    execute format('revoke execute on function %s from public, anon', item.signature);
    execute format('grant execute on function %s to authenticated, service_role', item.signature);
  end loop;

  -- Oturumsuz çağrıda sahiplik kontrolü atlanıyordu.
  for item in
    select p.oid::regprocedure as signature
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('create_saved_output_version', 'handle_vote_transaction', 'increment_counter', 'increment_persuasion')
  loop
    execute format('revoke execute on function %s from public, anon', item.signature);
    execute format('grant execute on function %s to authenticated, service_role', item.signature);
  end loop;
end $$;

-- 3) İşlem kayıtlarını herhangi bir bürodaki avukat okuyabiliyordu; artık yalnızca kendi bürosununkiler.
drop policy if exists app_audit_logs_bureau_scope on public.app_audit_logs;
create policy app_audit_logs_bureau_scope on public.app_audit_logs
  as restrictive for select to authenticated
  using (
    actor_user_id = (select auth.uid())
    or actor_user_id in (
      select member.id from public.profiles member
      where member.bureau_id = (select me.bureau_id from public.profiles me where me.id = (select auth.uid()))
    )
  );

-- 4) Müvekkil mesajlarını herhangi bir bürodaki avukat okuyup değiştirebilirdi.
--    Uygulama bunları yalnızca sunucudan okur ve yazar. Müvekkil mesajı tarayıcıya kapanır;
--    sosyal yazışmalar (conversation_id dolu) kendi kurallarında kalır.
drop policy if exists messages_client_server_only on public.messages;
create policy messages_client_server_only on public.messages
  as restrictive for all to anon, authenticated
  using (client_id is null and conversation_id is not null)
  with check (client_id is null and conversation_id is not null);

drop policy if exists message_deliveries_server_only on public.message_deliveries;
create policy message_deliveries_server_only on public.message_deliveries
  as restrictive for all to anon, authenticated
  using (false)
  with check (false);
