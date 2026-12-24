-- Yalnızca sunucunun çağırdığı, yazma yapan işlevler herkese açık anahtarla çalıştırılamaz.
-- (create_client_invite_atomic oturum açmamış birinin istediği avukat adına davet üretmesine izin veriyordu.)
do $$
declare f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('create_client_invite_atomic', 'enqueue_document_index', 'prune_old_checkpoints',
                        'rag_v3_activate_index', 'save_rag_output_transaction')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- Görev türü, süre türü, risk ve gizlilik alanları (rag_v2_step30 canlıya uygulanmamış).
-- Yalnızca sütun ekler; var olan görevler varsayılan değerleri alır.
alter table public.office_tasks
  add column if not exists task_type text not null default 'follow_up',
  add column if not exists deadline_type text not null default 'due_date',
  add column if not exists risk_level text not null default 'medium',
  add column if not exists confidentiality_level text not null default 'team',
  add column if not exists metadata jsonb not null default '{}'::jsonb;

notify pgrst, 'reload schema';
