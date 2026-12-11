// Coaches Corner (Kyle 2026-12-11): "this is where coaches can post and pin messages to their fans or approved parents".
// A post is public (anyone on the school page, once that's live) or team-only (fans the coach approved:
// school_team_members). Followers are fans who follow the school (users.followed_school_ids, or it's their school).
import type { SupabaseClient } from '@supabase/supabase-js'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, any, any>
export type CoachPost = { id: number; school_id: number; program: 'M' | 'F'; title: string; body: string; audience: 'public' | 'team'
  pinned: boolean; author_name: string | null; created_at: string; updated_at: string }

/** an email a coach can recognize without the whole address being shown: jsmith@gmail.com → js***@gmail.com */
export const maskEmail = (e: string | null | undefined) => {
  if (!e) return null
  const [u, d] = e.split('@')
  return `${u.slice(0, 2)}${'*'.repeat(Math.max(1, Math.min(4, u.length - 2)))}@${d}`
}

/** the school's followers: every account that follows it or calls it their school */
export async function schoolFollowers(db: Db, schoolId: number): Promise<{ id: string; username: string | null }[]> {
  const out: { id: string; username: string | null }[] = []
  for (let from = 0; ; from += 1000) {
    const { data } = await db.from('users').select('id, username').or(`followed_school_ids.cs.{${schoolId}},primary_school_id.eq.${schoolId}`).order('id').range(from, from + 999)
    out.push(...(data ?? []))
    if (!data || data.length < 1000) break
  }
  return out
}
