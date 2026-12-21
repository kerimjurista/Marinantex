# Supabase Usage Audit (Repo)

## Feature Usage

- Auth: **YES**
  - `app/(auth)/actions.ts`
  - `app/auth/callback/route.ts`
  - `components/auth/*`
  - `middleware.ts`
- Database (PostgREST/RPC): **YES**
  - widespread `supabase.from(...)` and `supabase.rpc(...)`
- Storage: **YES**
  - `components/CreatePost.tsx` -> `post-attachments`
  - `components/CreatePostWrapper.tsx` -> `post-attachments`
  - `app/actions/chat.ts` -> `chat-files`
  - `backend/application/services/rag_v3_service.py` -> bucket default `rag-v3-raw`
- Realtime: **YES**
  - `components/CommentSection.tsx`
  - `components/MuzakereSection.tsx`
  - `app/lounge/page.tsx`
- Edge Functions: **NO**
  - codebase içinde `supabase.functions.*` çağrısı yok

## Supabase Env Variables Detected

- Frontend/public:
  - `NEXT_PUBLIC_SUPABASE_URL`
  - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- Server-only:
  - `SUPABASE_SERVICE_ROLE_KEY`
  - `SUPABASE_SERVICE_KEY` (legacy fallback)
- Backend/scripts:
  - `SUPABASE_URL`
  - `SUPABASE_SERVICE_KEY`
  - `DATABASE_URL`

## Managed Supabase Specific References Found

- `.env.local` (tracked local env):
  - `NEXT_PUBLIC_SUPABASE_URL` managed project URL
  - `DATABASE_URL` managed DB host
- Legacy template/docs references were updated to self-hosted equivalents in this migration.
