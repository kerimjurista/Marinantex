'use server';

import { memberProfile, socialMembers, type MemberProfile } from '@/lib/social/members.server';
import type { SocialMember } from '@/lib/social/members';
import { createClient } from '@/utils/supabase/server';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

async function viewerId(): Promise<string | null> {
  const { data } = await (await createClient()).auth.getUser();
  return data.user?.id ?? null;
}

export async function getMembers(ids: string[]): Promise<Record<string, SocialMember>> {
  const viewer = await viewerId();
  if (!viewer || !Array.isArray(ids)) return {};
  return Object.fromEntries(
    await socialMembers(
      viewer,
      ids.filter((id) => UUID.test(id)),
    ),
  );
}

export async function getMemberProfile(id: string): Promise<MemberProfile | null> {
  const viewer = await viewerId();
  return viewer && UUID.test(id) ? memberProfile(viewer, id) : null;
}
