// A fan's My Schools / My Wrestlers (Kyle 2026-12-06: cards on the home page under 7 Things). Read on the server for the
// signed-in fan only (their own users row), never cached publicly.
//   My Schools: their school (first) and the schools they follow — State rank, the next scheduled event, the last result.
//   My Wrestlers: the wrestlers they follow — school, weight, Whiz Rank, the last bout.
import { withGrade } from '@/lib/personName'
import { classYears } from '@/lib/gradeNames'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { getWorkingSeason } from '@/lib/season-context'
import { teamRanks } from '@/lib/publicRankings'
import { profileWhizRank } from '@/lib/whizRank'
import { OUTCOME_LABELS } from '@/lib/hammerScore'
import { projectLineups, projectLineupsFull } from '@/lib/matchCardSchedule'
import { roundRank } from '@/lib/snapshot/streaks'

type Side = 'M' | 'F'
// the next events (Kyle 2026-12-06): a dual / a tri-quad pairing carries its match card id (cardId), which the team-score
// prediction reads; a tournament links to its page
export type NextEvent = { date: string; kind: 'dual' | 'tournament'; label: string; href: string | null; cardId: string | null }
export type MySchool = { rankText?: string | null; id: number; name: string; logo: string | null; bg: string | null; color?: string | null; color2?: string | null; color3?: string | null; primary: boolean; rank: number | null
  next: { date: string; label: string; href: string | null } | null; last: { date: string; label: string; href: string } | null
  events?: NextEvent[] }
// the next 3 likely opponents (Kyle 2026-12-06): one per dual (the other team's projected starter at his weight, as the
// match card has it), then a tournament's top foes at his weight (by WRR) for the slots left
export type Foe = { date: string; event: string; kind: 'dual' | 'tournament'; id: string; name: string; school: string | null; options?: FoeOption[] }
// pick mode (Kyle 2026-12-09): one row per event, the expected opponent picked, and a dropdown
// of who else he could see there — the other team's roster (nearest weights first) or the tournament's field at his weight
export type FoeOption = { id: string; name: string; school: string | null; weight: string | null }
export type MyWrestler = { id: string; name: string; school: string | null; weight: string | null; rank: string | null; logo?: string | null; bg?: string | null; color?: string | null; color2?: string | null; color3?: string | null
  last: { date: string; won: boolean; how: string; opponent: string } | null; foes?: Foe[] }

