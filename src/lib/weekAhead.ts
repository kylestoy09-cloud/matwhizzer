// The Upcoming Week Snap Shot (Kyle 2026-12-08: "this will tell us the highest rated duals of the upcoming week. any matches
// that could impact power point standings. potential individual matches we could see … same for tournaments … ranked guys —
// all things future"). Built on demand in the 7 Things Hub's Weekly Report tab for a Monday–Sunday week; Kyle checks the
// lines he wants and publishes them as that week's Upcoming Week report. Every line carries its date: once the date has
// passed, the public report drops it.
// Tabs: State, then each section (boys North I / North II / Central / South, girls North / South — Kyle 2026-12-08: "split
// off for each section so that i can do it by section and know the rankings within sections"). A section tab holds the
// duals and tournaments its schools are in, ranked with that section's published lists (team and individual); its
// tables are titled with the section ("North I — Biggest Duals") so the published report keeps them apart.
//   Biggest Duals         ranked teams first (best rank), then the two rosters' WRR added — each side's and the total
//   Ranked Teams' Duals   every dual with a ranked team ("all matches from top ranked teams" — the power-point duals)
//   Closest Duals         the smallest gap between the two rosters' WRR
//   Matchups to Watch     the bouts our lineup game projects in the week's duals (src/lib/dualPredictions.ts
//                         predictUpcoming), and the ranked wrestlers of different schools at a tournament's weight — where
//                         each could happen, every wrestler's WRR. Kept when worth a look (ranked vs ranked, ranked vs a
//                         top-20 WRR at the weight, two top-20s, last season's placers, rematches, close calls), best first.
//   Tournaments           each tournament: at each weight, the ranked and top-20 wrestlers of its teams, with their WRR
// Roster WRR = a roster's ratings added up (the ticker's measure; src/lib/scoreboard.ts) — not the ~40-point team WRR on the
// rankings. Each side reads only its own tables.
import type { SupabaseClient } from '@supabase/supabase-js'
import { getWorkingSeason } from '@/lib/season-context'
import { teamStanding } from '@/lib/scoreboard'
import { predictUpcoming } from '@/lib/dualPredictions'
import { profileNameMap } from '@/lib/snapshot/extra'
import { schoolSections, WHIZ_SECTIONS } from '@/lib/whizRank'

type Db = SupabaseClient
export type WeekRow = { key: string; date: string; cells: string[] }
export type WeekPanel = { title: string; badge?: string; headers: string[]; rows: WeekRow[] }
export type WeekTab = { key: string; label: string; panels: WeekPanel[] }
export type WeekAhead = { week: string; end: string; tabs: WeekTab[] }

