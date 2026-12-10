// Who the Head to Head tool can pick (Kyle 2026-12-08: "it can only be wrestlers that can be active in this season … a guy
// who graduated last year isn't eligible to go up against a freshman. they can show up in common opponents, but the tool
// is only meant for this season"): someone who can be in high school this season, freshman to senior —
//   • a class year in this season's four (2026-27: the classes of 2027–2030), or
//   • no class year, not a history profile (the pre-2013 place winners), with data in 2023-24 or later and none in
//     2022-23 or earlier (in high school by then = graduated by 2026). This covers Kyle's rules for the no-class-year
//     profiles: last season 2024 with earlier data, last 2025 / 2026 with four seasons, first season 2022 / 2023 — out.
// Profiles whose last season was 2023 or earlier were given that season as their class year (2026-12-08). Each side reads
// only its own tables. The no-class-year list is worked out from the data and cached 6 hours.
import { unstable_cache } from 'next/cache'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { getWorkingSeason } from '@/lib/season-context'

type Side = 'M' | 'F'
const endYear = (l: string | null) => { const m = /^(\d{4})-(\d{2})$/.exec(l ?? ''); return m ? Number(m[1]) + 1 : null }

async function build(g: Side, season: number): Promise<string[]> {
  const db = createSupabaseAdmin(), girls = g === 'F'
  const cands: string[] = []
  for (let f = 0; ; f += 1000) {
    const { data, error } = await db.from('wrestlers').select('id, origin').eq('gender', g).eq('is_oos', false).is('graduation_year', null).order('id').range(f, f + 999)
    if (error) throw new Error(`wrestlers: ${error.message}`)
    for (const w of data ?? []) if (w.origin !== 'history') cands.push(w.id as string)
    if (!data || data.length < 1000) break
  }
  const first = new Map<string, number>(), last = new Map<string, number>()
  const add = (w: string | null, s: number | null | undefined) => {
    if (!w || !s) return
    first.set(w, Math.min(first.get(w) ?? s, s)); last.set(w, Math.max(last.get(w) ?? s, s))
  }
  const [{ data: tours }, { data: ists }] = await Promise.all([
    db.from('tournaments').select('id, season_id').limit(20000),
    // girls in-season tournaments have their own table (code review 2026-12-08: girls' tournament seasons were missed)
    db.from(girls ? 'in_season_tournaments_girls' : 'in_season_tournaments').select('id, season').limit(20000),
  ])
  const tSeason = new Map((tours ?? []).map(t => [String(t.id), Number(t.season_id)]))
  const iSeason = new Map((ists ?? []).map(t => [String(t.id), endYear(t.season as string)]))
  const meetSeason = new Map<string, number>()
  for (let i = 0; i < cands.length; i += 150) {
    const c = cands.slice(i, i + 150)
    const bt = girls ? 'tournament_bouts_girls' : 'tournament_bouts', mt = girls ? 'dual_meet_matches_girls' : 'dual_meet_matches'
    const [e, b1, b2, d1, d2, r1, r2] = await Promise.all([
      db.from('tournament_entries').select('wrestler_id, tournament_id').in('wrestler_id', c).limit(10000),
      db.from(bt).select('wrestler1_id, in_season_tournament_id').in('wrestler1_id', c).limit(10000),
      db.from(bt).select('wrestler2_id, in_season_tournament_id').in('wrestler2_id', c).limit(10000),
      db.from(mt).select('wrestler_a_id, dual_meet_id').in('wrestler_a_id', c).limit(10000),
      db.from(mt).select('wrestler_b_id, dual_meet_id').in('wrestler_b_id', c).limit(10000),
      db.from(girls ? 'girls_season_rosters' : 'boys_season_rosters').select('wrestler_id, season_id').in('wrestler_id', c).limit(10000),
      db.from('roster_grade_import').select('wrestler_id, season_id').eq('gender', g).in('wrestler_id', c).limit(10000),
    ])
    for (const x of e.data ?? []) add(x.wrestler_id, tSeason.get(String(x.tournament_id)))
    for (const x of b1.data ?? []) add(x.wrestler1_id, iSeason.get(String(x.in_season_tournament_id)))
    for (const x of b2.data ?? []) add(x.wrestler2_id, iSeason.get(String(x.in_season_tournament_id)))
    const meetIds = [...new Set([...(d1.data ?? []), ...(d2.data ?? [])].map(x => x.dual_meet_id as string).filter(id => !meetSeason.has(id)))]
    for (let j = 0; j < meetIds.length; j += 200) {
      const { data } = await db.from(girls ? 'dual_meets_girls' : 'dual_meets').select('id, season_id').in('id', meetIds.slice(j, j + 200))
      for (const m of data ?? []) meetSeason.set(m.id as string, Number(m.season_id))
    }
    for (const x of d1.data ?? []) add(x.wrestler_a_id, meetSeason.get(x.dual_meet_id))
    for (const x of d2.data ?? []) add(x.wrestler_b_id, meetSeason.get(x.dual_meet_id))
    for (const x of r1.data ?? []) add(x.wrestler_id, Number(x.season_id))
    for (const x of r2.data ?? []) add(x.wrestler_id, Number(x.season_id))
  }
  // in high school this season: first season no earlier than three before this one, data from then on
  return cands.filter(w => first.has(w) && first.get(w)! >= season - 3 && last.get(w)! >= season - 3)
}

const noYear = (g: Side, season: number) => unstable_cache(() => build(g, season), ['h2h-eligible-noyear-v2', g, String(season)], { revalidate: 21600 })()

/** a checker for this season: (id, class year) → can be picked */
export async function h2hEligibility(g: Side): Promise<(id: string, classYear: number | null | undefined) => boolean> {
  const season = (await getWorkingSeason(g)).id   // seasons are keyed by their ending year (2026-27 = 2027)
  const open = new Set(await noYear(g, season).catch(() => build(g, season)))
  return (id, cy) => (cy != null ? cy >= season && cy <= season + 3 : open.has(id))
}
