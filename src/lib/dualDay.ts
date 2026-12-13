// One day of duals for the Dual Result Import task (Kyle 2026-12-03: "each day with duals needs a task ... every dual for
// that day attached ... if there are matches we don't have, we need to review and create. if we have matches without
// results we need to review"). A scheduled dual / tri-quad pairing / dual tournament is matched to the wrestled duals of
// that date by its two schools (either order). Server key: the schedule is service-role only.
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { classifyPlayoff, playoffDates, playoffGroups } from '@/lib/teamPlayoffs'
import { matchSchoolNames } from '@/lib/matchSchools'
import { schoolKey } from '@/lib/bracketIntake/floWrestlerList'

type Db = ReturnType<typeof createSupabaseAdmin>
export type DayItem = {
  key: string                        // the card id: a dual's event id, a pairing's matchup id; a dual tournament: its event id
  eventId: string; kind: string; label: string; group: string | null
  a: number | null; b: number | null; aName: string; bName: string
  result: { id: string; score: string; line: string; pts: string } | null   // the wrestled dual; line = "Collingswood over Audubon", pts = "42–21" (winner's first)
  results?: { id: string; label: string; line: string; pts: string }[]      // a dual tournament: the duals among its teams that day
  closed: 'didnt_happen' | null
  emailed?: { id: string; received_at: string; status: string; after: boolean } | null   // its result came in by email (after: the email arrived after the result was already imported — a correction?)
}
// A result that came in by email (emailed_results), on the day's task (Kyle 2026-12-13: "we should automatically see
// results that come via mail there at the top and then any match listed for the day that got its results via email
// will show that they came in"). here: it is for this task's date; itemKey: the scheduled dual it belongs to;
// imported: that dual already has its result
// why: what it is waiting on — 'waiting' (its dual has no result yet: load and import it), 'changed' (it arrived after
// the dual was imported and its score is different: a correction), 'again' (arrived after, same score and bout count),
// 'untied' (its two schools couldn't be told, so it isn't known whether it is in)
export type DayEmail = { id: string; received_at: string; meet_date: string | null; team1: string | null; team2: string | null; team1_score: number | null; team2_score: number | null; bouts: number | null; gender: 'M' | 'F' | null; status: string; body: string; here: boolean; itemKey: string | null; imported: boolean; after: boolean
  why: 'waiting' | 'changed' | 'again' | 'untied'; onFile: string | null; dualId: string | null }
export type DayMail = { ready: boolean; hooked: boolean; duals: DayEmail[]; other: { id: string; received_at: string; from_addr: string | null; subject: string | null; body: string }[] }
// extra: duals that came in but aren't on the schedule — a team playoff dual (Kyle 2026-12-03) says which, and whether
// it's marked is_playoff yet (the task marks them itself)
// disagreements: a live-scored dual whose TrackWrestling import differs (the live result stays official) — for review
export type DayReport = { date: string; items: DayItem[]; extra: { id: string; label: string; score: string; line: string; pts: string; playoff: string | null; marked: boolean }[]; open: number; playoffDay: boolean; disagreements: { id: number; dual_meet_id: string; label: string; what: string; live: string | null; imported: string | null }[]; mail: DayMail }

