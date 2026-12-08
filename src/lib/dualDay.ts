// One day of duals for the Dual Result Import task (Kyle 2026-12-03: "each day with duals needs a task ... every dual for
// that day attached ... if there are matches we don't have, we need to review and create. if we have matches without
// results we need to review"). A scheduled dual / tri-quad pairing / dual tournament is matched to the wrestled duals of
// that date by its two schools (either order). Server key: the schedule is service-role only.
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { classifyPlayoff, playoffDates, playoffGroups } from '@/lib/teamPlayoffs'

type Db = ReturnType<typeof createSupabaseAdmin>
export type DayItem = {
  key: string                        // the card id: a dual's event id, a pairing's matchup id; a dual tournament: its event id
  eventId: string; kind: string; label: string; group: string | null
  a: number | null; b: number | null; aName: string; bName: string
  result: { id: string; score: string; line: string; pts: string } | null   // the wrestled dual; line = "Collingswood over Audubon", pts = "42–21" (winner's first)
  results?: { id: string; label: string; line: string; pts: string }[]      // a dual tournament: the duals among its teams that day
  closed: 'didnt_happen' | null
}
// extra: duals that came in but aren't on the schedule — a team playoff dual (Kyle 2026-12-03) says which, and whether
// it's marked is_playoff yet (the task marks them itself)
// disagreements: a live-scored dual whose TrackWrestling import differs (the live result stays official) — for review
export type DayReport = { date: string; items: DayItem[]; extra: { id: string; label: string; score: string; line: string; pts: string; playoff: string | null; marked: boolean }[]; open: number; playoffDay: boolean; disagreements: { id: number; dual_meet_id: string; label: string; what: string; live: string | null; imported: string | null }[] }

