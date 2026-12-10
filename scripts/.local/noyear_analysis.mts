// Kyle 2026-12-08: the profiles with no class year — what seasons each has data in, and what his rules would do. READ ONLY.
import { createClient } from '@supabase/supabase-js'
import { writeFileSync } from 'fs'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
async function all<T>(q: (f: number, t: number) => any): Promise<T[]> { const out: T[] = []; for (let f = 0; ; f += 1000) { const { data, error } = await q(f, f + 999); if (error) throw new Error(error.message); out.push(...(data ?? [])); if (!data || data.length < 1000) break } return out }
const report: any = {}
for (const g of ['M', 'F'] as const) {
  const girls = g === 'F'
  const ids = new Set((await all<{ id: string }>((f, t) => db.from('wrestlers').select('id').eq('gender', g).eq('is_oos', false).is('graduation_year', null).order('id').range(f, t))).map(r => r.id))
  const seasons = new Map<string, Set<number>>()
  const add = (w: string | null | undefined, s: number | null | undefined) => { if (!w || !s || !ids.has(w)) return; const x = seasons.get(w) ?? new Set<number>(); x.add(Number(s)); seasons.set(w, x) }
  // tournaments (in-season and postseason) → season
  const tours = await all<{ id: string; season_id: number }>((f, t) => db.from('tournaments').select('id, season_id').order('id').range(f, t))
  const tSeason = new Map(tours.map(t => [String(t.id), t.season_id]))
  for (const e of await all<any>((f, t) => db.from('tournament_entries').select('wrestler_id, tournament_id').order('id').range(f, t))) add(e.wrestler_id, tSeason.get(String(e.tournament_id)))
  // in-season tournament bouts: their tournament's season label ('2025-26' → 2026)
  const ist = await all<{ id: string; season: string }>((f, t) => db.from(girls ? 'in_season_tournaments_girls' : 'in_season_tournaments').select('id, season').order('id').range(f, t)).catch(async () => all<{ id: string; season: string }>((f, t) => db.from('in_season_tournaments').select('id, season').order('id').range(f, t)))
  const endYear = (l: string) => { const m = /^(\d{4})-(\d{2})$/.exec(l ?? ''); return m ? Number(m[1]) + 1 : null }
  const iSeason = new Map(ist.map(t => [String(t.id), endYear(t.season)]))
  for (const b of await all<any>((f, t) => db.from(girls ? 'tournament_bouts_girls' : 'tournament_bouts').select('wrestler1_id, wrestler2_id, in_season_tournament_id').order('id').range(f, t))) { const s = iSeason.get(String(b.in_season_tournament_id)); add(b.wrestler1_id, s); add(b.wrestler2_id, s) }
  // duals → season
  const meets = await all<{ id: string; season_id: number }>((f, t) => db.from(girls ? 'dual_meets_girls' : 'dual_meets').select('id, season_id').order('id').range(f, t))
  const mSeason = new Map(meets.map(m => [m.id, m.season_id]))
  for (const b of await all<any>((f, t) => db.from(girls ? 'dual_meet_matches_girls' : 'dual_meet_matches').select('wrestler_a_id, wrestler_b_id, dual_meet_id').order('id').range(f, t))) { const s = mSeason.get(b.dual_meet_id); add(b.wrestler_a_id, s); add(b.wrestler_b_id, s) }
  // roster lines
  for (const r of await all<any>((f, t) => db.from(girls ? 'girls_season_rosters' : 'boys_season_rosters').select('wrestler_id, season_id').not('wrestler_id', 'is', null).order('id').range(f, t))) add(r.wrestler_id, r.season_id)
  for (const r of await all<any>((f, t) => db.from('roster_grade_import').select('wrestler_id, season_id').eq('gender', g).not('wrestler_id', 'is', null).order('id').range(f, t))) add(r.wrestler_id, r.season_id)
  // Kyle's rules
  const c: Record<string, number> = {}
  const bump = (k: string) => { c[k] = (c[k] ?? 0) + 1 }
  const firstRuleExtra: string[] = []
  for (const w of ids) {
    const s = [...(seasons.get(w) ?? [])].sort()
    if (!s.length) { bump('0 no data in any season'); continue }
    const first = s[0], last = s[s.length - 1], n = s.length
    let kyle: string
    if (last <= 2023) kyle = 'out: last season 2023 or earlier (class year = last season)'
    else if (last === 2024) kyle = n > 1 ? 'out: last 2024 with earlier data' : 'open: last 2024, no earlier data'
    else if (last === 2025) kyle = n >= 4 ? 'out: last 2025 with 4 seasons' : 'open: last 2025, fewer than 4 seasons'
    else if (last === 2026) kyle = n >= 4 ? 'out: last 2026 with 4 seasons' : 'open: last 2026, fewer than 4 seasons'
    else kyle = 'open: wrestles in 2026-27'
    bump(kyle)
    // the logical rule: in high school in a season ≤ 2023 → class of 2026 or earlier
    if (kyle.startsWith('open') && first <= 2023) { bump(`  …of the open: first season ${first} (in HS by then → graduated by 2026)`); if (firstRuleExtra.length < 5) firstRuleExtra.push(`${w} seasons ${s.join(',')}`) }
  }
  report[g] = { profiles: ids.size, counts: c, firstRuleExamples: firstRuleExtra }
  console.log(`\n== ${g === 'M' ? 'BOYS' : 'GIRLS'}: ${ids.size} profiles with no class year`)
  for (const [k, v] of Object.entries(c).sort()) console.log(`  ${String(v).padStart(6)}  ${k}`)
}
writeFileSync('/private/tmp/claude-501/-Users-thebrain/2aacf534-d9c7-4250-b65a-67b9befaca80/scratchpad/noyear_report.json', JSON.stringify(report, null, 2))