export async function dualDay(g: 'M' | 'F', date: string, db: Db = createSupabaseAdmin()): Promise<DayReport> {
  const side = g === 'F' ? 'girls' : 'boys'
  const [{ data: evs }, { data: dms }] = await Promise.all([
    db.from(`${side}_schedule_events`).select('id, kind, name, title, status, reason, teams, home_school_id, host_school_id')
      .eq('date_start', date).in('kind', ['dual', 'tri', 'quad', 'dual_tournament']).in('status', ['pushed', 'hidden']),
    db.from(g === 'F' ? 'dual_meets_girls' : 'dual_meets').select('id, season_id, team1_school_id, team2_school_id, team1_score, team2_score, is_playoff, created_at').eq('meet_date', date),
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
  const mail = await dayMail(g, date, items, dms ?? [], db)
  return { date, items, extra, open: items.filter(i => !i.result && !i.closed).length + disagreements.length, playoffDay, disagreements, mail }
}

const key = (x: string) => schoolKey(x).replace(/(regional|township|twp|highschool|hs)$/g, '')
/**
 * The emailed results for a day's task: every one for that date (handled or not), plus every one still waiting from any
 * other day. Each is tied to its dual by its two schools. The schools are read against that day's own teams first (the
 * schedule and the duals wrestled), so a name Track spells its own way still lands; when only one of the two can be
 * told and that school has one dual that day, the day and the one school decide it. One that was waiting when its
 * dual's result went in is marked done here, so the list empties as imports are saved; one that arrived after the
 * result stays (a correction).
 */
async function dayMail(g: 'M' | 'F', date: string, items: DayItem[], dms: DM0[], db: Db): Promise<DayMail> {
  const hooked = !!process.env.RESEND_WEBHOOK_SECRET
  const side = g === 'F' ? 'girls' : 'boys'
  const { data, error } = await db.from('emailed_results').select('*').or(`status.eq.new,meet_date.eq.${date}`).order('received_at', { ascending: false }).limit(400)
  if (error) return { ready: false, hooked, duals: [], other: [] }
  const rows = (data ?? []).filter(r => r.kind !== 'dual' || r.gender == null || r.gender === g)
  const mails = rows.filter(r => r.kind === 'dual')
  // the other days these are for: their duals and their scheduled teams
  const days = [...new Set(mails.map(r => r.meet_date as string | null).filter((d): d is string => !!d && d !== date))]
  const [{ data: dm2 }, { data: ev2 }] = days.length ? await Promise.all([
    db.from(g === 'F' ? 'dual_meets_girls' : 'dual_meets').select('id, meet_date, team1_school_id, team2_school_id, team1_score, team2_score, created_at').in('meet_date', days).limit(5000),
    db.from(`${side}_schedule_events`).select('date_start, teams').in('date_start', days).eq('status', 'pushed').in('kind', ['dual', 'tri', 'quad', 'dual_tournament']).limit(5000),
  ]) : [{ data: [] }, { data: [] }]
  const dmsOf = (d: string): DM0[] => (d === date ? dms : ((dm2 ?? []) as (DM0 & { meet_date: string })[]).filter(x => x.meet_date === d))
  const pairsOf = (d: string): [number, number][] => [
    ...dmsOf(d).filter(x => x.team1_school_id != null && x.team2_school_id != null).map(x => [x.team1_school_id!, x.team2_school_id!] as [number, number]),
    ...(d === date ? items.filter(i => i.a != null && i.b != null).map(i => [i.a!, i.b!] as [number, number]) : []),
  ]
  const poolIds = new Map<string, Set<number>>()
  for (const d of [date, ...days]) {
    const set = new Set<number>(pairsOf(d).flat())
    if (d !== date) for (const e of ev2 ?? []) if (e.date_start === d) for (const t of (e.teams ?? []) as number[]) set.add(t)
    poolIds.set(d, set)
  }
  const all = [...new Set([...poolIds.values()].flatMap(x => [...x]))]
  const names = new Map<number, string>()
  for (let i = 0; i < all.length; i += 300) { const { data: sc } = await db.from('schools').select('id, display_name').in('id', all.slice(i, i + 300)); for (const x of sc ?? []) names.set(x.id, x.display_name) }
  const memo = new Map<string, number | null>()
  const school = async (name: string | null, d: string): Promise<number | null> => {
    if (!name) return null
    const k = `${d}|${name}`
    if (memo.has(k)) return memo.get(k)!
    const pool = [...(poolIds.get(d) ?? [])]
    const m = await matchSchoolNames(name, { gender: g }).catch(() => null)
    let id: number | null = m && m.schoolId != null && m.confidence !== 'low' && m.confidence !== 'none' ? m.schoolId : null
    if (id == null || !pool.includes(id)) {
      // that day's teams: the same name with "High School" / "Regional" / a state tag aside, then the matcher's other candidates
      const same = pool.filter(p => key(names.get(p) ?? '') === key(name))
      const alt = (m?.alternates ?? []).map(x => x.schoolId).filter(x => pool.includes(x))
      const inPool = same.length === 1 ? same[0] : !same.length && new Set(alt).size === 1 ? alt[0] : null
      if (inPool != null) id = inPool
    }
    memo.set(k, id)
    return id
  }
  const pair = (x: number | null, y: number | null, a: number | null, b: number | null) => x != null && y != null && ((x === a && y === b) || (x === b && y === a))
  const duals: DayEmail[] = []
  const done: string[] = []
  for (const r of mails) {
    const d = r.meet_date as string | null, here = d === date
    let a = d ? await school(r.team1, d) : null, b = d ? await school(r.team2, d) : null
    // one school known, and it has one dual that day: that dual
    if (d && (a == null) !== (b == null)) {
      const known = (a ?? b)!, its = pairsOf(d).filter(p => p.includes(known)), others = new Set(its.map(p => (p[0] === known ? p[1] : p[0])))
      if (others.size === 1) { const o = [...others][0]; if (a == null) a = o; else b = o }
    }
    const item = here ? items.find(i => pair(a, b, i.a, i.b)) ?? null : null
    const dm = d ? dmsOf(d).find(x => pair(a, b, x.team1_school_id, x.team2_school_id)) ?? null : null
    const after = !!dm?.created_at && r.received_at > dm.created_at
    let status = r.status as string
    if (status === 'new' && dm && !after) { status = 'done'; done.push(r.id) }
    // the newest email for a dual is the one its row shows
    if (item && !item.emailed) item.emailed = { id: r.id, received_at: r.received_at, status, after }
    const mine = dm ? (dm.team1_school_id === a ? [dm.team1_score, dm.team2_score] : [dm.team2_score, dm.team1_score]) : null
    const sameScore = !!mine && Number(mine[0]) === Number(r.team1_score) && Number(mine[1]) === Number(r.team2_score)
    const why: DayEmail['why'] = a == null || b == null ? 'untied' : !dm ? 'waiting' : sameScore ? 'again' : 'changed'
    if (here || status === 'new') duals.push({ id: r.id, received_at: r.received_at, meet_date: d, team1: r.team1, team2: r.team2, team1_score: r.team1_score, team2_score: r.team2_score, bouts: r.bouts, gender: r.gender, status, body: r.body ?? '', here, itemKey: item?.key ?? null, imported: !!dm, after,
      why, onFile: mine && mine[0] != null ? `${r.team1} ${mine[0]} · ${r.team2} ${mine[1]}` : null, dualId: dm?.id ?? null })
  }
  if (done.length) await db.from('emailed_results').update({ status: 'done', handled_by: 'imported', handled_at: new Date().toISOString() }).in('id', done)
  const other = rows.filter(r => r.kind === 'other' && r.status === 'new').map(r => ({ id: r.id, received_at: r.received_at, from_addr: r.from_addr, subject: r.subject, body: r.body ?? '' }))
  return { ready: true, hooked, duals, other }
}
type DM0 = { id: string; team1_school_id: number | null; team2_school_id: number | null; team1_score: number | null; team2_score: number | null; created_at?: string | null }
