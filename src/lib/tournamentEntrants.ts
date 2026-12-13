// Who's coming to a tournament (Kyle 2026-12-02, season turnover: "tournaments … should list out schools and we should
// have a spot on each tournament that shows region qualifiers potentially wrestling"):
//   teams      — the tournament's team list (the Hub Schools tab, in_season_tournament_participants(_girls))
//   qualifiers — last season's region qualifiers who are on one of those teams' rosters this season (Track's roster,
//                confirmed), with this season's roster weight and how far they went last season (region place when
//                they placed, state place / state qualifier)
// Server key: the roster tables are service-role only.
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { seasonRosters } from '@/lib/rolledRoster'
import { getSeasons } from '@/lib/seasons-server'
import { previousSeason, liveSeasonId } from '@/lib/seasons'
import { regionLabels } from '@/lib/postseasonSeason'

export type EntrantSchool = { id: number; display_name: string; logo_url: string | null; header_background: string | null }
export type RegionQualifier = {
  wrestler_id: string; name: string; school: EntrantSchool
  weight: number | null          // this season's roster weight (Track's, or last season's when Track has none)
  lastWeight: number | null      // the weight they wrestled at regions
  region: string                 // "Region 5" (girls: the region's name)
  regionPlace: number | null
  statePlace: number | null; stateQualifier: boolean
  wrestled?: boolean             // has a bout in this tournament (weight is then the weight wrestled here)
}
export type TournamentEntrants = { teams: EntrantSchool[]; qualifiers: RegionQualifier[]; lastSeasonLabel: string }

const chunk = <T,>(a: T[], n = 300) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n))