export async function dualDay(g: 'M' | 'F', date: string, db: Db = createSupabaseAdmin()): Promise<DayReport> {
  const side = g === 'F' ? 'girls' : 'boys'
  const [{ data: evs }, { data: dms }] = await Promise.all([
    db.from(`${side}_schedule_events`).select('id, kind, name, title, status, reason, teams, home_school_id, host_school_id')
      .eq('date_start', date).in('kind', ['dual', 'tri', 'quad', 'dual_tournament']).in('status', ['pushed', 'hidden']),
    db.from(g === 'F' ? 'dual_meets_girls' : 'dual_meets').select('id, season_id, team1_school_id, team2_school_id, team1_score, team2_score, is_playoff').eq('meet_date', date),
  ])
  // a dual marked "didn't happen" here is hidden with that reason; other hidden events aren't the day's
  const events = (evs ?? []).filter(e => e.status === 'pushed' || /^didn't happen/.test(e.reason ?? ''))
  const groups = events.filter(e => e.kind === 'tri' || e.kind === 'quad')
  const { data: mus } = groups.length ? await db.from(`${side}_schedule_matchups`).select('id, event_id, school_a, school_b, status, dual_meet_id').in('event_id', groups.map(e => e.id)) : { data: [] }
  const ids = new Set<number>()
  for (const e of events) for (const t of (e.teams ?? []) as number[]) ids.add(t)
  for (const d of dms ?? []) { if (d.team1_school_id) ids.add(d.team1_school_id); if (d.team2_school_id) ids.add(d.team2_school_id) }
  const { data: sch } = ids.size ? await db.from('schools').select('id, display_name').in('id', [...ids]) : { data: [] }
  const nm = new Map((sch ?? []).map(s => [s.id as number, s.display_name as string]))
  const name = (id: number | null) => (id != null ? nm.get(id) : null) ?? 'TBD'
  const used = new Set<string>()
  type DM = { team1_school_id: number | null; team2_school_id: number | null; team1_score: number | null; team2_score: number | null }
  const score = (d: DM) =>
    d.team1_score == null ? 'no score' : `${name(d.team1_school_id)} ${d.team1_score} – ${d.team2_score} ${name(d.team2_school_id)}`
  // the winner first (Kyle 2026-12-07: "instead of doing the vs. maybe go with over. Collingswood over Audubon")
  const over = (d: DM): { line: string; pts: string } => {
    const a = name(d.team1_school_id), b = name(d.team2_school_id), x = d.team1_score, y = d.team2_score
    if (x == null || y == null) return { line: `${a} vs ${b}`, pts: 'no score' }
    if (x === y) return { line: `${a} tied ${b}`, pts: `${x}–${y}` }
    return x > y ? { line: `${a} over ${b}`, pts: `${x}–${y}` } : { line: `${b} over ${a}`, pts: `${y}–${x}` }
  }
  const find = (a: number | null, b: number | null) => {
    if (a == null || b == null) return null
    const d = (dms ?? []).find(x => !used.has(x.id) && ((x.team1_school_id === a && x.team2_school_id === b) || (x.team1_school_id === b && x.team2_school_id === a)))
    if (d) used.add(d.id)
    return d ? { id: d.id, score: score(d), ...over(d) } : null
  }
  const items: DayItem[] = []
  for (const e of events) {
    const teams = (e.teams ?? []) as number[]
    const closed = e.status === 'hidden' ? 'didnt_happen' as const : null
    if (e.kind === 'dual') {
      const [a, b] = [teams[0] ?? null, teams[1] ?? null]
      items.push({ key: e.id, eventId: e.id, kind: 'dual', label: `${name(a)} vs ${name(b)}`, group: null, a, b, aName: name(a), bName: name(b), result: find(a, b), closed })
    } else if (e.kind === 'dual_tournament') {
      const set = new Set(teams)
      const res = (dms ?? []).filter(x => !used.has(x.id) && set.has(x.team1_school_id) && set.has(x.team2_school_id))
      res.forEach(x => used.add(x.id))
      items.push({ key: e.id, eventId: e.id, kind: 'dual_tournament', label: e.name, group: e.name, a: null, b: null, aName: '', bName: '',
        result: res.length ? { id: res[0].id, score: `${res.length} dual${res.length === 1 ? '' : 's'} in`, line: e.name, pts: `${res.length} dual${res.length === 1 ? '' : 's'} in` } : null, results: res.map(x => ({ id: x.id, label: score(x), ...over(x) })), closed })
    } else {
      const label = e.title ?? (e.host_school_id ? `${name(e.host_school_id)} ${e.kind === 'tri' ? 'Tri' : 'Quad'}` : `${e.kind === 'tri' ? 'Tri' : 'Quad'} · host TBD`)
      for (const m of (mus ?? []).filter(x => x.event_id === e.id)) {
        const linked = m.dual_meet_id ? (dms ?? []).find(x => x.id === m.dual_meet_id) : undefined
        if (linked) used.add(linked.id)
        items.push({ key: m.id, eventId: e.id, kind: e.kind, label: `${name(m.school_a)} vs ${name(m.school_b)}`, group: label, a: m.school_a, b: m.school_b, aName: name(m.school_a), bName: name(m.school_b),
          result: linked ? { id: linked.id, score: score(linked), ...over(linked) } : find(m.school_a, m.school_b), closed: closed ?? (m.status === 'didnt_happen' ? 'didnt_happen' : null) })
      }
    }
  }
  // the team playoffs: on a playoff date, a dual between two seeded teams of one bracket (src/lib/teamPlayoffs.ts)
  const seasonId = (dms ?? []).find(d => d.season_id)?.season_id ?? null
  const [brackets, pDates] = seasonId ? await Promise.all([playoffGroups(g, seasonId, db), playoffDates(g, seasonId, db)]) : [new Map(), [] as string[]]
  const playoffDay = pDates.includes(date)
  const extra = (dms ?? []).filter(d => !used.has(d.id)).map(d => {
    const c = playoffDay && d.team1_school_id && d.team2_school_id ? classifyPlayoff(brackets, d.team1_school_id, d.team2_school_id) : null
    return { id: d.id, label: `${name(d.team1_school_id)} vs ${name(d.team2_school_id)}`, score: score(d), ...over(d), playoff: c ? `${c.group.label} ${c.round}` : null, marked: !!d.is_playoff }
  })
  const { data: dis } = await db.from('dual_import_disagreements').select('id, dual_meet_id, what, live_value, import_value').eq('gender', g).eq('meet_date', date).is('resolved_at', null)
  const disagreements = (dis ?? []).map(x => { const d = (dms ?? []).find(m => m.id === x.dual_meet_id); return { id: x.id, dual_meet_id: x.dual_meet_id, label: d ? `${name(d.team1_school_id)} vs ${name(d.team2_school_id)}` : 'a dual', what: x.what, live: x.live_value, imported: x.import_value } })
  return { date, items, extra, open: items.filter(i => !i.result && !i.closed).length + disagreements.length, playoffDay, disagreements }
}
