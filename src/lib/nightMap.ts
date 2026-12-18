// The night map (Kyle 2026-12-17, mock only for now: Aesthetic Tool → Home): the state as Kyle drew it for "Wrestle like
// you're from Jersey" (his drawing with the counties, Graphics/NJ w- Counties.svg → src/data/njMap.json) with a point wherever there is wrestling
// that night — a dual at the home team, a tri / quad / tournament at its host. A point opens the match-up and each
// team's highest rated wrestlers ("ranked wrestlers would be highest rated on the team"). School positions were made
// once from the schools' addresses and fitted to the drawing, which is not a true map: a point is in the right part
// of the state, not on the exact spot. Server key: the schedule tables are service-role only.
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { withGrade } from '@/lib/personName'
import map from '@/data/njMap.json'
import { unstable_cache } from 'next/cache'
import { PUBLIC_DATA_TAG } from '@/lib/supabase/public-cached'
import { easternDate } from '@/lib/challenge'

type Db = ReturnType<typeof createSupabaseAdmin>
const POS = map.schools as unknown as Record<string, [number, number]>
const TOP = 3            // wrestlers shown per team
const FIELD_TOP = 5      // wrestlers shown for a tournament's whole field
const NEAR = 26          // drawing units: points closer than this share one numbered point

export type MapWrestler = { id: string; name: string; weight: number | null; rating: number }
export type MapTeam = { id: number; name: string; logo: string | null; top: MapWrestler[] }
export type MapEvent = {
  id: string; kind: 'dual' | 'tri' | 'quad' | 'dual_tournament' | 'tournament'; title: string; time: string | null
  host: string | null; teams: MapTeam[]; teamCount: number; field: MapWrestler[]; href: string | null
  score: string | null   // a dual already wrestled: "Collingswood 42, Audubon 27"
}
export type MapPoint = { key: string; x: number; y: number; events: MapEvent[] }
export type NightMap = { date: string; gender: 'M' | 'F'; points: MapPoint[]; unplaced: MapEvent[]; total: number; today?: string }

const label = (seasonId: number) => `${seasonId - 1}-${String(seasonId).slice(2)}`
async function inChunks<T>(ids: number[], run: (c: number[]) => PromiseLike<{ data: T[] | null }>): Promise<T[]> {
  const out: T[] = []
  for (let i = 0; i < ids.length; i += 150) out.push(...((await run(ids.slice(i, i + 150))).data ?? []))
  return out
}

