// Parent scorers (Kyle 2026-12-11: "give coaches the ability to give parents scoring access as well ... so that their
// scores can post live"). A parent the program approved (school_team_members, status approved) with can_score on may live
// score the program's matches at /score/{school}/{side}, through the coach score / live / wrestlers-at-weight routes —
// the proxy lets any signed-in account reach those three (SCORER_APIS), and each route checks requireScorer. A parent
// submits the results too (Kyle 2026-12-11: "these aren't official so just let a parent submit them").
import { asScoreMode } from '@/lib/scoreModes'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { createSupabaseServer } from '@/lib/supabase/server'
import { requireCoach, type Coach, type Program, type ScoreMode } from '@/lib/auth/coachAccess'

export const SCORER_APIS = ['/api/coach/score', '/api/coach/live', '/api/coach/wrestlers-at-weight']
export type Scorer = Coach & { parent: boolean }

/** the programs this signed-in account may score as a parent */
export async function parentScoring(userId: string): Promise<{ school_id: number; program: Program }[]> {
  const { data, error } = await createSupabaseAdmin().from('school_team_members').select('school_id, program').eq('user_id', userId).eq('status', 'approved').eq('can_score', true)
  if (error) return []
  return (data ?? []).filter(r => r.program === 'M' || r.program === 'F') as { school_id: number; program: Program }[]
}

/** a coach of the program (or an admin), else a parent switched on to score it; null otherwise */
export async function requireScorer(schoolId: number, program: Program | null): Promise<Scorer | null> {
  const c = await requireCoach(schoolId, program)
  if (c) return { ...c, parent: false }
  if (!Number.isInteger(schoolId) || (program !== 'M' && program !== 'F')) return null
  const { data: { user } } = await (await createSupabaseServer()).auth.getUser()
  if (!user) return null
  if (!(await parentScoring(user.id)).some(a => a.school_id === schoolId && a.program === program)) return null
  // Whizzer Scoring 101 first (Kyle 2026-12-14): an approved parent scores only once the course is done and accepted
  if (!user.user_metadata?.score_course_done) return null
  const m = user.user_metadata?.scoring_mode
  return { userId: user.id, email: user.email ?? null, isAdmin: false, access: [], scoringMode: asScoreMode(m), parent: true }
}
