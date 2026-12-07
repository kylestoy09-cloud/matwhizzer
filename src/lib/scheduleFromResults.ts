// Every wrestled dual goes on the schedule (Kyle 2026-12-06: "all of these results will have to get onto the schedule"),
// on Kyle's green light, never automatically ("adding and subtracting just needs a green light to ensure a jv result
// didn't slip in"): the Dual Result Import task's Confirm / Confirm all. A confirmed dual gets a schedule event (pushed,
// team 1 home as dual_meets has it). Matched as
// the Dual Result Import task matches (src/lib/dualDay.ts): a dual event with the same two schools that day, a tri /
// quad pairing, or a dual tournament holding both teams. One "didn't happen" dual that turns out to have a result is put
// back on. A later Schedule Import round never sends a dual with a result back to review (scheduleReplan.ts).
import type { createSupabaseAdmin } from '@/lib/supabase/service'

type Db = ReturnType<typeof createSupabaseAdmin>
type Meet = { id: string; season_id: number; meet_date: string; team1_school_id: number | null; team2_school_id: number | null }

const pairKey = (d: string, x: number, y: number) => `${d}|${Math.min(x, y)}|${Math.max(x, y)}`

/** the wrestled duals from..to (dates, inclusive) that no schedule event holds yet → onto the schedule. Returns the
 *  number added (and put back on). */
export async function scheduleFromResults(db: Db, g: 'M' | 'F', from: string, to: string, who: string | null = 'results', dry = false, restore = false): Promise<{ added: number; restored: number }> {
  const side = g === 'F' ? 'girls' : 'boys'
  const ev = `${side}_schedule_events`, mu = `${side}_schedule_matchups`
  let q = db.from(g === 'F' ? 'dual_meets_girls' : 'dual_meets').select('id, season_id, meet_date, team1_school_id, team2_school_id').gte('meet_date', from).lte('meet_date', to).not('team1_school_id', 'is', null).not('team2_school_id', 'is', null)
  if (g === 'M') q = q.eq('gender', 'M')
  const { data: meets } = await q.limit(5000)
  if (!meets?.length) return { added: 0, restored: 0 }
  const { data: evs } = await db.from(ev).select('id, key, kind, date_start, teams, status, reason').gte('date_start', from).lte('date_start', to)
  const ids = (evs ?? []).map(e => e.id as string)
  const { data: mus } = ids.length ? await db.from(mu).select('event_id, school_a, school_b, status').in('event_id', ids) : { data: [] }
  // what the schedule already holds
  const held = new Set<string>()
  const hiddenDual = new Map<string, { id: string; reason: string | null }>()
  for (const e of evs ?? []) {
    const t = (e.teams ?? []) as number[]
    if (e.kind === 'dual' && t.length === 2) {
      if (e.status === 'hidden') hiddenDual.set(pairKey(e.date_start, t[0], t[1]), { id: e.id, reason: e.reason })
      else held.add(pairKey(e.date_start, t[0], t[1]))
    }
  }
  for (const m of mus ?? []) {
    const e = (evs ?? []).find(x => x.id === m.event_id)
    if (e && e.status !== 'hidden' && m.school_a != null && m.school_b != null) held.add(pairKey(e.date_start, m.school_a, m.school_b))
  }
  const inDualTourney = (d: Meet) => (evs ?? []).some(e => e.kind === 'dual_tournament' && e.status !== 'hidden' && e.date_start === d.meet_date && ((e.teams ?? []) as number[]).includes(d.team1_school_id!) && ((e.teams ?? []) as number[]).includes(d.team2_school_id!))
  const now = new Date().toISOString()
  let added = 0, restored = 0
  const names = new Map<number, string>()
  const todo = (meets as Meet[]).filter(d => !held.has(pairKey(d.meet_date, d.team1_school_id!, d.team2_school_id!)) && !inDualTourney(d))
  if (!todo.length) return { added, restored }
  const { data: sc } = await db.from('schools').select('id, display_name').in('id', [...new Set(todo.flatMap(d => [d.team1_school_id!, d.team2_school_id!]))])
  for (const s of sc ?? []) names.set(s.id as number, s.display_name as string)
  for (const d of todo) {
    const k = pairKey(d.meet_date, d.team1_school_id!, d.team2_school_id!)
    if (held.has(k)) continue   // two results for one pair that day: one event
    const hid = hiddenDual.get(k)
    if (hid && !restore) { held.add(k); continue }   // a "didn't happen" with a result: its own green light (put back on)
    if (hid && dry) { restored++; held.add(k); continue }
    if (hid) {
      // marked "didn't happen" but a result came in: it happened
      const { error } = await db.from(ev).update({ status: 'pushed', reason: 'back on: a result came in', decided_by: who, decided_at: now, pushed_at: now }).eq('id', hid.id)
      if (!error) { restored++; held.add(k) }
      continue
    }
    const [lo, hi] = [d.team1_school_id!, d.team2_school_id!].sort((x, y) => x - y)
    const key = `dual|${d.meet_date}|${lo}|${hi}`
    const { data: clash } = await db.from(ev).select('id, status').eq('key', key).maybeSingle()
    if (clash) { held.add(k); continue }
    if (dry) { added++; held.add(k); continue }   // a test: count, write nothing
    // team1 is the home team on dual_meets
    const { error } = await db.from(ev).insert({
      season_id: d.season_id, key, kind: 'dual', name: `${names.get(d.team2_school_id!) ?? 'TBD'} @ ${names.get(d.team1_school_id!) ?? 'TBD'}`,
      date_start: d.meet_date, home_school_id: d.team1_school_id, host_school_id: d.team1_school_id, away_school_id: d.team2_school_id,
      teams: [d.team2_school_id, d.team1_school_id], other_teams: [], status: 'pushed', reason: 'added from the results',
      decided_by: who, decided_at: now, pushed_at: now,
    })
    if (!error) { added++; held.add(k) }
  }
  return { added, restored }
}

/** the wrestled duals of a season, for the Schedule Import: a dual event with a result is never "gone" */
export async function wrestledPairs(db: Db, g: 'M' | 'F', seasonId: number): Promise<Set<string>> {
  const out = new Set<string>()
  for (let f = 0; ; f += 1000) {
    let q = db.from(g === 'F' ? 'dual_meets_girls' : 'dual_meets').select('meet_date, team1_school_id, team2_school_id').eq('season_id', seasonId).not('team1_school_id', 'is', null).not('team2_school_id', 'is', null)
    if (g === 'M') q = q.eq('gender', 'M')
    const { data } = await q.order('id').range(f, f + 999)
    for (const d of data ?? []) out.add(pairKey(d.meet_date, d.team1_school_id, d.team2_school_id))
    if ((data ?? []).length < 1000) break
  }
  return out
}
export const wrestledKey = pairKey