export async function nightMap(g: 'M' | 'F', date: string, db: Db = createSupabaseAdmin()): Promise<NightMap> {
  const side = g === 'F' ? 'girls' : 'boys'
  const { data: evs, error: evErr } = await db.from(`${side}_schedule_events`)
    .select('id, season_id, kind, name, title, meet_time, home_school_id, host_school_id, teams, tournament_id, date_start, date_end')
    .eq('status', 'pushed').lte('date_start', date).or(`date_start.eq.${date},date_end.gte.${date}`)
    .in('kind', ['dual', 'tri', 'quad', 'dual_tournament', 'tournament'])
  // a failed read is an error, never "nothing tonight": the home page keeps what it had instead of saving an empty night
  if (evErr) throw new Error(`night map schedule: ${evErr.message}`)
  type Ev = { id: string; season_id: number; kind: MapEvent['kind']; name: string | null; title: string | null; meet_time: string | null; home_school_id: number | null; host_school_id: number | null; teams: number[] | null; tournament_id: string | null }
  const events = (evs ?? []) as Ev[]
  if (!events.length) return { date, gender: g, points: [], unplaced: [], total: 0 }
  const seasonId = events[0].season_id
  // a tournament with no host on the schedule is placed at the school on its Tournament Hub record
  const tids = [...new Set(events.filter(e => e.tournament_id && (e.home_school_id ?? e.host_school_id) == null).map(e => e.tournament_id!))]
  if (tids.length) {
    const { data } = await db.from(g === 'F' ? 'in_season_tournaments_girls' : 'in_season_tournaments').select('id, location_school_id').in('id', tids)
    const at = new Map((data ?? []).map(t => [t.id as string, t.location_school_id as number | null]))
    for (const e of events) if (e.tournament_id && (e.home_school_id ?? e.host_school_id) == null) e.host_school_id = at.get(e.tournament_id) ?? null
  }
  const ids = [...new Set(events.flatMap(e => [...(e.teams ?? []), e.home_school_id, e.host_school_id]).filter((x): x is number => x != null))]

  const [schools, ratings, duals] = await Promise.all([
    inChunks<{ id: number; display_name: string; logo_url: string | null; is_nj: boolean | null }>(ids, c => db.from('schools').select('id, display_name, logo_url, is_nj').in('id', c)),
    inChunks<{ wrestler_id: string; school_id: number; hammer_score: number | null; weight_class: number | null }>(ids, c => db.from('wrestler_hammer_scores').select('wrestler_id, school_id, hammer_score, weight_class').eq('gender', g).eq('season', label(seasonId)).in('school_id', c).not('hammer_score', 'is', null).order('hammer_score', { ascending: false }).limit(4000)),
    db.from(g === 'F' ? 'dual_meets_girls' : 'dual_meets').select('team1_school_id, team2_school_id, team1_score, team2_score').eq('meet_date', date).not('team1_score', 'is', null).then(r => r.data ?? []),
  ])
  const sch = new Map(schools.map(s => [s.id, s]))
  // the highest rated on each team: a few more than shown are read, so one who has graduated or is out of state drops out
  const bySchool = new Map<number, typeof ratings>()
  for (const r of ratings) { const l = bySchool.get(r.school_id) ?? bySchool.set(r.school_id, []).get(r.school_id)!; if (l.length < TOP + 5) l.push(r) }
  const wids = [...new Set([...bySchool.values()].flat().map(r => r.wrestler_id))]
  const people = new Map<string, { first_name: string; last_name: string; graduation_year: number | null; is_oos: boolean | null }>()
  for (let i = 0; i < wids.length; i += 150) {
    const { data } = await db.from('wrestlers').select('id, first_name, last_name, graduation_year, is_oos').in('id', wids.slice(i, i + 150))
    for (const w of data ?? []) people.set(w.id, w)
  }
  const topOf = (schoolId: number, n = TOP): MapWrestler[] => (bySchool.get(schoolId) ?? []).flatMap(r => {
    const p = people.get(r.wrestler_id)
    if (!p || p.is_oos || (p.graduation_year != null && p.graduation_year < seasonId)) return []
    return [{ id: r.wrestler_id, name: withGrade(`${p.first_name} ${p.last_name}`.trim(), p.graduation_year, seasonId), weight: r.weight_class, rating: Math.round(Number(r.hammer_score) * 10) / 10 }]
  }).slice(0, n)
  const team = (id: number): MapTeam => ({ id, name: sch.get(id)?.display_name ?? 'TBD', logo: sch.get(id)?.logo_url ?? null, top: topOf(id) })
  const name = (id: number | null) => (id != null ? sch.get(id)?.display_name : null) ?? null

  const points = new Map<number, MapEvent[]>(), unplaced: MapEvent[] = []
  for (const e of events) {
    const site = e.home_school_id ?? e.host_school_id
    const teams = (e.teams ?? []).filter(t => sch.has(t))
    const big = e.kind === 'tournament' || e.kind === 'dual_tournament'
    // a dual lists the visitor first, the home team second
    const order = e.kind === 'dual' && site != null ? [...teams.filter(t => t !== site), ...teams.filter(t => t === site)] : teams
    let score: string | null = null
    if (e.kind === 'dual' && order.length === 2) {
      const d = duals.find(x => (x.team1_school_id === order[0] && x.team2_school_id === order[1]) || (x.team1_school_id === order[1] && x.team2_school_id === order[0]))
      if (d) { const a = d.team1_school_id === order[0] ? [d.team1_score, d.team2_score] : [d.team2_score, d.team1_score]; score = `${name(order[0])} ${a[0]}, ${name(order[1])} ${a[1]}` }
    }
    const field = big ? teams.flatMap(t => topOf(t, FIELD_TOP).map(w => ({ ...w, name: `${w.name} · ${name(t)}` }))).sort((a, b) => b.rating - a.rating).slice(0, FIELD_TOP) : []
    const ev: MapEvent = {
      id: e.id, kind: e.kind, time: e.meet_time, host: name(site), score,
      title: e.title?.trim() || (e.kind === 'dual' && order.length === 2 ? `${name(order[0])} at ${name(order[1])}` : big ? (e.name ?? 'Tournament') : `${name(site) ?? 'Host TBD'} ${e.kind === 'tri' ? 'Tri' : 'Quad'}`),
      teams: big ? [] : order.map(team), teamCount: teams.length, field,
      href: e.kind === 'dual' ? `/meets/${e.id}` : e.tournament_id ? `/tournaments/${e.tournament_id}` : null,
    }
    if (site != null && POS[String(site)]) (points.get(site) ?? points.set(site, []).get(site)!).push(ev)
    else unplaced.push(ev)
  }
  // points on top of each other share one numbered point (Bergen and Essex on a full night)
  const out: MapPoint[] = []
  for (const [site, list] of [...points].sort((a, b) => b[1].length - a[1].length)) {
    const [x, y] = POS[String(site)]
    const near = out.find(p => Math.hypot(p.x - x, p.y - y) < NEAR)
    if (near) { const n = near.events.length, m = list.length; near.x = Math.round((near.x * n + x * m) / (n + m)); near.y = Math.round((near.y * n + y * m) / (n + m)); near.events.push(...list) }
    else out.push({ key: String(site), x, y, events: [...list] })
  }
  return { date, gender: g, points: out, unplaced, total: events.length }
}

