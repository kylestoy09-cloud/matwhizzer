// FloWrestling school codes, kept per tournament (Kyle 2026-12-12: "these codes, they are the devil, they change ...
// please only use for matching in that tournament and forget once the tournament ends"). A code read off a
// tournament's Teams page, or picked on its Seed step, is saved for that tournament only
// (in_season_tournament_codes(_girls), docs/migrations/20261212_tournament_codes.sql), never as a school alias, and a
// tournament's codes are deleted the day after its last day.
import type { SupabaseClient } from '@supabase/supabase-js'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, any, any>
type G = 'M' | 'F'
const CODES = (g: G) => (g === 'F' ? 'in_season_tournament_codes_girls' : 'in_season_tournament_codes')
const TOURNAMENTS = (g: G) => (g === 'F' ? 'in_season_tournaments_girls' : 'in_season_tournaments')
export const isCode = (c: string) => /^[A-Za-z0-9&.\-]{1,8}$/.test(c)

/** forget the codes of every tournament that ended before today */
export async function forgetEndedCodes(db: Db, g: G): Promise<void> {
  const { data, error } = await db.from(CODES(g)).select('in_season_tournament_id').limit(20000)
  if (error || !data?.length) return   // before the migration, or nothing kept
  const ids = [...new Set(data.map(r => r.in_season_tournament_id as string))]
  const { data: ts } = await db.from(TOURNAMENTS(g)).select('id, start_date, end_date').in('id', ids)
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' })
  const over = (ts ?? []).filter(t => { const last = (t.end_date ?? t.start_date) as string | null; return !!last && last < today }).map(t => t.id as string)
  if (over.length) await db.from(CODES(g)).delete().in('in_season_tournament_id', over)
}

/** this tournament's codes → school (empty before the migration, and once the tournament is over) */
export async function tournamentCodes(db: Db, g: G, tid: string): Promise<Map<string, number>> {
  await forgetEndedCodes(db, g)
  const { data } = await db.from(CODES(g)).select('code, school_id').eq('in_season_tournament_id', tid)
  return new Map((data ?? []).map(r => [r.code as string, r.school_id as number]))
}

/**
 * Keeps codes for this tournament. A code already kept for another school here is left as it is and reported
 * (`taken`): Flo gives two teams the same code now and then, and those are picked on the Seed step. `replace` is for a
 * pick made there, which is the last word.
 */
export async function keepTournamentCodes(db: Db, g: G, tid: string, pairs: { code: string; school_id: number }[], opts: { replace?: boolean } = {}): Promise<{ saved: number; taken: string[]; ready: boolean }> {
  const have = await tournamentCodes(db, g, tid)
  const taken: string[] = []
  const rows: { in_season_tournament_id: string; code: string; school_id: number }[] = []
  for (const p of pairs) {
    const code = p.code.trim()
    if (!isCode(code) || !Number.isInteger(p.school_id)) continue
    const cur = have.get(code)
    if (cur === p.school_id) continue
    if (cur != null && !opts.replace) { taken.push(code); continue }
    have.set(code, p.school_id)
    rows.push({ in_season_tournament_id: tid, code, school_id: p.school_id })
  }
  if (!rows.length) return { saved: 0, taken: [...new Set(taken)], ready: true }
  const { error } = await db.from(CODES(g)).upsert(rows, { onConflict: 'in_season_tournament_id,code' })
  return { saved: error ? 0 : rows.length, taken: [...new Set(taken)], ready: !error }
}
