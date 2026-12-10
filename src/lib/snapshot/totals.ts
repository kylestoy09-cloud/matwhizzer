// The Snap Shot's Totals (Kyle 2026-12-08): the day's duals and how their matches ended, and the same for the season
// through that day. Duals only (dual meets of the season; girls jamboree pairings count their bouts, not as duals).
//   duals      dual meets that day (girls: meet_kind 'dual')
//   matches    every weight of the duals, double forfeits included (Kyle 2026-12-08: "so i know the math checks out" —
//              8 duals = 112) — the base for every percentage
//   forfeits   forfeits + medical forfeits
//   pins / techs / majors / decisions — as the End of Season report groups results (src/lib/snapshot/results.ts)
// The rest of the matches (injury defaults, defaults, DQs) are in matches but in no column.
//   doubleForfeits  weights neither team filled (Kyle 2026-12-08: so the weights add up — 8 duals = 112). A weight a dual has
//                   no bout for counts as one too (Kyle 2026-12-08: TrackWrestling's girls sheets leave empty weights off —
//                   Kingsway–PPB girls had 6 bouts that made the whole 12–17), so each dual is all 14 (boys) / 12 (girls).
import type { SupabaseClient } from '@supabase/supabase-js'
import { resultCategory } from './results'

export type Totals = { duals: number; matches: number; forfeits: number; pins: number; techs: number; majors: number; decisions: number; doubleForfeits?: number }
export type SnapshotTotals = { day: Totals; season: Totals; date?: string }

const zero = (): Totals => ({ duals: 0, matches: 0, forfeits: 0, pins: 0, techs: 0, majors: 0, decisions: 0, doubleForfeits: 0 })

/** schoolIds: only duals with one of these schools in them (a 7 Things tab's schools); none = every dual */
export async function snapshotTotals(db: SupabaseClient, g: 'M' | 'F', seasonId: number, date: string, schoolIds?: number[]): Promise<SnapshotTotals> {
  const meetT = g === 'F' ? 'dual_meets_girls' : 'dual_meets'
  const boutT = g === 'F' ? 'dual_meet_matches_girls' : 'dual_meet_matches'
  const all: { id: string; meet_date: string; meet_kind?: string | null; team1_school_id: number | null; team2_school_id: number | null }[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from(meetT).select(g === 'F' ? 'id, meet_date, meet_kind, team1_school_id, team2_school_id' : 'id, meet_date, team1_school_id, team2_school_id').eq('season_id', seasonId).lte('meet_date', date).order('id').range(from, from + 999)
    if (error) throw new Error(`totals meets: ${error.message}`)
    all.push(...((data ?? []) as unknown as typeof all))
    if (!data || data.length < 1000) break
  }
  const only = schoolIds ? new Set(schoolIds) : null
  const meets = only ? all.filter(m => only.has(m.team1_school_id ?? -1) || only.has(m.team2_school_id ?? -1)) : all
  const out = { day: zero(), season: zero(), date }
  const dayOf = new Map(meets.map(m => [m.id, m.meet_date === date]))
  for (const m of meets) if ((m.meet_kind ?? 'dual') === 'dual') { out.season.duals++; if (m.meet_date === date) out.day.duals++ }
  const ids = meets.map(m => m.id)
  const onFile = new Map<string, number>()   // bouts on file per dual
  for (let i = 0; i < ids.length; i += 150) {
    const { data, error } = await db.from(boutT).select('dual_meet_id, result_type, is_double_forfeit').in('dual_meet_id', ids.slice(i, i + 150))
    if (error) throw new Error(`totals bouts: ${error.message}`)
    for (const b of data ?? []) {
      onFile.set(b.dual_meet_id as string, (onFile.get(b.dual_meet_id as string) ?? 0) + 1)
      const dbl = !!b.is_double_forfeit || /^(double|dbl|dff)/i.test(String(b.result_type ?? '').trim())
      if (dbl) { for (const t of dayOf.get(b.dual_meet_id as string) ? [out.day, out.season] : [out.season]) { t.matches++; t.doubleForfeits = (t.doubleForfeits ?? 0) + 1 } continue }
      const c = resultCategory(b.result_type as string | null, false)
      if (!c) continue
      for (const t of dayOf.get(b.dual_meet_id as string) ? [out.day, out.season] : [out.season]) {
        t.matches++
        if (c === 'Forfeits' || c === 'Medical forfeits') t.forfeits++
        else if (c === 'Falls') t.pins++
        else if (c === 'Tech falls') t.techs++
        else if (c === 'Major decisions') t.majors++
        else if (c === 'Decisions') t.decisions++
      }
    }
  }
  // the weights a real dual has no bout for: double forfeits
  const weights = g === 'F' ? 12 : 14
  for (const m of meets) {
    if ((m.meet_kind ?? 'dual') !== 'dual') continue
    // a dual with no bouts on file is a failed or partial import, not a card of empty weights (code review 2026-12-08)
    if (!onFile.get(m.id)) continue
    const missing = Math.max(0, weights - onFile.get(m.id)!)
    if (!missing) continue
    for (const t of m.meet_date === date ? [out.day, out.season] : [out.season]) { t.matches += missing; t.doubleForfeits = (t.doubleForfeits ?? 0) + missing }
  }
  return out
}
