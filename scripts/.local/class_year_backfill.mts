// Kyle 2026-12-08: profiles with no class year whose last season on record is 2023 or earlier get that season as their class
// year (approved: "a majority of people do have sr year be their last year"). Dry run writes the backup (the ids, all NULL
// before); --apply writes.
import { createClient } from '@supabase/supabase-js'
import { writeFileSync } from 'fs'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
async function all<T>(q: (f: number, t: number) => any): Promise<T[]> { const out: T[] = []; for (let f = 0; ; f += 1000) { const { data, error } = await q(f, f + 999); if (error) throw new Error(error.message); out.push(...(data ?? [])); if (!data || data.length < 1000) break } return out }
const report: any = {}
const APPLY = process.argv.includes('--apply')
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
  // Kyle 2026-12-08 (approved): last season 2023 or earlier → class year = that last season
  const byYear = new Map<number, string[]>()
  for (const w of ids) { const s = [...(seasons.get(w) ?? [])]; if (!s.length) continue; const last = Math.max(...s); if (last <= 2023) { const l = byYear.get(last) ?? []; l.push(w); byYear.set(last, l) } }
  const total = [...byYear.values()].reduce((n, l) => n + l.length, 0)
  console.log(`\n== ${g}: ${total} profiles get a class year`, [...byYear].sort((a, b) => a[0] - b[0]).map(([y, l]) => `${y}:${l.length}`).join(' '))
  report[g] = Object.fromEntries([...byYear].map(([y, l]) => [y, l]))
  if (APPLY) {
    let done = 0
    for (const [y, list] of byYear) for (let i = 0; i < list.length; i += 300) {
      const { data, error } = await db.from('wrestlers').update({ graduation_year: y }).in('id', list.slice(i, i + 300)).is('graduation_year', null).select('id')
      if (error) throw new Error(`${y}: ${error.message}`)
      done += data?.length ?? 0
    }
    console.log(`   written: ${done}`)
  }
}
if (!APPLY) writeFileSync('docs/migrations/backups/20261208_wrestlers_class_year_from_last_season_ids.json', JSON.stringify({ note: 'wrestlers whose graduation_year was NULL and set to their last season on record (2023 or earlier), by year', ...report }, null, 2))
