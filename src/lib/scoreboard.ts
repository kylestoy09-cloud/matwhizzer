// The home page score ticker (Kyle 2026-12-04, Concept A): one day's duals — each scheduled dual and tri / quad
// pairing, its score once the result is in — filtered to the Top 25 or a section.
//   The day shown: Kyle's rule — a day's duals show from 3 PM (Eastern) the day before (its matchups), through the
//   import of its scores, until 3 PM the day after; a day with no duals moves on to the next day that has them.
//   Top 25: the newest published state team Whizzer ranking; until there is one, the same measure it starts from —
//   each school's roster Whizzer Resume Ratings added up (src/lib/rolledRoster.ts), cached an hour.
import { unstable_cache } from 'next/cache'
import { teamRanks } from '@/lib/publicRankings'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { getWorkingSeason } from '@/lib/season-context'
import { seasonRosters } from '@/lib/rolledRoster'

type Db = ReturnType<typeof createSupabaseAdmin>
// all (Kyle 2026-12-08): every dual of the day — ranked teams' duals first (best rank), then the rest by the two teams'
// WRR added together
// tournaments (Kyle 2026-12-13, mock first): only the day's tournaments
export const FILTERS = ['all', 'top25', 'North I', 'North II', 'Central', 'South', 'tournaments'] as const
export type ScoreFilter = (typeof FILTERS)[number]
export type Tile = { id: string; href: string; away: { id: number | null; name: string; score: number | null }; home: { id: number | null; name: string; score: number | null }; status: string; section: string | null; final: boolean; live?: boolean }
// ranks: the place in front of each school's name — All / Top 25: its State rank (Kyle 2026-12-06); a section: its
// sectional rank (Kyle 2026-12-10). tags: a school from outside the picked section carries its own section after its name.
// events: the day's tournaments, each a box that opens its page (Kyle 2026-12-13: "add tournament links in the score ticker")
export type EventTile = { id: string; name: string; href: string; days: string | null }
export type Scoreboard = { date: string; prev: string | null; next: string | null; filter: ScoreFilter; total: number; tiles: Tile[]; ranks?: Record<number, number>; tags?: Record<number, string>; events?: EventTile[] }

const easternNow = () => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map(x => [x.type, x.value]))
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) }
}
const addDays = (d: string, n: number) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10) }

/** every date with duals this season (scheduled or wrestled) */
async function dualDates(g: 'M' | 'F', db: Db): Promise<string[]> {
  const side = g === 'F' ? 'girls' : 'boys'
  const season = await getWorkingSeason(g)
  const { data: s } = await db.from('seasons').select('id').eq('year_label', season.label).maybeSingle()
  const [{ data: ev }, { data: dm }] = await Promise.all([
    db.from(`${side}_schedule_events`).select('date_start').eq('status', 'pushed').in('kind', ['dual', 'tri', 'quad']).limit(5000),
    s ? db.from(g === 'F' ? 'dual_meets_girls' : 'dual_meets').select('meet_date').eq('season_id', s.id).limit(10000) : Promise.resolve({ data: [] }),
  ])
  return [...new Set([...(ev ?? []).map(e => e.date_start as string), ...((dm ?? []) as { meet_date: string }[]).map(d => d.meet_date)])].sort()
}

/** this season's tournaments on the Hub (not the ones turned off), each with every day it runs */
async function seasonTournaments(g: 'M' | 'F', db: Db): Promise<{ id: string; name: string; start: string; end: string }[]> {
  const season = await getWorkingSeason(g)
  const { data } = await db.from(g === 'F' ? 'in_season_tournaments_girls' : 'in_season_tournaments').select('id, name, start_date, end_date').eq('season', season.label).is('inactive_at', null).not('start_date', 'is', null).limit(1000)
  return (data ?? []).map(t => ({ id: t.id as string, name: t.name as string, start: t.start_date as string, end: ((t.end_date as string | null) ?? (t.start_date as string)) })).map(t => (t.end < t.start || t.end > addDays(t.start, 6) ? { ...t, end: t.start } : t))
}
const daysOf = (t: { start: string; end: string }) => { const out: string[] = []; for (let d = t.start; d <= t.end; d = addDays(d, 1)) out.push(d); return out }

/** the day to open on (Kyle's 3 PM rule), else the next day with duals, else the last one */
export function defaultDay(dates: string[]) {
  const now = easternNow()
  const base = now.hour >= 15 ? now.date : addDays(now.date, -1)
  return dates.find(d => d >= base) ?? dates[dates.length - 1] ?? base
}

