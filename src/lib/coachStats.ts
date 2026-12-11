// Coach area → Stats + Downloads (Kyle 2026-12-11: "they wil also need a stat page so they can analyze the stats - also
// give them the ability to download their roster, schedule, results, or entire season"). This season's duals of one
// school, every bout from its side, and each wrestler's numbers: the record from every bout, and the scoring stats
// (takedowns, escapes, ...) from the bouts scored with a log (dual_meet_matches.bout_actions; 20261211_bout_stats.sql).
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { getWorkingSeason } from '@/lib/season-context'
import type { Program } from '@/lib/auth/coachAccess'
import { aggregateSeason } from '@/lib/coachStatsCore'
export * from '@/lib/coachStatsCore'

export async function seasonStats(program: Program, school: number) {
  const db = createSupabaseAdmin()
  const side = program === 'F' ? 'girls' : 'boys'
  const T = program === 'F' ? { dm: 'dual_meets_girls', dmm: 'dual_meet_matches_girls' } : { dm: 'dual_meets', dmm: 'dual_meet_matches' }
  const season = await getWorkingSeason(program)
  const { data: dualRows } = await db.from(T.dm).select('*').eq('season_id', season.id).or(`team1_school_id.eq.${school},team2_school_id.eq.${school}`).order('meet_date')
  const duals = dualRows ?? []
  const ids = duals.map(d => d.id as string)
  const bouts: Record<string, unknown>[] = []
  for (let i = 0; i < ids.length; i += 100) {
    const { data } = await db.from(T.dmm).select('*').in('dual_meet_id', ids.slice(i, i + 100))
    bouts.push(...(data ?? []))
  }
  const wIds = [...new Set(bouts.flatMap(b => [b.wrestler_a_id, b.wrestler_b_id]).filter(Boolean))] as string[]
  const nm = new Map<string, string>()
  for (let i = 0; i < wIds.length; i += 300) {
    const { data } = await db.from('wrestlers').select('id, first_name, last_name').in('id', wIds.slice(i, i + 300))
    for (const w of data ?? []) nm.set(w.id, `${w.first_name ?? ''} ${w.last_name ?? ''}`.trim())
  }
  const schoolIds = [...new Set(duals.flatMap(d => [d.team1_school_id, d.team2_school_id]))]
  const { data: sch } = schoolIds.length ? await db.from(`${side}_schools`).select('school_id, display_name').in('school_id', schoolIds) : { data: [] }
  const sn = new Map((sch ?? []).map(s => [s.school_id as number, s.display_name as string]))
  return aggregateSeason(season.label, school, duals, bouts, nm, sn)
}
