// The tournament rating scale fit (2026-12-03): Kyle's 2025-26 in-state ratings vs each tournament's expected field
// (its teams' returning state qualifiers that season). npx tsx --tsconfig tsconfig.json --env-file=.env.local <this>
// last season's expected field, the way this season's is projected: each entered team's returning state qualifiers
// (2024-25 state entrants who wrestled for that school in 2025-26), summed over the tournament's teams
import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
async function pages<T>(q: (f: number, t: number) => PromiseLike<{ data: T[] | null }>) { const o: T[] = []; for (let f = 0; ; f += 1000) { const { data } = await q(f, f + 999); o.push(...(data ?? [])); if (!data || data.length < 1000) break } return o }
const { data: pts } = await db.from('tournaments').select('id, tournament_type').eq('season_id', 2025).eq('gender', 'M').in('tournament_type', ['boys_state', 'districts', 'regions'])
const stateIds = (pts ?? []).filter(t => t.tournament_type === 'boys_state').map(t => t.id)
const sq = new Set((await pages<{ wrestler_id: string }>((f, t) => db.from('tournament_entries').select('wrestler_id').in('tournament_id', stateIds).order('id').range(f, t))).map(e => e.wrestler_id))
console.log('2024-25 state entrants', sq.size)
// who wrestled for which school in 2025-26: duals + in-season tournament bouts
const school = new Map<string, number>()
const meets = await pages<{ id: string }>((f, t) => db.from('dual_meets').select('id').eq('season_id', 2026).order('id').range(f, t))
for (let i = 0; i < meets.length; i += 200) {
  const ms = await pages<any>((f, t) => db.from('dual_meet_matches').select('wrestler_a_id, school_a_id, wrestler_b_id, school_b_id').in('dual_meet_id', meets.slice(i, i + 200).map(m => m.id)).order('id').range(f, t))
  for (const m of ms) { if (m.wrestler_a_id && sq.has(m.wrestler_a_id) && m.school_a_id) school.set(m.wrestler_a_id, m.school_a_id); if (m.wrestler_b_id && sq.has(m.wrestler_b_id) && m.school_b_id) school.set(m.wrestler_b_id, m.school_b_id) }
}
const { data: ist } = await db.from('in_season_tournaments').select('id, name, is_oos, tournament_type, point_value').eq('season', '2025-26')
const tids = (ist ?? []).map(t => t.id)
const boutTeams = new Map<string, Set<number>>()
for (let i = 0; i < tids.length; i += 50) {
  const bs = await pages<any>((f, t) => db.from('tournament_bouts').select('in_season_tournament_id, wrestler1_id, wrestler1_school_id, wrestler2_id, wrestler2_school_id').in('in_season_tournament_id', tids.slice(i, i + 50)).order('id').range(f, t))
  for (const b of bs) {
    const set = boutTeams.get(b.in_season_tournament_id) ?? new Set<number>(); if (b.wrestler1_school_id) set.add(b.wrestler1_school_id); if (b.wrestler2_school_id) set.add(b.wrestler2_school_id); boutTeams.set(b.in_season_tournament_id, set); if (b.wrestler1_id && sq.has(b.wrestler1_id) && b.wrestler1_school_id && !school.has(b.wrestler1_id)) school.set(b.wrestler1_id, b.wrestler1_school_id); if (b.wrestler2_id && sq.has(b.wrestler2_id) && b.wrestler2_school_id && !school.has(b.wrestler2_id)) school.set(b.wrestler2_id, b.wrestler2_school_id) }
}
const perSchool = new Map<number, number>(); for (const s of school.values()) perSchool.set(s, (perSchool.get(s) ?? 0) + 1)
console.log('returning state qualifiers placed at a school in 2025-26:', school.size)
const parts = await pages<any>((f, t) => db.from('in_season_tournament_participants').select('in_season_tournament_id, school_id').in('in_season_tournament_id', tids).order('id').range(f, t))
const rows = (ist ?? []).filter(t => t.tournament_type !== 'outside' && !t.is_oos && t.point_value != null).map(t => {
  const teams = [...new Set([...parts.filter(p => p.in_season_tournament_id === t.id).map(p => p.school_id), ...(boutTeams.get(t.id) ?? [])])]
  return { name: t.name, pv: t.point_value as number, teams: teams.length, exp: teams.reduce((n, s) => n + (perSchool.get(s) ?? 0), 0) }
})
const tiers = [1, 5, 10, 15, 20]
for (const v of tiers) { const l = rows.filter(r => r.pv === v).map(r => r.exp).sort((a, b) => a - b); console.log(`rated ${v}: n=${l.length} expected SQ min/med/max ${l[0]}/${l[Math.floor(l.length / 2)]}/${l[l.length - 1]}  teams med ${rows.filter(r => r.pv === v).map(r => r.teams).sort((a, b) => a - b)[Math.floor(l.length / 2)]}`) }
const rate = (x: number, c: number[]) => tiers[c.filter(k => x >= k).length]
let best = { err: 1e9, c: [] as number[], miss: 0 }
for (let a = 1; a <= 15; a++) for (let b = a + 1; b <= 35; b++) for (let c = b + 1; c <= 70; c++) for (let d = c + 1; d <= 120; d += 1) {
  let err = 0, miss = 0; for (const r of rows) { const e = Math.abs(tiers.indexOf(rate(r.exp, [a, b, c, d])) - tiers.indexOf(r.pv)); err += e * e; if (e) miss++ }
  if (err < best.err || (err === best.err && miss < best.miss)) best = { err, c: [a, b, c, d], miss }
}
console.log('fit on expected field: cutoffs', best.c, 'misses', best.miss, 'of', rows.length, 'two-step misses', rows.filter(r => Math.abs(tiers.indexOf(rate(r.exp, best.c)) - tiers.indexOf(r.pv)) >= 2).length)
for (const r of rows) { const t = rate(r.exp, best.c); if (Math.abs(tiers.indexOf(t) - tiers.indexOf(r.pv)) >= 1) console.log(`  ${r.name}: rated ${r.pv}, scale ${t} (exp SQ ${r.exp}, ${r.teams} teams)`) }