/** each NJ school's strength: its roster's Whizzer Resume Ratings added up (src/lib/rolledRoster.ts) — the ticker's
 *  measure for teams without a published rank, and the Top 25 until the first ranking is published */
async function buildStrength(g: 'M' | 'F'): Promise<Record<number, number>> {
  const db = createSupabaseAdmin()
  const season = await getWorkingSeason(g)
  const { data: s } = await db.from('seasons').select('id').eq('year_label', season.label).maybeSingle()
  if (!s) return {}
  const rosters = await seasonRosters(g, s.id, null, db)
  const { data: nj } = await db.from('schools').select('id').eq('is_nj', true).limit(2000)
  const njIds = new Set((nj ?? []).map(x => x.id as number))
  const wids = [...new Set([...rosters.values()].flatMap(r => [...r.wrestlers]))]
  const best = new Map<string, { season: string; v: number }>()
  for (let i = 0; i < wids.length; i += 300) {
    const { data: hs } = await db.from('wrestler_hammer_scores').select('wrestler_id, season, hammer_score').in('wrestler_id', wids.slice(i, i + 300))
    for (const h of hs ?? []) { const c = best.get(h.wrestler_id); if (!c || h.season > c.season) best.set(h.wrestler_id, { season: h.season, v: Number(h.hammer_score) || 0 }) }
  }
  return Object.fromEntries([...rosters].filter(([sid]) => njIds.has(sid)).map(([sid, r]) => [sid, Math.round([...r.wrestlers].reduce((n, w) => n + (best.get(w)?.v ?? 0), 0) * 100) / 100]))
}
const strength = (g: 'M' | 'F') => unstable_cache(() => buildStrength(g), ['scoreboard-strength', g], { revalidate: 3600 })().catch(() => buildStrength(g))

/** the Top 25: the newest published Whiz Rank State team list (what the public rankings show; Kyle 2026-12-08 — it read
 *  the old ranking_published table, which never had a 2026-27 ranking), else the 25 strongest rosters */
async function buildTop25(g: 'M' | 'F'): Promise<number[]> {
  const db = createSupabaseAdmin()
  const season = await getWorkingSeason(g)
  const { data: wk } = await db.from('individual_ranking_weeks').select('id').eq('gender', g).eq('season_id', season.id).not('published_at', 'is', null).order('published_at', { ascending: false }).limit(1).maybeSingle()
  if (wk) {
    const { data: l } = await db.from('team_ranking_lists').select('school_ids').eq('gender', g).eq('season_id', season.id).eq('week_id', wk.id).eq('list', 'State').maybeSingle()
    const ids = ((l?.school_ids ?? []) as number[]).slice(0, 25)
    if (ids.length) return ids
  }
  const st = await strength(g)
  return Object.entries(st).sort((a, b) => b[1] - a[1]).slice(0, 25).map(([id]) => Number(id))
}
const top25 = (g: 'M' | 'F') => unstable_cache(() => buildTop25(g), ['scoreboard-top25-v2', g], { revalidate: 600 })().catch(() => buildTop25(g))

/** the published State rank (1–25) and team strength (roster WRR added up) of every school — the ticker's All order, and
 *  the 7 Things Hub's Upcoming Week (Kyle 2026-12-08) */
export async function teamStanding(g: 'M' | 'F'): Promise<{ rank: Record<number, number>; strength: Record<number, number> }> {
  const [list, st] = await Promise.all([top25(g), strength(g)])
  return { rank: Object.fromEntries(list.map((id, i) => [id, i + 1])), strength: st }
}