// a school's best team ranking in words (Kyle 2026-12-07: as the wrestlers' "16th in South")
const ordinal = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? 'th'}`
const rankWords = (r?: { state: number | null; section: { name: string; rank: number } | null } | null) =>
  !r ? null : r.state != null ? `${ordinal(r.state)} in State` : r.section ? `${ordinal(r.section.rank)} in ${r.section.name}` : null
const easternToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date())

export async function followingFor(userId: string, g: Side, withNext = false, pick = false): Promise<{ schools: MySchool[]; wrestlers: MyWrestler[] }> {
  const db = createSupabaseAdmin()
  const { data: u } = await db.from('users').select('primary_school_id, followed_school_ids, followed_wrestler_ids').eq('id', userId).maybeSingle()
  if (!u) return { schools: [], wrestlers: [] }
  const side = g === 'F' ? 'girls' : 'boys'
  const season = await getWorkingSeason(g)
  const today = easternToday()
  // this side's only, then the cap (review 2026-12-06: a boys-only school showed on the girls page; the wrestler list was
  // cut to 20 before boys and girls were told apart, so 20+ boys could hide every girl followed)
  const allSchools = [...new Set([...(u.primary_school_id ? [u.primary_school_id as number] : []), ...((u.followed_school_ids ?? []) as number[])])]
  const { data: onSide } = allSchools.length ? await db.from(`${side}_schools`).select('school_id').in('school_id', allSchools) : { data: [] }
  const sideSet = new Set((onSide ?? []).map(r => r.school_id as number))
  const schoolIds = allSchools.filter(id => sideSet.has(id)).slice(0, 12)
  const allWrestlers = [...new Set((u.followed_wrestler_ids ?? []) as string[])].slice(0, 300)
  const { data: wg } = allWrestlers.length ? await db.from('wrestlers').select('id, gender').in('id', allWrestlers) : { data: [] }
  const sideW = new Set((wg ?? []).filter(w => (w.gender ?? 'M') === g).map(w => w.id as string))
  const wrestlerIds = allWrestlers.filter(id => sideW.has(id)).slice(0, 20)

  const [{ data: sch }, ranks] = await Promise.all([
    schoolIds.length ? db.from('schools').select('id, display_name, logo_url, header_background, color_primary, color_secondary, color_tertiary').in('id', schoolIds) : Promise.resolve({ data: [] }),
    teamRanks(g),
  ])
  const byId = new Map((sch ?? []).map(s => [s.id as number, s]))
  const name = async (ids: number[]) => {
    if (!ids.length) return new Map<number, string>()
    const { data } = await db.from('schools').select('id, display_name').in('id', ids)
    return new Map((data ?? []).map(s => [s.id as number, s.display_name as string]))
  }
  const schools: MySchool[] = await Promise.all(schoolIds.filter(id => byId.has(id)).map(async id => {
    const s = byId.get(id)!
    const [{ data: ev }, { data: dm }] = await Promise.all([
      db.from(`${side}_schedule_events`).select('id, kind, name, date_start, teams, home_school_id, tournament_id').eq('status', 'pushed').gte('date_start', today).contains('teams', [id]).order('date_start').limit(1),
      g === 'F'
        ? db.from('dual_meets_girls').select('id, meet_date, team1_school_id, team2_school_id, team1_score, team2_score').eq('season_id', season.id).or(`team1_school_id.eq.${id},team2_school_id.eq.${id}`).not('team1_score', 'is', null).order('meet_date', { ascending: false }).limit(1)
        : db.from('dual_meets').select('id, meet_date, team1_school_id, team2_school_id, team1_score, team2_score').eq('season_id', season.id).eq('gender', 'M').or(`team1_school_id.eq.${id},team2_school_id.eq.${id}`).not('team1_score', 'is', null).order('meet_date', { ascending: false }).limit(1),
    ])
    const e = ev?.[0], m = dm?.[0]
    let next: MySchool['next'] = null, last: MySchool['last'] = null
    if (e) {
      const opp = ((e.teams ?? []) as number[]).filter(t => t !== id)
      const nm = await name(opp)
      // a dual: "@ them" away, else "vs them"; it opens its match card (/meets/<event id>); a tournament its page
      next = { date: e.date_start as string, label: e.kind === 'dual' ? `${e.home_school_id != null && e.home_school_id !== id ? '@' : 'vs'} ${opp.map(o => nm.get(o) ?? '').filter(Boolean).join(', ') || e.name}` : e.name as string,
        href: e.kind === 'dual' ? `/meets/${e.id}` : e.tournament_id ? `/tournaments/${e.tournament_id}` : null }
    }
    if (m) {
      const us1 = m.team1_school_id === id, oppId = (us1 ? m.team2_school_id : m.team1_school_id) as number
      const us = (us1 ? m.team1_score : m.team2_score) as number, them = (us1 ? m.team2_score : m.team1_score) as number
      const nm = await name([oppId])
      last = { date: m.meet_date as string, label: `${us > them ? 'W' : us < them ? 'L' : 'T'} ${us}–${them} vs ${nm.get(oppId) ?? ''}`, href: `/meets/${m.id}` }
    }
    return { id, name: s.display_name as string, logo: s.logo_url as string | null, bg: s.header_background as string | null, color: s.color_primary as string | null, color2: s.color_secondary as string | null, color3: s.color_tertiary as string | null, primary: id === u.primary_school_id, rank: ranks[id]?.state ?? null, rankText: rankWords(ranks[id]), next, last }
  }))

  const wrestlers: MyWrestler[] = []
  if (wrestlerIds.length) {
    const [{ data: ws }, { data: hs }] = await Promise.all([
      db.from('wrestlers').select('id, first_name, last_name, suffix, gender, graduation_year').in('id', wrestlerIds),
      db.from('wrestler_hammer_scores').select('wrestler_id, weight_class, school_id').eq('season', season.label).in('wrestler_id', wrestlerIds),
    ])
    const h = new Map((hs ?? []).map(r => [r.wrestler_id as string, r]))
    const schNames = await name([...new Set((hs ?? []).map(r => r.school_id as number).filter(Boolean))])
    // the school's logo and color for the row (Kyle 2026-12-07: "do the same for wrestlers with logo and colors")
    const wsIds = [...new Set((hs ?? []).map(r => r.school_id as number).filter(Boolean))]
    const look = new Map(((wsIds.length ? (await db.from('schools').select('id, logo_url, header_background, color_primary, color_secondary, color_tertiary').in('id', wsIds)).data : []) ?? []).map(s => [s.id as number, { logo: s.logo_url as string | null, bg: s.header_background as string | null, color: s.color_primary as string | null, color2: s.color_secondary as string | null, color3: s.color_tertiary as string | null }]))
    for (const id of wrestlerIds) {
      const w = (ws ?? []).find(x => x.id === id)
      if (!w || (w.gender ?? 'M') !== g) continue
      const [lg, rank] = await Promise.all([
        lastBout(db, g, id),
        profileWhizRank(db, g, season.id, id).catch(() => null),
      ])
      const b = lg
      let last: MyWrestler['last'] = null
      if (b) {
        const { data: o } = b.opponent_wrestler_id ? await db.from('wrestlers').select('first_name, last_name, graduation_year').eq('id', b.opponent_wrestler_id).maybeSingle() : { data: null }
        last = { date: b.match_date as string, won: !!b.is_winner, how: OUTCOME_LABELS[b.outcome_rank as number] ?? '', opponent: o ? withGrade(`${o.first_name} ${o.last_name}`, o.graduation_year as number | null, seasonOfDate(b.match_date as string)) : 'Unknown' }
      }
      const hr = h.get(id)
      wrestlers.push({ id, name: withGrade([w.first_name, w.last_name, w.suffix].filter(Boolean).join(' '), w.graduation_year as number | null, season.id), school: hr?.school_id ? schNames.get(hr.school_id as number) ?? null : null,
        weight: (hr?.weight_class as string | null) ?? null, rank: rank && typeof rank === 'object' ? rank.text : null, last,
        logo: hr?.school_id ? look.get(hr.school_id as number)?.logo ?? null : null, bg: hr?.school_id ? look.get(hr.school_id as number)?.bg ?? null : null,
        color: hr?.school_id ? look.get(hr.school_id as number)?.color ?? null : null, color2: hr?.school_id ? look.get(hr.school_id as number)?.color2 ?? null : null, color3: hr?.school_id ? look.get(hr.school_id as number)?.color3 ?? null : null })
    }
  }
  if (withNext) {
    for (const sc of schools) sc.events = await nextEvents(db, g, sc.id, today, 3)
    const wh = new Map(((wrestlerIds.length ? (await db.from('wrestler_hammer_scores').select('wrestler_id, school_id, weight_class').eq('season', season.label).in('wrestler_id', wrestlerIds)).data : []) ?? []).map(r => [r.wrestler_id as string, r]))
    for (const w of wrestlers) {
      const r = wh.get(w.id), wt = Number(r?.weight_class)
      if (r?.school_id && wt) w.foes = pick ? await nextFoePicks(db, g, season.id, season.label, r.school_id as number, wt, w.id, today)
        : await nextFoes(db, g, season.id, season.label, r.school_id as number, wt, w.id, today)
    }
    // the next opponents carry their grade this season ("Name, Sr"; Kyle 2026-12-09)
    const yrs = await classYears(wrestlers.flatMap(w => (w.foes ?? []).flatMap(f => [f.id, ...(f.options ?? []).map(o => o.id)])), db as never)
    const gr = (id: string, n: string) => withGrade(n, yrs.get(id), season.id)
    for (const w of wrestlers) for (const f of w.foes ?? []) { f.name = gr(f.id, f.name); for (const o of f.options ?? []) o.name = gr(o.id, o.name) }
  }
  return { schools, wrestlers }
}

type Ev = { id: string; kind: string; name: string; date_start: string; teams: number[]; home_school_id: number | null; tournament_id: string | null }
/** a school's next events (from today), with its pairing in a tri / quad */
async function upcoming(db: ReturnType<typeof createSupabaseAdmin>, g: Side, schoolId: number, today: string, limit: number) {
  const side = g === 'F' ? 'girls' : 'boys'
  const { data } = await db.from(`${side}_schedule_events`).select('id, kind, name, date_start, teams, home_school_id, tournament_id').eq('status', 'pushed').gte('date_start', today).contains('teams', [schoolId]).order('date_start').limit(limit)
  const evs = (data ?? []) as Ev[]
  const groups = evs.filter(e => e.kind === 'tri' || e.kind === 'quad')
  const { data: mus } = groups.length ? await db.from(`${side}_schedule_matchups`).select('id, event_id, school_a, school_b').in('event_id', groups.map(e => e.id)).neq('status', 'didnt_happen') : { data: [] }
  return { evs, pairs: (mus ?? []).filter(m => m.school_a === schoolId || m.school_b === schoolId) as { id: string; event_id: string; school_a: number; school_b: number }[] }
}

async function schoolNameMap(db: ReturnType<typeof createSupabaseAdmin>, ids: number[]) {
  if (!ids.length) return new Map<number, string>()
  const { data } = await db.from('schools').select('id, display_name').in('id', [...new Set(ids)])
  return new Map((data ?? []).map(s => [s.id as number, s.display_name as string]))
}

/** a school's next 3 events: each dual and each of its tri / quad pairings (with its match card), each tournament */
async function nextEvents(db: ReturnType<typeof createSupabaseAdmin>, g: Side, schoolId: number, today: string, n: number): Promise<NextEvent[]> {
  const { evs, pairs } = await upcoming(db, g, schoolId, today, n + 2)
  const nm = await schoolNameMap(db, [...evs.flatMap(e => e.teams), ...pairs.flatMap(p => [p.school_a, p.school_b])])
  const out: NextEvent[] = []
  for (const e of evs) {
    if (e.kind === 'dual') {
      const opp = e.teams.filter(t => t !== schoolId)
      out.push({ date: e.date_start, kind: 'dual', label: `${e.home_school_id != null && e.home_school_id !== schoolId ? '@' : 'vs'} ${opp.map(o => nm.get(o) ?? '').join(', ') || e.name}`, href: `/meets/${e.id}`, cardId: e.id })
    } else if (e.kind === 'tri' || e.kind === 'quad') {
      for (const p of pairs.filter(x => x.event_id === e.id)) {
        const opp = p.school_a === schoolId ? p.school_b : p.school_a
        out.push({ date: e.date_start, kind: 'dual', label: `vs ${nm.get(opp) ?? 'TBD'} (${e.kind})`, href: `/meets/${p.id}`, cardId: p.id })
      }
    } else out.push({ date: e.date_start, kind: 'tournament', label: e.name, href: e.tournament_id ? `/tournaments/${e.tournament_id}` : null, cardId: null })
  }
  return out.slice(0, n)
}

/** a wrestler's next 3 likely opponents: a dual's projected starter at his weight; a tournament's top foes for the rest */
async function nextFoes(db: ReturnType<typeof createSupabaseAdmin>, g: Side, seasonId: number, seasonLabel: string, schoolId: number, weight: number, me: string, today: string): Promise<Foe[]> {
  const { evs, pairs } = await upcoming(db, g, schoolId, today, 4)
  const out: Foe[] = []
  for (const e of evs) {
    if (out.length >= 3) break
    const duals = e.kind === 'dual' ? [e.teams.find(t => t !== schoolId)].filter((x): x is number => x != null)
      : e.kind === 'tri' || e.kind === 'quad' ? pairs.filter(p => p.event_id === e.id).map(p => (p.school_a === schoolId ? p.school_b : p.school_a)) : null
    if (duals) {
      const lineups = await projectLineups(db as never, g, seasonId, duals)
      const nm = await schoolNameMap(db, duals)
      for (const opp of duals) {
        if (out.length >= 3) break
        const f = lineups.get(opp)?.get(weight)
        if (f && f.id !== me) out.push({ date: e.date_start, event: e.kind === 'dual' ? `vs ${nm.get(opp) ?? ''}` : `${e.kind} vs ${nm.get(opp) ?? ''}`, kind: 'dual', id: f.id, name: f.name, school: nm.get(opp) ?? null })
      }
    } else {
      // a tournament (or dual tournament): the best rated at his weight from the other teams there
      const others = e.teams.filter(t => t !== schoolId)
      if (!others.length) continue
      const { data } = await db.from('wrestler_hammer_scores').select('wrestler_id, school_id, hammer_score').eq('season', seasonLabel).eq('gender', g).eq('weight_class', String(weight)).in('school_id', others).order('hammer_score', { ascending: false }).limit(3 - out.length)
      const ids = (data ?? []).map(r => r.wrestler_id as string)
      const [{ data: ws }, nm] = await Promise.all([ids.length ? db.from('wrestlers').select('id, first_name, last_name').in('id', ids) : Promise.resolve({ data: [] }), schoolNameMap(db, (data ?? []).map(r => r.school_id as number))])
      for (const r of data ?? []) {
        const w = (ws ?? []).find(x => x.id === r.wrestler_id)
        out.push({ date: e.date_start, event: e.name, kind: 'tournament', id: r.wrestler_id as string, name: w ? `${w.first_name} ${w.last_name}` : '—', school: nm.get(r.school_id as number) ?? null })
      }
    }
  }
  return out.slice(0, 3)
}

/** pick mode: a wrestler's next 3 events (a dual, each tri / quad pairing, a tournament), each with the opponent he's
 *  expected to see and the others he could. A dual: the other team's projected starter at his weight, then its roster
 *  by nearest weight (rating breaks ties). A tournament: the best rated at his weight from the other teams there. */
async function nextFoePicks(db: ReturnType<typeof createSupabaseAdmin>, g: Side, seasonId: number, seasonLabel: string, schoolId: number, weight: number, me: string, today: string): Promise<Foe[]> {
  const { evs, pairs } = await upcoming(db, g, schoolId, today, 5)
  const out: Foe[] = []
  for (const e of evs) {
    if (out.length >= 3) break
    const duals = e.kind === 'dual' ? [e.teams.find(t => t !== schoolId)].filter((x): x is number => x != null)
      : e.kind === 'tri' || e.kind === 'quad' ? pairs.filter(p => p.event_id === e.id).map(p => (p.school_a === schoolId ? p.school_b : p.school_a)) : null
    if (duals) {
      const [full, nm] = await Promise.all([projectLineupsFull(db as never, g, seasonId, duals), schoolNameMap(db, duals)])
      for (const opp of duals) {
        if (out.length >= 3) break
        const x = full.get(opp), school = nm.get(opp) ?? null
        const dist = (w: number | null) => (w == null ? 999 : Math.abs(w - weight))
        const options: FoeOption[] = [...(x?.pool ?? [])].filter(m => m.id !== me)
          .sort((a, b) => dist(a.weight) - dist(b.weight) || (b.wrr ?? -1) - (a.wrr ?? -1) || a.name.localeCompare(b.name))
          .map(m => ({ id: m.id, name: m.name, school, weight: m.weight != null ? String(m.weight) : null }))
        const proj = x?.slots.get(weight)
        if (proj && proj.id !== me && !options.some(o => o.id === proj.id)) options.unshift({ id: proj.id, name: proj.name, school, weight: String(weight) })
        const first = (proj && proj.id !== me ? options.find(o => o.id === proj.id) : null) ?? options[0]
        if (!first) continue
        out.push({ date: e.date_start, event: e.kind === 'dual' ? `vs ${school ?? ''}` : `${e.kind} vs ${school ?? ''}`, kind: 'dual', id: first.id, name: first.name, school, options })
      }
    } else {
      const others = e.teams.filter(t => t !== schoolId)
      if (!others.length) continue
      const { data } = await db.from('wrestler_hammer_scores').select('wrestler_id, school_id, hammer_score').eq('season', seasonLabel).eq('gender', g).eq('weight_class', String(weight)).in('school_id', others).order('hammer_score', { ascending: false }).limit(40)
      const ids = (data ?? []).map(r => r.wrestler_id as string)
      if (!ids.length) continue
      const [{ data: ws }, nm] = await Promise.all([db.from('wrestlers').select('id, first_name, last_name').in('id', ids), schoolNameMap(db, (data ?? []).map(r => r.school_id as number))])
      const options: FoeOption[] = (data ?? []).flatMap(r => {
        const w = (ws ?? []).find(x => x.id === r.wrestler_id)
        return w ? [{ id: w.id as string, name: `${w.first_name} ${w.last_name}`, school: nm.get(r.school_id as number) ?? null, weight: String(weight) }] : []
      })
      if (!options.length) continue
      out.push({ date: e.date_start, event: e.name, kind: 'tournament', id: options[0].id, name: options[0].name, school: options[0].school, options })
    }
  }
  return out
}

// a bout's place in its day (Kyle 2026-12-06: "the last match of the last day is their last match", not the first): the
// bracket round, consolation rounds after the championship ones, and finals / placement bouts last
function dayOrder(round: string | null | undefined): number {
  const r = (round ?? '').trim()
  if (r === 'F' || /^(CF|PL|Cons\._3rd|Cross_Bracket|2nd_Place_Match|\d+(?:st|nd|rd|th)_Place)$/i.test(r)) return 500
  return roundRank(r)
}
/** a wrestler's last bout: his latest day, and the last round on it */
// the season a date falls in (seasons are keyed by end year: Dec 2026 → 2027, Feb 2027 → 2027)
const seasonOfDate = (d: string) => { const y = Number(d.slice(0, 4)), m = Number(d.slice(5, 7)); return m >= 8 ? y + 1 : y }

async function lastBout(db: ReturnType<typeof createSupabaseAdmin>, g: Side, wrestlerId: string) {
  const { data: top } = await db.from('wrestler_match_score_log').select('match_date').eq('wrestler_id', wrestlerId).order('match_date', { ascending: false }).limit(1)
  const date = top?.[0]?.match_date
  if (!date) return null
  const { data: day } = await db.from('wrestler_match_score_log').select('match_date, match_source, source_id, opponent_wrestler_id, outcome_rank, is_winner, created_at').eq('wrestler_id', wrestlerId).eq('match_date', date)
  const rows = day ?? []
  if (rows.length <= 1) return rows[0] ?? null
  const ids = (src: string) => rows.filter(r => r.match_source === src).map(r => r.source_id as string)
  const [ps, tb] = await Promise.all([
    ids('postseason').length ? db.from('matches').select('id, round').in('id', ids('postseason')) : Promise.resolve({ data: [] }),
    ids('tournament_bout').length ? db.from(g === 'F' ? 'tournament_bouts_girls' : 'tournament_bouts').select('id, round').in('id', ids('tournament_bout')) : Promise.resolve({ data: [] }),
  ])
  const round = new Map([...(ps.data ?? []), ...(tb.data ?? [])].map(r => [String(r.id), r.round as string | null]))
  return [...rows].sort((x, y) => dayOrder(round.get(String(y.source_id))) - dayOrder(round.get(String(x.source_id))) || String(y.created_at).localeCompare(String(x.created_at)))[0]
}