export const addDays = (d: string, n: number) => { const t = new Date(`${d}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10) }
/** the Monday of a date's week (weeks run Monday–Sunday) */
export const weekOf = (d: string) => { const t = new Date(`${d}T12:00:00Z`); return addDays(d, -((t.getUTCDay() + 6) % 7)) }
const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'numeric', day: 'numeric', timeZone: 'UTC' })
const KIND: Record<string, string> = { pin: 'Fall', fall: 'Fall', tech: 'TF', major: 'MD', dec: 'Dec', ot: 'OT Dec', decision: 'Dec', forfeit: 'Forfeit' }
const PLACE = (n: number) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`
const f2 = (n: number) => (Math.round(n * 100) / 100).toFixed(2)
const f1 = (n: number | undefined) => (n == null ? '—' : (Math.round(n * 10) / 10).toFixed(1))

type Dual = { key: string; date: string; away: number; home: number; where: string }

export async function buildWeekAhead(db: Db, g: 'M' | 'F', weekStart: string): Promise<WeekAhead> {
  const side = g === 'F' ? 'girls' : 'boys'
  const week = weekOf(weekStart), end = addDays(week, 6)
  const season = await getWorkingSeason(g)
  const label = `${season.id - 1}-${String(season.id).slice(2)}`

  // ── the week's events ──
  const { data: evs } = await db.from(`${side}_schedule_events`).select('id, kind, name, title, date_start, date_end, home_school_id, host_school_id, teams')
    .eq('status', 'pushed').gte('date_start', week).lte('date_start', end).in('kind', ['dual', 'tri', 'quad', 'tournament', 'dual_tournament'])
  const groups = (evs ?? []).filter(e => e.kind === 'tri' || e.kind === 'quad')
  const { data: mus } = groups.length ? await db.from(`${side}_schedule_matchups`).select('id, event_id, school_a, school_b').in('event_id', groups.map(e => e.id)).neq('status', 'didnt_happen') : { data: [] }
  const tourneys = (evs ?? []).filter(e => e.kind === 'tournament' || e.kind === 'dual_tournament')
  const schoolIds = [...new Set([...(evs ?? []).flatMap(e => [...((e.teams ?? []) as number[]), e.host_school_id, e.home_school_id]), ...(mus ?? []).flatMap(m => [m.school_a, m.school_b])].filter((x): x is number => x != null))]
  const sch = new Map<number, string>()
  for (let i = 0; i < schoolIds.length; i += 300) { const { data } = await db.from('schools').select('id, display_name').in('id', schoolIds.slice(i, i + 300)); for (const s of data ?? []) sch.set(s.id as number, s.display_name as string) }
  const nm = (id: number | null | undefined) => (id != null ? sch.get(id) : null) ?? 'TBD'
  const order = (a: number | null, b: number | null, home: number | null): [number | null, number | null] => (home != null && a === home ? [b, a] : [a, b])
  const duals: Dual[] = []
  for (const e of evs ?? []) {
    if (e.kind === 'dual') { const t = (e.teams ?? []) as number[]; const [a, h] = order(t[0] ?? null, t[1] ?? null, e.home_school_id); if (a && h) duals.push({ key: e.id, date: e.date_start, away: a, home: h, where: `Dual at ${nm(h)}` }) }
    else if (e.kind === 'tri' || e.kind === 'quad') for (const m of (mus ?? []).filter(x => x.event_id === e.id)) {
      const [a, h] = order(m.school_a, m.school_b, e.host_school_id)
      if (a && h) duals.push({ key: m.id, date: e.date_start, away: a, home: h, where: `${e.kind === 'tri' ? 'Tri' : 'Quad'} at ${nm(e.host_school_id ?? h)}` })
    }
  }

  // ── rankings: State and each section's newest published lists (team and individual) ──
  const { strength } = await teamStanding(g)
  const scopes = ['State', ...WHIZ_SECTIONS[g]]
  const teamRank = new Map<string, Record<number, number>>(scopes.map(s => [s, {}]))
  const indRank = new Map<string, Map<string, number>>(scopes.map(s => [s, new Map()]))
  const rankedAt = new Map<string, { w: number; school: number | null }>()   // ranked wrestlers (any board): weight and school
  const { data: wk } = await db.from('individual_ranking_weeks').select('id').eq('gender', g).eq('season_id', season.id).not('published_at', 'is', null).order('published_at', { ascending: false }).limit(1).maybeSingle()
  if (wk) {
    const { data: lists } = await db.from('team_ranking_lists').select('list, school_ids').eq('gender', g).eq('season_id', season.id).eq('week_id', wk.id).in('list', scopes)
    for (const l of lists ?? []) teamRank.set(l.list as string, Object.fromEntries(((l.school_ids ?? []) as number[]).slice(0, 25).map((id, i) => [id, i + 1])))
    for (const [stage, entity, scope] of [['state', 'state', 'State'], ...WHIZ_SECTIONS[g].map(s => ['section', s, s])] as [string, string, string][]) {
      const { data } = await db.from('individual_rankings').select('wrestler_id, school_id, weight_class, manual_rank').eq('week_id', wk.id).eq('gender', g).eq('stage', stage).eq('stage_entity', entity).not('manual_rank', 'is', null).lte('manual_rank', 25).limit(2000)
      for (const r of data ?? []) { indRank.get(scope)!.set(r.wrestler_id as string, Number(r.manual_rank)); rankedAt.set(r.wrestler_id as string, { w: Number(r.weight_class), school: r.school_id as number | null }) }
    }
  }
  const secOf = await schoolSections(db as never, g)   // school → its Whiz Rank section

  // ── every wrestler's WRR this season; the top 20 at each weight ──
  const wrrRows: { wrestler_id: string; hammer_score: number; weight_class: string; school_id: number | null }[] = []
  for (let f = 0; ; f += 1000) {
    const { data } = await db.from('wrestler_hammer_scores').select('wrestler_id, hammer_score, weight_class, school_id').eq('gender', g).eq('season', label).order('wrestler_id').range(f, f + 999)
    wrrRows.push(...((data ?? []) as typeof wrrRows)); if (!data || data.length < 1000) break
  }
  const wrrOf = new Map(wrrRows.map(r => [r.wrestler_id, Number(r.hammer_score)]))
  const top20 = new Map<string, number>()
  const byW = new Map<string, typeof wrrRows>()
  for (const r of wrrRows) if (r.weight_class) (byW.get(r.weight_class) ?? byW.set(r.weight_class, []).get(r.weight_class)!).push(r)
  for (const list of byW.values()) list.sort((a, b) => Number(b.hammer_score) - Number(a.hammer_score)).slice(0, 20).forEach((r, i) => top20.set(r.wrestler_id, i + 1))

  // ── our prediction for every dual (the lineup game) ──
  const games = await predictUpcoming(db as never, g, season.id, duals.map(d => ({ key: d.key, date: d.date, homeId: d.home, awayId: d.away })))
  const pred = (d: Dual) => {
    const x = games.get(d.key)
    if (!x) return '—'
    return x.home === x.away ? `Even ${x.home}–${x.away}` : x.home > x.away ? `${nm(d.home)} ${x.home}–${x.away}` : `${nm(d.away)} ${x.away}–${x.home}`
  }

  // ── last season's placings and who has met, for the wrestlers that matter this week ──
  const pool = [...new Set([...[...games.values()].flatMap(x => (x?.lineup ?? []).flatMap(b => [b.home?.id, b.away?.id])), ...rankedAt.keys(), ...top20.keys()].filter((x): x is string => !!x))]
  const placed = new Map<string, string>()
  {
    const { data: ts } = await db.from('tournaments').select('id, tournament_type').eq('season_id', season.id - 1).eq('gender', g).in('tournament_type', ['district', 'region', 'state'])
    const typeOf = new Map((ts ?? []).map(t => [String(t.id), t.tournament_type as string]))
    const lvl: Record<string, number> = { state: 3, region: 2, district: 1 }
    const bestP = new Map<string, { l: number; place: number; t: string }>()
    if (typeOf.size) for (let i = 0; i < pool.length; i += 200) {
      const { data: es } = await db.from('tournament_entries').select('id, wrestler_id, tournament_id').in('wrestler_id', pool.slice(i, i + 200)).in('tournament_id', [...typeOf.keys()])
      const entryOf = new Map((es ?? []).map(e => [e.id as string, e]))
      const ids = [...entryOf.keys()]
      for (let j = 0; j < ids.length; j += 200) {
        const { data: ps } = await db.from('placements').select('entry_id, place').in('entry_id', ids.slice(j, j + 200))
        for (const p of ps ?? []) {
          const e = entryOf.get(p.entry_id as string); if (!e || !p.place) continue
          const t = typeOf.get(String(e.tournament_id))!; const l = lvl[t] ?? 0
          const c = bestP.get(e.wrestler_id as string)
          if (!c || l > c.l || (l === c.l && Number(p.place) < c.place)) bestP.set(e.wrestler_id as string, { l, place: Number(p.place), t })
        }
      }
    }
    for (const [w, p] of bestP) placed.set(w, `${p.t[0].toUpperCase()}${p.t.slice(1)} ${PLACE(p.place)}`)
  }
  const met = new Set<string>()
  for (let i = 0; i < pool.length; i += 150) {
    const { data } = await db.from('wrestler_match_score_log').select('wrestler_id, opponent_wrestler_id').eq('gender', g).in('season', [label, `${season.id - 2}-${String(season.id - 1).slice(2)}`]).in('wrestler_id', pool.slice(i, i + 150)).limit(20000)
    for (const r of data ?? []) if (r.opponent_wrestler_id) met.add(`${r.wrestler_id}|${r.opponent_wrestler_id}`)
  }
  const names = await profileNameMap(db as never, [...new Set([...pool, ...wrrRows.filter(r => top20.has(r.wrestler_id)).map(r => r.wrestler_id)])])

  // ── one tab ──
  const tabFor = (scope: string): WeekTab => {
    const isState = scope === 'State'
    const inScope = (id: number | null | undefined) => isState || (id != null && secOf.get(id) === scope)
    const tr = teamRank.get(scope) ?? {}, ir = indRank.get(scope) ?? new Map<string, number>()
    const T = (t: string) => (isState ? t : `${scope} — ${t}`)
    const tn = (id: number) => `${tr[id] ? `#${tr[id]} ` : ''}${nm(id)}`
    const best = (d: Dual) => Math.min(tr[d.away] ?? 99, tr[d.home] ?? 99)
    const st = (id: number) => strength[id] ?? 0
    const myDuals = duals.filter(d => inScope(d.away) || inScope(d.home))
    const dualRow = (d: Dual): WeekRow => ({ key: d.key, date: d.date, cells: [day(d.date), `${tn(d.away)} @ ${tn(d.home)}`, f2(st(d.away)), f2(st(d.home)), f2(st(d.away) + st(d.home)), pred(d)] })
    const dualHeaders = ['Date', 'Dual', 'Away Roster WRR', 'Home Roster WRR', 'Total', 'Whizzer Prediction']
    const biggest = [...myDuals].sort((a, b) => best(a) - best(b) || (st(b.away) + st(b.home)) - (st(a.away) + st(a.home))).slice(0, 20)
    const ranked = myDuals.filter(d => best(d) < 99).sort((a, b) => a.date.localeCompare(b.date) || best(a) - best(b))
    const closest = myDuals.filter(d => st(d.away) > 0 && st(d.home) > 0).sort((a, b) => Math.abs(st(a.away) - st(a.home)) - Math.abs(st(b.away) - st(b.home))).slice(0, 20)

    // a wrestler: his rank on this tab's board (else his top-20 place at the weight), name, school
    const who = (id: string, school: number) => {
      const r = ir.get(id), t = top20.get(id)
      return `${r ? `#${r} ` : t ? `(WRR #${t}) ` : ''}${names.get(id) ?? 'TBD'} (${nm(school)})${placed.has(id) ? ` · '${String(season.id - 1).slice(2)} ${placed.get(id)}` : ''}`
    }
    const worth = (a: string, h: string, close: boolean) => {
      let s = 0
      const ra = ir.get(a), rh = ir.get(h), ta = top20.get(a), th = top20.get(h)
      if (ra && rh) s += 50 - Math.min(ra, rh)
      else if ((ra && th) || (rh && ta)) s += 30
      else if (ta && th) s += 20
      if (placed.has(a) && placed.has(h)) s += 15; else if ((placed.has(a) && (rh || th)) || (placed.has(h) && (ra || ta))) s += 10
      if (met.has(`${a}|${h}`) || met.has(`${h}|${a}`)) s += 8
      if (close && (ra || rh || ta || th || placed.has(a) || placed.has(h))) s += 6
      return s
    }
    const bouts: (WeekRow & { score: number })[] = []
    for (const d of myDuals) {
      const x = games.get(d.key); if (!x) continue
      for (const b of x.lineup) {
        if (!b.home || !b.away) continue
        const a = b.away.id, h = b.home.id
        const score = worth(a, h, b.rank != null && b.rank >= 15 && b.rank <= 18)
        if (!score) continue
        const winner = b.winner === 'home' ? names.get(h) : b.winner === 'away' ? names.get(a) : null
        bouts.push({ key: `${d.key}-${b.weight}`, date: d.date, score, cells: [day(d.date), String(b.weight), who(a, d.away), f1(wrrOf.get(a)), who(h, d.home), f1(wrrOf.get(h)), d.where, winner ? `${winner} by ${KIND[b.kind ?? ''] ?? b.kind}` : 'Even'] })
      }
    }

    // tournaments: the ranked and top-20 wrestlers of the teams entered (a section's own teams on its tab)
    const tRows: WeekRow[] = []
    for (const t of [...tourneys].sort((a, b) => a.date_start.localeCompare(b.date_start))) {
      const teams = new Set(((t.teams ?? []) as number[]).filter(id => inScope(id)))
      if (!teams.size) continue
      const tname = (t.title as string | null) || (t.name as string)
      const last = ((t.date_end as string | null) ?? t.date_start) as string
      const at = new Map<number, { id: string; school: number; r: number | null; t20: number | null }[]>()
      const seen = new Set<string>()
      for (const [id, x] of rankedAt) if (x.school != null && teams.has(x.school) && (ir.has(id) || top20.has(id))) { seen.add(id); (at.get(x.w) ?? at.set(x.w, []).get(x.w)!).push({ id, school: x.school, r: ir.get(id) ?? null, t20: top20.get(id) ?? null }) }
      for (const r of wrrRows) if (r.school_id != null && teams.has(r.school_id) && top20.has(r.wrestler_id) && !seen.has(r.wrestler_id)) { const w = Number(r.weight_class); (at.get(w) ?? at.set(w, []).get(w)!).push({ id: r.wrestler_id, school: r.school_id, r: null, t20: top20.get(r.wrestler_id)! }) }
      for (const w of [...at.keys()].sort((a, b) => a - b)) {
        const list = at.get(w)!.sort((a, b) => (a.r ?? 99) - (b.r ?? 99) || (a.t20 ?? 99) - (b.t20 ?? 99))
        if (new Set(list.map(x => x.school)).size < 2) continue
        tRows.push({ key: `${t.id}-${w}`, date: last, cells: [day(t.date_start), tname, String(w), list.slice(0, 6).map(x => `${who(x.id, x.school)} ${f1(wrrOf.get(x.id))}`).join(' · ')] })
        // the meetings that could happen there: two of them from different schools, best first
        let n = 0
        for (let i = 0; i < list.length && n < 3; i++) for (let j = i + 1; j < list.length && n < 3; j++) {
          const p = list[i], q = list[j]
          if (p.school === q.school) continue
          const score = worth(p.id, q.id, false)
          if (!score) continue
          n++
          bouts.push({ key: `${t.id}-${w}-${p.id}-${q.id}`, date: last, score, cells: [day(t.date_start), String(w), who(p.id, p.school), f1(wrrOf.get(p.id)), who(q.id, q.school), f1(wrrOf.get(q.id)), `Tournament: ${tname}`, '—'] })
        }
      }
    }
    bouts.sort((x, y) => y.score - x.score || x.date.localeCompare(y.date))

    return {
      key: scope, label: scope,
      panels: [
        { title: T('Biggest Duals'), badge: 'ranked teams first, then roster WRR', headers: dualHeaders, rows: biggest.map(dualRow) },
        { title: T("Ranked Teams' Duals"), badge: `every dual with a ${isState ? 'State' : scope}-ranked team`, headers: dualHeaders, rows: ranked.map(dualRow) },
        { title: T('Closest Duals'), badge: 'smallest roster WRR gap', headers: ['Date', 'Dual', 'Away Roster WRR', 'Home Roster WRR', 'Gap', 'Whizzer Prediction'],
          rows: closest.map(d => ({ key: d.key, date: d.date, cells: [day(d.date), `${tn(d.away)} @ ${tn(d.home)}`, f2(st(d.away)), f2(st(d.home)), f2(Math.abs(st(d.away) - st(d.home))), pred(d)] })) },
        { title: T('Matchups to Watch'), badge: 'from our projected lineups and the tournaments', headers: ['Date', 'Wt', 'Wrestler', 'WRR', 'Wrestler', 'WRR', 'Where', 'Whizzer Prediction'], rows: bouts.slice(0, 80).map(({ score: _s, ...r }) => r) },
        { title: T('Tournaments'), badge: 'ranked and top-20 WRR wrestlers entered', headers: ['Date', 'Tournament', 'Wt', 'Wrestlers (WRR)'], rows: tRows },
      ],
    }
  }

  return { week, end, tabs: scopes.map(tabFor) }
}
