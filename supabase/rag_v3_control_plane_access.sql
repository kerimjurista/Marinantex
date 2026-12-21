-- Only the server-side RAG repository needs this table.
alter table public.rag_v3_control_plane enable row level security;
revoke all privileges on table public.rag_v3_control_plane from anon, authenticated;