// pin: the fan's schools (favorite first, then followed): their duals always show, first (Kyle 2026-12-04)
// withTournaments: the day's tournaments ride along (events), their days count as days to stop on, and the
// 'tournaments' filter shows only them
export async function scoreboard(g: 'M' | 'F', filter: ScoreFilter, date: string | null, db: Db = createSupabaseAdmin(), pin: number[] = [], withTournaments = false): Promise<Scoreboard> {
  const side = g === 'F' ? 'girls' : 'boys'
  if (!withTournaments && filter === 'tournaments') filter = 'top25'
  const tourns = withTournaments ? await seasonTournaments(g, db) : []
  const tDays = [...new Set(tourns.flatMap(daysOf))]
  const dates = filter === 'tournaments' ? tDays.sort() : [...new Set([...(await dualDates(g, db)), ...tDays])].sort()
  const day = date && /^\d{4}-\d\d-\d\d$/.test(date) ? date : defaultDay(dates)
  const prev = [...dates].reverse().find(d => d < day) ?? null, next = dates.find(d => d > day) ?? null
  const [{ data: evs }, { data: dms }] = await Promise.all([
    db.from(`${side}_schedule_events`).select('id, kind, teams, home_school_id, host_school_id, meet_time').eq('status', 'pushed').eq('date_start', day).in('kind', ['dual', 'tri', 'quad']),
    db.from(g === 'F' ? 'dual_meets_girls' : 'dual_meets').select('id, team1_school_id, team2_school_id, team1_score, team2_score').eq('meet_date', day),
  ])
  const groups = (evs ?? []).filter(e => e.kind !== 'dual')
  const { data: mus } = groups.length ? await db.from(`${side}_schedule_matchups`).select('id, event_id, school_a, school_b').in('event_id', groups.map(e => e.id)).neq('status', 'didnt_happen') : { data: [] }
  // [away, home] — the home team (the host of a tri / quad) second
  const order = (a: number | null, b: number | null, home: number | null): [number | null, number | null] => (home != null && a === home ? [b, a] : [a, b])
  const sched: { id: string; away: number | null; home: number | null; time: string | null }[] = []
  for (const e of evs ?? []) {
    if (e.kind === 'dual') { const t = (e.teams ?? []) as number[]; const [a, h] = order(t[0] ?? null, t[1] ?? null, e.home_school_id); sched.push({ id: e.id, away: a, home: h, time: e.meet_time }) }
    else for (const m of (mus ?? []).filter(x => x.event_id === e.id)) { const [a, h] = order(m.school_a, m.school_b, e.host_school_id); sched.push({ id: m.id, away: a, home: h, time: e.meet_time }) }
  }
  const ids = new Set<number>()
  for (const x of sched) { if (x.away) ids.add(x.away); if (x.home) ids.add(x.home) }
  for (const d of dms ?? []) { if (d.team1_school_id) ids.add(d.team1_school_id); if (d.team2_school_id) ids.add(d.team2_school_id) }
  const { data: sch } = ids.size ? await db.from('schools').select('id, display_name, section').in('id', [...ids]) : { data: [] }
  const info = new Map((sch ?? []).map(s => [s.id as number, { name: s.display_name as string, section: (s.section as string | null) ?? null }]))
  const nm = (id: number | null) => (id != null ? info.get(id)?.name : null) ?? 'TBD'
  const pair = (a: number | null, b: number | null) => [a ?? 0, b ?? 0].sort((x, y) => x - y).join('|')
  // a wrestled dual replaces its scheduled tile; one not on the schedule shows too (team1 = home)
  const done = new Map((dms ?? []).map(d => [pair(d.team1_school_id, d.team2_school_id), d]))
  const tiles: Tile[] = []
  const used = new Set<string>()
  for (const x of sched) {
    const d = done.get(pair(x.away, x.home))
    if (d) used.add(d.id)
    const sAway = d ? (d.team1_school_id === x.away ? d.team1_score : d.team2_score) : null, sHome = d ? (d.team1_school_id === x.home ? d.team1_score : d.team2_score) : null
    const final = !!d && d.team1_score != null
    tiles.push({ id: d?.id ?? x.id, href: `/meets/${d?.id ?? x.id}`, away: { id: x.away, name: nm(x.away), score: final ? sAway : null }, home: { id: x.home, name: nm(x.home), score: final ? sHome : null },
      status: final ? 'Final' : x.time ?? 'Scheduled', section: x.home != null ? info.get(x.home)?.section ?? null : null, final })
  }
  for (const d of (dms ?? []).filter(x => !used.has(x.id))) {
    const final = d.team1_score != null
    tiles.push({ id: d.id, href: `/meets/${d.id}`, away: { id: d.team2_school_id, name: nm(d.team2_school_id), score: final ? d.team2_score : null }, home: { id: d.team1_school_id, name: nm(d.team1_school_id), score: final ? d.team1_score : null },
      status: final ? 'Final' : 'Scheduled', section: d.team1_school_id ? info.get(d.team1_school_id)?.section ?? null : null, final })
  }
  // live scoring (Kyle 2026-12-06: "make the ticker update live"): a dual an admin is scoring shows its running score and
  // how many bouts are in; a scored dual awaiting its import shows Final from the live score
  {
    const ids = tiles.filter(t => !t.final).map(t => t.id)
    const { data: lives } = ids.length ? await db.from('live_duals').select('*').in('card_id', ids) : { data: [] }
    if (lives?.length) {
      const { data: bouts } = await db.from('live_bouts').select('card_id, winner').in('card_id', lives.map(l => l.card_id))
      const inN = new Map<string, number>()
      for (const b of bouts ?? []) if (b.winner) inN.set(b.card_id as string, (inN.get(b.card_id as string) ?? 0) + 1)
      const totalN = new Map<string, number>()
      for (const b of bouts ?? []) totalN.set(b.card_id as string, (totalN.get(b.card_id as string) ?? 0) + 1)
      for (const l of lives) {
        const t = tiles.find(x => x.id === l.card_id)
        if (!t || l.hidden) continue   // a dual a parent added isn't public until Mat Whizzer approves it
        const flip = l.away_school_id != null && l.away_school_id === t.home.id
        t.away.score = Number(flip ? l.home_score : l.away_score); t.home.score = Number(flip ? l.away_score : l.home_score)
        if (l.status === 'final') { t.final = true; t.status = 'Final' }
        // a parent's submitted result, waiting for Mat Whizzer (Kyle 2026-12-11)
        else if (l.submitted_at) t.status = 'Final score being checked'
        else { t.live = true; t.status = `Live · ${inN.get(l.card_id as string) ?? 0} of ${totalN.get(l.card_id as string) || (g === 'F' ? 12 : 14)}` }   // girls duals have 12 weights (review 2026-12-06)
      }
    }
  }
  const total = tiles.length
  let shown = tiles
  const fmt = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
  const events: EventTile[] | undefined = withTournaments
    ? tourns.filter(t => t.start <= day && day <= t.end).sort((a, b) => a.name.localeCompare(b.name)).map(t => ({ id: t.id, name: t.name, href: `/tournaments/${t.id}`, days: t.end > t.start ? `${fmt(t.start)} – ${fmt(t.end)}` : null }))
    : undefined
  if (filter === 'tournaments') return { date: day, prev, next, filter, total, tiles: [], events }
  const pinRank = (x: Tile) => { const r = [x.away.id, x.home.id].map(id => (id == null ? -1 : pin.indexOf(id))).filter(i => i >= 0); return r.length ? Math.min(...r) : Infinity }
  let ranks: Record<number, number> | undefined
  if (filter === 'top25') { const list = await top25(g); ranks = Object.fromEntries(list.map((id, i) => [id, i + 1])); const t = new Set(list); shown = tiles.filter(x => pinRank(x) < Infinity || (x.away.id != null && t.has(x.away.id)) || (x.home.id != null && t.has(x.home.id))) }
  let tags: Record<number, string> | undefined
  if (filter !== 'all' && filter !== 'top25') {
    shown = tiles.filter(x => pinRank(x) < Infinity || [x.away.id, x.home.id].some(id => id != null && info.get(id)?.section === filter))
    // each school's own sectional rank, and its section after the name when it isn't the picked one (Kyle 2026-12-10: "when
    // a school outside the section is facing someone in the section, keep their section rank, but … throw their section
    // behind their name")
    const tr = await teamRanks(g)
    ranks = {}; tags = {}
    for (const t of shown) for (const id of [t.away.id, t.home.id]) {
      if (id == null) continue
      const r = tr[id]?.section?.rank
      if (r) ranks[id] = r
      const sec = info.get(id)?.section
      if (sec && sec !== filter) tags[id] = sec
    }
  }
  // finals first, then by start time
  const mins = (t: string) => { const m = /(\d{1,2})(?::(\d{2}))?\s*([ap])/i.exec(t); return m ? (Number(m[1]) % 12 + (m[3].toLowerCase() === 'p' ? 12 : 0)) * 60 + Number(m[2] ?? 0) : 9999 }
  if (filter === 'all') {
    // All: the fan's schools first, then duals with a ranked team (its best-ranked team first), then the rest by the two
    // teams' strength added together (Kyle 2026-12-08: "ranked teams first and then everyone else … on total match wrr score")
    const [list, st] = await Promise.all([top25(g), strength(g)])
    ranks = Object.fromEntries(list.map((id, i) => [id, i + 1]))
    const best = (x: Tile) => Math.min(...[x.away.id, x.home.id].map(id => (id != null && ranks![id]) || Infinity))
    const sum = (x: Tile) => (x.away.id != null ? st[x.away.id] ?? 0 : 0) + (x.home.id != null ? st[x.home.id] ?? 0 : 0)
    shown = [...tiles].sort((a, b) => pinRank(a) - pinRank(b) || best(a) - best(b) || sum(b) - sum(a) || a.home.name.localeCompare(b.home.name))
  } else shown.sort((a, b) => pinRank(a) - pinRank(b) || Number(!!b.live) - Number(!!a.live) || Number(b.final) - Number(a.final) || mins(a.status) - mins(b.status) || a.home.name.localeCompare(b.home.name))
  return { date: day, prev, next, filter, total, tiles: shown, ...(ranks ? { ranks } : {}), ...(tags ? { tags } : {}), ...(events ? { events } : {}) }
}
