-- Preserve recorded answers. Restore by renaming the archived columns back.
begin;
alter table public.hai_turns rename column feedback_reason to archived_feedback_reason;
alter table public.hai_turns rename column feedback_at to archived_feedback_at;
alter table public.hai_personal_turns rename column feedback_reason to archived_feedback_reason;
alter table public.hai_personal_turns rename column feedback_at to archived_feedback_at;
commit;