// wrestled: who has a bout in this tournament (wrestler → school and weight here). They count whether or not their team
// or roster is on file, at the weight they wrestled (Kyle 2026-12-13: "the list of region qualifiers that actually participated").
export async function loadTournamentEntrants(tid: string, g: 'M' | 'F', wrestled?: Map<string, { school_id: number; weight: number | null }>): Promise<TournamentEntrants | null> {
  const db = createSupabaseAdmin()
  const side = g === 'F' ? 'girls' : 'boys'
  const { data: t } = await db.from(g === 'F' ? 'in_season_tournaments_girls' : 'in_season_tournaments').select('season').eq('id', tid).maybeSingle()
  const seasons = await getSeasons()
  const season = seasons.find(s => s.label === t?.season)
  if (!season) return null
  // only this season's tournaments (the live season): a past edition has its results
  if (season.id !== liveSeasonId(seasons, g)) return null
  const prev = previousSeason(seasons, season)

  const { data: parts } = await db.from(g === 'F' ? 'in_season_tournament_participants_girls' : 'in_season_tournament_participants')
    .select('school_id').eq('in_season_tournament_id', tid)
  const teamIds = [...new Set((parts ?? []).map(p => p.school_id as number))]
  const schools = new Map<number, EntrantSchool>()
  for (const c of chunk(teamIds)) {
    const { data } = await db.from('schools').select('id, display_name, logo_url, header_background').in('id', c)
    for (const s of data ?? []) schools.set(s.id, s as EntrantSchool)
  }
  const teams = [...schools.values()].sort((a, b) => a.display_name.localeCompare(b.display_name))
  const extra = [...new Set([...(wrestled?.values() ?? [])].map(w => w.school_id))].filter(i => !schools.has(i))
  for (const c of chunk(extra)) {
    const { data } = await db.from('schools').select('id, display_name, logo_url, header_background').in('id', c)
    for (const s of data ?? []) schools.set(s.id, s as EntrantSchool)
  }
  if ((!teams.length && !wrestled?.size) || !prev) return { teams, qualifiers: [], lastSeasonLabel: prev?.label ?? '' }

  // this season's rosters at those teams (linked wrestlers only)
  const roster = new Map<string, { school_id: number; weight: number | null; last_weight: number | null }>()
  for (const c of chunk(teamIds, 100)) {
    for (let from = 0; ; from += 1000) {
      const { data } = await db.from(`${side}_season_rosters`).select('wrestler_id, school_id, weight, last_weight')
        .eq('season_id', season.id).eq('status', 'confirmed').in('school_id', c).not('wrestler_id', 'is', null).range(from, from + 999)
      for (const r of data ?? []) if (!roster.has(r.wrestler_id)) roster.set(r.wrestler_id, r)
      if (!data || data.length < 1000) break
    }
  }
  // a team with no roster this season yet: last season's rolled over with the logged transfers (src/lib/rolledRoster.ts)
  const withRoster = new Set([...roster.values()].map(r => r.school_id))
  const missing = teamIds.filter(t => !withRoster.has(t))
  if (missing.length) for (const [school_id, r] of await seasonRosters(g, season.id, missing, db)) for (const w of r.wrestlers) if (!roster.has(w)) roster.set(w, { school_id, weight: null, last_weight: null })
  // who wrestled here wins over the roster: their school and weight in this tournament
  for (const [w, r] of wrestled ?? []) roster.set(w, { school_id: r.school_id, weight: r.weight, last_weight: null })
  if (!roster.size) return { teams, qualifiers: [], lastSeasonLabel: prev.label }

  // last season's region and state tournaments
  const regionType = g === 'F' ? 'girls_regions' : 'regions', stateType = g === 'F' ? 'girls_state' : 'boys_state'
  const { data: ps } = await db.from('tournaments').select('id, name, tournament_type').eq('season_id', prev.id).eq('gender', g).in('tournament_type', [regionType, stateType])
  const regionNum = new Map<number, number>()
  for (const r of ps ?? []) if (r.tournament_type === regionType) { const m = /r(\d+)\s*$/i.exec(r.name); if (m) regionNum.set(r.id, Number(m[1])) }
  const stateIds = (ps ?? []).filter(r => r.tournament_type === stateType).map(r => r.id)
  if (!regionNum.size) return { teams, qualifiers: [], lastSeasonLabel: prev.label }

  const ids = [...roster.keys()]
  const entries: { wrestler_id: string; tournament_id: number; weight_class_id: number }[] = []
  const stateEntered = new Set<string>()
  for (const c of chunk(ids)) {
    const { data } = await db.from('tournament_entries').select('wrestler_id, tournament_id, weight_class_id').in('tournament_id', [...regionNum.keys(), ...stateIds]).in('wrestler_id', c)
    for (const e of data ?? []) {
      if (stateIds.includes(e.tournament_id)) stateEntered.add(e.wrestler_id)
      else entries.push(e)
    }
  }
  if (!entries.length) return { teams, qualifiers: [], lastSeasonLabel: prev.label }

  const wcIds = [...new Set(entries.map(e => e.weight_class_id))]
  const { data: wcs } = await db.from('weight_classes').select('id, weight').in('id', wcIds)
  const wcWeight = new Map((wcs ?? []).map(w => [w.id as number, w.weight as number]))

  // places: the same RPCs the region and state pages read
  const regionsUsed = [...new Set(entries.map(e => regionNum.get(e.tournament_id)!))]
  const regionPlace = new Map<string, number>()
  await Promise.all(regionsUsed.map(async n => {
    const { data } = g === 'F'
      ? await db.rpc('girls_region_placements', { p_region: n, p_season: prev.id })
      : await db.rpc('region_placements', { p_region: n, p_gender: 'M', p_season: prev.id })
    for (const p of (data ?? []) as { wrestler_id: string; place: number }[]) if (p.wrestler_id) regionPlace.set(p.wrestler_id, p.place)
  }))
  const statePlace = new Map<string, number>()
  const { data: sp } = await db.rpc('state_placements', { p_gender: g, p_season: prev.id })
  for (const p of (sp ?? []) as { wrestler_id: string; place: number }[]) if (p.wrestler_id) statePlace.set(p.wrestler_id, p.place)

  const names = new Map<string, string>()
  for (const c of chunk([...new Set(entries.map(e => e.wrestler_id))])) {
    const { data } = await db.from('wrestlers').select('id, first_name, last_name').in('id', c)
    for (const w of data ?? []) names.set(w.id, `${w.first_name ?? ''} ${w.last_name ?? ''}`.trim())
  }
  const rl = await regionLabels(g, prev.id).catch(() => ({ label: (n: number) => `Region ${n}` }))

  const seen = new Set<string>()
  const qualifiers: RegionQualifier[] = []
  for (const e of entries) {
    if (seen.has(e.wrestler_id)) continue
    seen.add(e.wrestler_id)
    const r = roster.get(e.wrestler_id)!, school = schools.get(r.school_id)
    if (!school) continue
    const n = regionNum.get(e.tournament_id)!
    qualifiers.push({
      wrestler_id: e.wrestler_id, name: names.get(e.wrestler_id) ?? '', school,
      weight: r.weight ?? r.last_weight ?? null, lastWeight: wcWeight.get(e.weight_class_id) ?? null,
      region: rl.label(n),
      regionPlace: regionPlace.get(e.wrestler_id) ?? null,
      statePlace: statePlace.get(e.wrestler_id) ?? null, stateQualifier: stateEntered.has(e.wrestler_id),
      wrestled: wrestled?.has(e.wrestler_id) ?? false,
    })
  }
  qualifiers.sort((a, b) => (a.weight ?? 999) - (b.weight ?? 999) || (a.statePlace ?? 99) - (b.statePlace ?? 99) || (a.regionPlace ?? 99) - (b.regionPlace ?? 99) || a.name.localeCompare(b.name))
  return { teams, qualifiers, lastSeasonLabel: prev.label }
}
