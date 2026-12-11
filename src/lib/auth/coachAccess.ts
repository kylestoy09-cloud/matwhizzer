// The coach area (Kyle 2026-12-11): invite-only school accounts (app_users.role = 'school') run their own program —
// one school, one program (school_access) — from /coach. Admins may open any school's coach area to preview it.
// Every /coach page and /api/coach route calls requireCoach(school, program); src/proxy.ts lets only school accounts
// and admins into /coach at all, and scripts/check-coach-routes.mjs fails the build if a route doesn't check.
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { createSupabaseServer } from '@/lib/supabase/server'

export type Program = 'M' | 'F'
export type CoachSide = 'boys' | 'girls'
export const programOfSide = (s: string): Program | null => (s === 'boys' ? 'M' : s === 'girls' ? 'F' : null)
export const sideOfProgram = (p: Program): CoachSide => (p === 'F' ? 'girls' : 'boys')

// access: 'owner' = the head coach (Mat Whizzer sets them up); 'scorer' = another user the school added (Users page,
// Kyle 2026-12-11); active: the head coach turns the others on and off — an off user can't get in
export type Access = { school_id: number; program: Program; access: 'owner' | 'scorer'; active: boolean }
export type ScoreMode = 'clock' | 'estimate' | 'stats' | 'final'
// scoringMode: how this account scores bouts unless it picks otherwise (Settings; kept on the account, user_metadata)
export type Coach = { userId: string; email: string | null; isAdmin: boolean; access: Access[]; scoringMode: ScoreMode }
const MODES: ScoreMode[] = ['clock', 'estimate', 'stats', 'final']

/** the proxy's check: a school account or an admin */
export async function isCoachOrAdmin(userId: string): Promise<boolean> {
  const { data } = await createSupabaseAdmin().from('app_users').select('role').eq('id', userId).maybeSingle()
  return data?.role === 'school' || data?.role === 'admin'
}

/** the signed-in coach (or admin) and the school programs it controls */
export async function getCoach(): Promise<Coach | null> {
  const { data: { user } } = await (await createSupabaseServer()).auth.getUser()
  if (!user) return null
  const db = createSupabaseAdmin()
  const { data: app } = await db.from('app_users').select('role').eq('id', user.id).maybeSingle()
  const m = user.user_metadata?.scoring_mode
  const scoringMode: ScoreMode = MODES.includes(m) ? m : 'estimate'
  if (app?.role === 'admin') return { userId: user.id, email: user.email ?? null, isAdmin: true, access: [], scoringMode }
  if (app?.role !== 'school') return null
  const first = await db.from('school_access').select('school_id, program, access, active').eq('user_id', user.id)
  let acc = first.data
  // before docs/migrations/20261211_school_users_outreach_todo.sql there is no on/off: everyone is on
  if (first.error) acc = ((await db.from('school_access').select('school_id, program, access').eq('user_id', user.id)).data ?? []).map(a => ({ ...a, active: true }))
  const rows = ((acc ?? []) as Access[]).filter(a => (a.program === 'M' || a.program === 'F') && a.active !== false)
  return { userId: user.id, email: user.email ?? null, isAdmin: false, access: rows, scoringMode }
}

/** the coach, if it may run this school's program (an admin may run any, to preview); null otherwise */
export async function requireCoach(schoolId: number, program: Program | null): Promise<Coach | null> {
  if (!Number.isInteger(schoolId) || (program !== 'M' && program !== 'F')) return null
  const c = await getCoach()
  if (!c) return null
  if (c.isAdmin) return c
  return c.access.some(a => a.school_id === schoolId && a.program === program) ? c : null
}

/** the head coach of this program (or an admin): only they turn the program's other users on and off */
export const isHeadCoach = (c: Coach, schoolId: number, program: Program) =>
  c.isAdmin || c.access.some(a => a.school_id === schoolId && a.program === program && a.access === 'owner')
