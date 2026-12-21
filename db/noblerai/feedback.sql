begin;
alter table public.hai_turns add column if not exists feedback_reason text,add column if not exists feedback_at timestamptz;
alter table public.hai_personal_turns add column if not exists feedback_reason text,add column if not exists feedback_at timestamptz;
commit;