/** Tonight's map for a home page (Kyle 2026-12-17: live on /boys and /girls above 7 Things): today in Eastern time,
 *  kept 5 minutes per side and night; null on a night with nothing scheduled or if the read fails (the section is
 *  simply left off). */
export async function tonightMap(g: 'M' | 'F'): Promise<NightMap | null> {
  const date = easternDate()
  try {
    const m = await unstable_cache(() => nightMap(g, date), ['night-map', g, date], { revalidate: 300, tags: [PUBLIC_DATA_TAG] })()
    return m.total > 0 ? { ...m, today: date } : null
  } catch (e) { console.error('[night-map]', g, date, (e as Error).message); return null }
}

const KINDS = ['dual', 'tri', 'quad', 'dual_tournament', 'tournament']
/** The nearest day before or after `from` with something on the schedule, and that day's map (Kyle 2026-12-18: an
 *  arrow each side of the date "so that they can quickly see the next day or the previous day with results"). Days
 *  with nothing are passed over; null when there is none that way. Kept 5 minutes per side, day and direction. */
export async function stepNight(g: 'M' | 'F', from: string, dir: 'prev' | 'next'): Promise<NightMap | null> {
  return unstable_cache(async () => {
    const db = createSupabaseAdmin(), side = g === 'F' ? 'girls' : 'boys'
    let q = db.from(`${side}_schedule_events`).select('date_start').eq('status', 'pushed').in('kind', KINDS)
    q = dir === 'next' ? q.gt('date_start', from).order('date_start', { ascending: true }) : q.lt('date_start', from).order('date_start', { ascending: false })
    const { data, error } = await q.limit(1)
    if (error) throw new Error(`night map step: ${error.message}`)
    const date = data?.[0]?.date_start as string | undefined
    return date ? nightMap(g, date, db) : null
  }, ['night-map-step', g, from, dir], { revalidate: 300, tags: [PUBLIC_DATA_TAG] })()
}
/** one day's map for the public (the arrows' way back to today) */
export const dayMap = (g: 'M' | 'F', date: string) => unstable_cache(() => nightMap(g, date), ['night-map', g, date], { revalidate: 300, tags: [PUBLIC_DATA_TAG] })()
