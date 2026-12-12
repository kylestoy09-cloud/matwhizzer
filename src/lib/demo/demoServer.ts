// The coach-area demo at /schoolaccess (Kyle 2026-12-11: "give them full functionality to play, but it just goes nowhere").
// The demo's pages are the real coach pages; every /api/coach request they make is answered here, in the browser, from a
// fake Collingswood season (src/lib/demo/schoolAccessData.json, scripts/build_schoolaccess_demo.mts). Nothing is sent
// anywhere and nothing is saved: a reload starts over. Dates are counted from today, so it is always mid-season.
import DATA from './schoolAccessData.json'
import { aggregateSeason } from '@/lib/coachStatsCore'
import { cleanDeduction, deductionLabel, type Deduction } from '@/lib/deductionTypes'
import { RESULT_TYPES } from '@/lib/resultTypes'

export const DEMO_SCHOOL = 238
export const DEMO_ME = 'coach@collingswood-demo.org'
const US = DEMO_SCHOOL

type P = { id: string; name: string; grade: string | null; weight: number }
type Act = { period: number; t: number | null; w: 'us' | 'them'; pts: number; label: string }
type SeedBout = { weight: number; us: string; them: string | null; winner: string; rt: string; ws: number | null; ls: number | null; fall: number | null; actions: Act[] | null }
type SeedEv = { id: string; kind: string; day: number; dayEnd?: number; time: string; opp?: number; home?: boolean; dual?: string; today?: boolean; name?: string; host?: string }
const D = DATA as unknown as {
  weights: number[]; roster: (P & { starter: boolean })[]
  opponents: Record<string, { name: string; logo: string | null; lineup: Record<string, P> }>
  duals: { id: string; day: number; opp: number; home: boolean; logged: boolean; bouts: SeedBout[] }[]
  events: SeedEv[]; tournaments: string[]
}
const WEIGHTS = D.weights
const DB_TYPE: Record<string, string> = { FALL: 'Fall', FORFEIT: 'For', INJ: 'Def.', DQ: 'DQ', TF: 'TF', MD: 'MD', DEC: 'Dec', DFF: 'Double Forfeit' }
const LIVE_POINTS: Record<string, number> = { FALL: 6, FORFEIT: 6, INJ: 6, DQ: 6, TF: 5, MD: 4, DEC: 3, DFF: 0 }

// the demo's "today": Jan 21 of this season, so it always looks halfway through (Kyle: "make it look like it's half way
// through the year"); the season ends in the spring of its end year
const seasonEnd = () => { const t = new Date(); return t.getMonth() >= 6 ? t.getFullYear() + 1 : t.getFullYear() }
export const demoTodayIso = () => iso(0)
export const demoToday = () => new Date(seasonEnd(), 0, 21, 12)
const iso = (day: number) => { const t = demoToday(); t.setDate(t.getDate() + day); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}` }
/** now, on the demo's day */
const nowIso = () => { const t = demoToday(), n = new Date(); t.setHours(n.getHours(), n.getMinutes(), n.getSeconds()); return t.toISOString() }
const ago = (days: number, h = 0) => new Date(demoToday().getTime() - days * 864e5 - h * 36e5).toISOString()
const seasonLabel = () => { const end = seasonEnd(); return `${end - 1}-${String(end).slice(2)}` }
const split = (n: string) => { const p = n.split(' '); return { first_name: p[0], last_name: p.slice(1).join(' ') } }
let nextId = 1000
const newId = (p: string) => `demo-${p}-${++nextId}`

// ---------- the state: built fresh on every page load ----------
type Line = { id: string; name: string; weight: number | null; grade: string | null; profile: string | null; waiting: boolean }
type Ev = { id: string; kind: string; date: string; dateEnd: string | null; time: string | null; label: string; addedByUs: boolean; addedBy: string | null; check: { action: string; status: string } | null; card?: string; opp?: number; home?: boolean }
type DualRow = { id: string; meet_date: string; team1_school_id: number; team2_school_id: number; team1_score: number; team2_score: number; live_scored: boolean; edited_at: string | null }
type BoutRow = {
  id: string; dual_meet_id: string; weight_class: number; order_index: number; wrestler_a_id: string | null; wrestler_b_id: string | null; school_a_id: number; school_b_id: number
  winner_id: string | null; result_type: string; winner_score: number | null; loser_score: number | null; fall_time_seconds: number | null
  team1_points: number; team2_points: number; bout_actions: { period: number | string; t: number | null; by: string | null; pts: number; label: string }[] | null; edited_at: string | null
}
type LiveBout = {
  weight: number; order_index: number; away_wrestler_id: string | null; home_wrestler_id: string | null; away_open: boolean; home_open: boolean
  winner: 'a' | 'b' | null; result_type: string | null; winner_score: number | null; loser_score: number | null; fall_time_seconds: number | null
  away_points: number; home_points: number; actions: unknown[] | null; scoring_mode: string | null
}
type Live = { card: string; status: 'live' | 'final'; scorer: string | null; dual_meet_id: string | null; bouts: LiveBout[]; deductions: Deduction[] }
type Person = { id: string; name: string | null; email: string | null; requested_at: string | null; approved_at: string | null; can_score?: boolean; wants_score?: boolean }

function build() {
  const names = new Map<string, string>()
  const schoolName = new Map<number, string>([[US, 'Collingswood']])
  for (const [o, x] of Object.entries(D.opponents)) { schoolName.set(Number(o), x.name); for (const p of Object.values(x.lineup)) names.set(p.id, p.name) }
  for (const p of D.roster) names.set(p.id, p.name)
  const roster: Line[] = D.roster.map(p => ({ id: `line-${p.id}`, name: p.name, weight: p.weight, grade: p.grade, profile: p.id, waiting: false }))
  // results: team1 = home
  const duals: DualRow[] = [], bouts: BoutRow[] = []
  for (const d of D.duals) {
    const usHome = d.home, them = d.opp
    let s1 = 0, s2 = 0
    d.bouts.forEach((b, i) => {
      const usW = b.winner === 'us', pts = LIVE_POINTS[b.rt] ?? 0
      const usPts = usW ? pts : 0, themPts = usW ? 0 : pts
      const t1 = usHome ? usPts : themPts, t2 = usHome ? themPts : usPts
      s1 += t1; s2 += t2
      const a = usHome ? b.us : b.them, bb = usHome ? b.them : b.us
      bouts.push({
        id: `${d.id}-${b.weight}`, dual_meet_id: d.id, weight_class: b.weight, order_index: i, wrestler_a_id: a, wrestler_b_id: bb,
        school_a_id: usHome ? US : them, school_b_id: usHome ? them : US, winner_id: usW ? b.us : b.them, result_type: DB_TYPE[b.rt] ?? b.rt,
        winner_score: b.ws, loser_score: b.ls, fall_time_seconds: b.fall, team1_points: t1, team2_points: t2,
        bout_actions: b.actions?.map(x => ({ period: x.period, t: x.t, by: x.w === 'us' ? b.us : b.them, pts: x.pts, label: x.label })) ?? null, edited_at: null,
      })
    })
    duals.push({ id: d.id, meet_date: iso(d.day), team1_school_id: usHome ? US : them, team2_school_id: usHome ? them : US, team1_score: s1, team2_score: s2, live_scored: d.logged, edited_at: null })
  }
  const events: Ev[] = D.events.map(e => e.kind === 'tournament'
    ? { id: e.id, kind: 'tournament', date: iso(e.day), dateEnd: e.dayEnd != null ? iso(e.dayEnd) : null, time: e.time, label: `${e.name} (at ${e.host})`, addedByUs: false, addedBy: null, check: null }
    : { id: e.id, kind: 'dual', date: iso(e.day), dateEnd: null, time: e.time, label: `${e.home ? 'vs.' : '@'} ${schoolName.get(e.opp!)}`, addedByUs: false, addedBy: null, check: null, card: `card-${e.id}`, opp: e.opp, home: e.home })
  // one another school added, waiting for "It's right / Something's wrong"
  // (the last dual on the schedule; Kyle 2026-12-11: "the match in question should be noted and give them the ability to
  // accept or reject")
  const pend = [...D.events].filter(e => e.kind === 'dual' && e.day > 0).sort((a, b) => b.day - a.day)[0]
  if (pend) { const ev = events.find(x => x.id === pend.id)!; ev.addedBy = `${schoolName.get(pend.opp!)}'s coach` }
  const cardDual = new Map(D.events.filter(e => e.dual).map(e => [`card-${e.id}`, e.dual!]))
  const live = new Map<string, Live>()
  for (const [card, dual] of cardDual) live.set(card, { card, status: 'final', scorer: null, dual_meet_id: dual, bouts: [], deductions: [] })
  return {
    names, schoolName, roster, duals, bouts, events, live, cardDual,
    deductions: new Map<string, Deduction[]>(),
    school: {
      display_name: 'Collingswood', town: 'Collingswood', county: 'Camden', address: null, section: 'South', classification: '1', athletic_conference: 'Colonial Conference',
      logo_url: 'https://vhffduvgcljvhtlyqgcd.supabase.co/storage/v1/object/public/school-logos/colored/512/238.png', color_primary: '#0000FF', color_secondary: '#FFD700',
      color_tertiary: '#FFFFFF', header_background: '#01015B', mascot: 'Panthers', nickname: 'Colls', founded_year: 1910, website_url: 'https://www.collsk12.org/o/ch',
      twitter_handle: 'Colls_HS', facebook_url: null, instagram_handle: null,
    } as Record<string, string | number | null>,
    program: {} as Record<string, string | number | null>,
    streams: { hudl: 'https://fan.hudl.com/usa/nj/collingswood/organization/demo', nfhs: null as string | null },
    requests: [
      { id: 1, school_id: US, program: 'M', kind: 'trophy_case', action: 'confirm', proposed: null, note: null, status: 'resolved', created_by_email: DEMO_ME, created_at: ago(9), resolved_by: null, resolved_at: null, admin_note: null },
    ] as Record<string, unknown>[],
    posts: [
      { id: 1, title: 'Welcome to the season!', body: 'Practice is 3:15–5:30 every day in the aux gym. Bring two shirts, your headgear and a water bottle. Weigh-ins before every practice.', audience: 'public', pinned: true, created_at: ago(40), updated_at: ago(40) },
      { id: 2, title: 'Ron Mazzola Memorial results', body: 'Five place-winners at our own tournament and a 3rd place team finish. Huge thanks to every parent who worked the table.', audience: 'public', pinned: false, created_at: ago(17), updated_at: ago(17) },
      { id: 3, title: 'Bus times for Walter Woods', body: 'Bus leaves at 6:15 AM sharp on day one. Parents driving: wrestlers check in with Coach before the 7:30 weigh-in.', audience: 'team', pinned: true, created_at: ago(2), updated_at: ago(2) },
      { id: 4, title: 'Fundraiser money due Friday', body: 'Hoagie sale envelopes go to Mrs. Ferguson by Friday. Thank you!', audience: 'team', pinned: false, created_at: ago(5), updated_at: ago(5) },
    ].map(p => ({ ...p, school_id: US, program: 'M', author_name: 'Coach Demo' })),
    nextPost: 5,
    corner: {
      private: true, followers: 214,
      requests: [
        { id: 'p1', name: 'Momma Stoy', email: 'momma.stoy@example.com', requested_at: ago(0, 3), approved_at: null },
        { id: 'p2', name: 'Linda Carter', email: 'lcarter@example.com', requested_at: ago(1), approved_at: null, wants_score: true },
        { id: 'p3', name: 'Mike Donnelly', email: 'mdonnelly@example.com', requested_at: ago(2), approved_at: null },
      ] as Person[],
      approved: [
        // parent scoring (Kyle 2026-12-11): Pappa Ferguson is on; every other approved parent is off
        { id: 'p4', name: 'Pappa Ferguson', email: 'pappa.ferguson@example.com', requested_at: ago(30), approved_at: ago(29), can_score: true, wants_score: true },
        { id: 'p5', name: 'Karen Robinson', email: 'krobinson@example.com', requested_at: ago(25), approved_at: ago(25) },
        { id: 'p6', name: 'Tom Whittington', email: 'twhittington@example.com', requested_at: ago(20), approved_at: ago(19) },
        { id: 'p7', name: 'Jen Meloni', email: 'jmeloni@example.com', requested_at: ago(14), approved_at: ago(13) },
      ] as Person[],
    },
    messages: [
      { id: 1, title: 'Snow day: practice canceled', audience: 'followers', created_at: ago(11), seen: 163 },
      { id: 2, title: 'Senior Night is next week', audience: 'team', created_at: ago(3), seen: 41 },
    ],
    users: [
      { id: 'u1', email: DEMO_ME, name: 'Coach Demo', head: true, active: true, added_by: null, added_at: ago(60) },
      { id: 'u2', email: 'asst.coach@collingswood-demo.org', name: 'Assistant Coach', head: false, active: true, added_by: DEMO_ME, added_at: ago(45) },
      { id: 'u3', email: 'stats.parent@example.com', name: 'Table Volunteer', head: false, active: true, added_by: DEMO_ME, added_at: ago(30) },
      { id: 'u4', email: 'last.years.asst@example.com', name: 'Former Assistant', head: false, active: false, added_by: DEMO_ME, added_at: ago(300) },
    ],
    uploads: [
      { id: 1, file_name: 'Colls_wrestling_2019-20_results.xlsx', size_bytes: 48213, seasons: '2019-20', note: 'Our dual results from the scorebook', status: 'imported', admin_note: 'Added: 18 duals', created_at: ago(20) },   // season-literal-ok: fake demo upload
    ] as Record<string, unknown>[],
  }
}
let S = build()
/** start over (the Reset button) */
export function resetDemo() { S = build(); changed() }
const listeners = new Set<() => void>()
const changed = () => listeners.forEach(f => f())
/** the frame follows the demo's changes (the schedule's to-check count) */
export function onDemoChange(f: () => void) { listeners.add(f); return () => { listeners.delete(f) } }
/** events other schools added that this one hasn't answered */
export const demoToCheck = () => S.events.filter(e => e.addedBy && !e.check).length

// ---------- helpers ----------
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const err = (m: string, status = 400) => json({ error: m }, status)
const near = (w: number, at: number | null) => at != null && Math.abs(WEIGHTS.indexOf(at) - WEIGHTS.indexOf(w)) <= 1
function atWeight(school: number, w: number) {
  if (school === US) return S.roster.filter(l => near(w, l.weight)).map(l => ({ id: l.profile!, ...split(l.name), weight: l.weight, new: false }))
  const o = D.opponents[String(school)]
  if (!o) return []
  return Object.values(o.lineup).filter(p => near(w, p.weight)).map(p => ({ id: p.id, ...split(p.name), weight: p.weight, new: false }))
}
const cardEvent = (card: string) => S.events.find(e => e.card === card) ?? null
/** a card's teams: away (a) and home (b) */
export function demoCard(card: string) {
  const e = cardEvent(card)
  if (!e || e.opp == null) return null
  const opp = e.opp, home = !!e.home
  return { date: e.date, awayId: home ? opp : US, homeId: home ? US : opp, awayName: home ? S.schoolName.get(opp)! : 'Collingswood', homeName: home ? 'Collingswood' : S.schoolName.get(opp)! }
}
function liveView(card: string) {
  const l = S.live.get(card)
  if (!l) return { live: false }
  const bouts = [...l.bouts].sort((a, b) => a.order_index - b.order_index)
  const off = (s: 'a' | 'b') => l.deductions.filter(d => d.side === s).reduce((n, d) => n + d.points, 0)
  const away = bouts.reduce((n, b) => n + b.away_points, 0) + off('a'), home = bouts.reduce((n, b) => n + b.home_points, 0) + off('b')
  if (l.status === 'final' && l.dual_meet_id && !bouts.length) {
    // a dual wrestled before today: its saved result
    const d = S.duals.find(x => x.id === l.dual_meet_id)
    return { card_id: card, gender: 'M', status: 'final', away_score: d?.team2_score ?? 0, home_score: d?.team1_score ?? 0, scorer: { email: null, seenAgo: null, holding: false }, dual_meet_id: l.dual_meet_id, bouts: [], deductions: [] }
  }
  return {
    card_id: card, gender: 'M', status: l.status, away_score: away, home_score: home, dual_meet_id: l.dual_meet_id,
    scorer: { email: l.scorer, seenAgo: l.scorer ? 0 : null, holding: !!l.scorer && l.status === 'live' },
    deductions: l.deductions,
    bouts: bouts.map(b => ({ ...b, away_name: b.away_wrestler_id ? S.names.get(b.away_wrestler_id) ?? null : null, home_name: b.home_wrestler_id ? S.names.get(b.home_wrestler_id) ?? null : null })),
  }
}
/** the demo's live match resets every time its page opens (Kyle: "let users score a match that always resets") */
export function resetDemoCard(card: string) {
  const l = S.live.get(card)
  if (l?.dual_meet_id && S.cardDual.get(card) === l.dual_meet_id) return   // a dual wrestled before today stays
  if (l?.dual_meet_id) { S.duals = S.duals.filter(d => d.id !== l.dual_meet_id); S.bouts = S.bouts.filter(b => b.dual_meet_id !== l.dual_meet_id) }
  S.live.delete(card)
}
function scoreOpen(b: LiveBout) {
  const auto = b.result_type === 'FORFEIT' || b.result_type === 'DFF'
  if (b.winner && !auto) return
  const want = b.away_open && b.home_open ? { w: null, rt: 'DFF' } : b.away_open && b.home_wrestler_id ? { w: 'b' as const, rt: 'FORFEIT' } : b.home_open && b.away_wrestler_id ? { w: 'a' as const, rt: 'FORFEIT' } : { w: null, rt: null }
  if (!want.rt && !auto) return
  Object.assign(b, { winner: want.w, result_type: want.rt, winner_score: null, loser_score: null, fall_time_seconds: null, away_points: want.w === 'a' ? 6 : 0, home_points: want.w === 'b' ? 6 : 0 })
}

function liveAction(b: Record<string, unknown>) {
  const card = String(b.card ?? '')
  const c = demoCard(card)
  if (!c) return err('Not a match on your schedule')
  let l = S.live.get(card)
  const a = b.action
  if (a === 'claim') {
    if (l?.status === 'final') return err('This dual is final.')
    if (!l) {
      // the lineup: each team's projected starters
      const lineup = (school: number, w: number) => school === US ? (D.roster.find(r => r.weight === w && r.starter) ?? D.roster.find(r => r.weight === w))?.id ?? null : D.opponents[String(school)]?.lineup[String(w)]?.id ?? null
      l = { card, status: 'live', scorer: DEMO_ME, dual_meet_id: null, deductions: [], bouts: WEIGHTS.map((w, i) => ({
        weight: w, order_index: i, away_wrestler_id: lineup(c.awayId, w), home_wrestler_id: lineup(c.homeId, w), away_open: false, home_open: false,
        winner: null, result_type: null, winner_score: null, loser_score: null, fall_time_seconds: null, away_points: 0, home_points: 0, actions: null, scoring_mode: null,
      })) }
      S.live.set(card, l)
    } else l.scorer = DEMO_ME
    return json({ ok: true, state: liveView(card) })
  }
  if (!l) return err('Start scoring first.')
  if (l.status === 'final' && a !== 'heartbeat') return err('This dual is final.')
  const bout = (w: unknown) => l!.bouts.find(x => x.weight === Number(w))
  if (a === 'heartbeat') { /* nothing to keep alive */ }
  else if (a === 'lineup') { const x = bout(b.weight); if (!x) return err('No such weight'); const id = b.wrestler_id ? String(b.wrestler_id) : null; if (b.side === 'b') { x.home_wrestler_id = id; x.home_open = !id } else { x.away_wrestler_id = id; x.away_open = !id } scoreOpen(x) }
  else if (a === 'bout') {
    const x = bout(b.weight); if (!x) return err('No such weight')
    const rt = String(b.result_type ?? '').toUpperCase(), w = b.winner === 'a' || b.winner === 'b' ? b.winner : null
    if (w && !(rt in LIVE_POINTS)) return err(`Unknown result "${b.result_type}"`)
    const pts = w ? LIVE_POINTS[rt] : 0
    Object.assign(x, { winner: w, result_type: w || rt === 'DFF' ? rt : null, winner_score: b.winner_score ?? null, loser_score: b.loser_score ?? null, fall_time_seconds: b.fall_time_seconds ?? null,
      away_points: w === 'a' ? pts : 0, home_points: w === 'b' ? pts : 0, actions: w && Array.isArray(b.actions) ? b.actions : null, scoring_mode: w ? (b.scoring_mode as string) ?? null : null })
  }
  else if (a === 'start') {
    const ws = l.bouts.map(x => x.weight).sort((p, q) => p - q), at = ws.indexOf(Number(b.weight))
    if (at < 0) return err('No such weight')
    const order = [...ws.slice(at), ...ws.slice(0, at)]
    for (const x of l.bouts) x.order_index = order.indexOf(x.weight)
  }
  else if (a === 'deduct') {
    const d = cleanDeduction(b)
    if ('error' in d) return err(d.error)
    const name = d.wrestler_id ? S.names.get(d.wrestler_id) ?? null : null
    l.deductions.push({ id: ++nextId, ...d, wrestler_name: name, label: deductionLabel(d.reason, d.weight, name), removable: true })
  }
  else if (a === 'undeduct') l.deductions = l.deductions.filter(d => d.id !== Number(b.id))
  else if (a === 'stop') { if (b.how === 'reset') S.live.delete(card); else l.scorer = null }
  else if (a === 'finalize') {
    const open = l.bouts.filter(x => !x.winner && x.result_type !== 'DFF')
    if (open.length) return err(`${open.length} weight${open.length === 1 ? '' : 's'} not scored yet: ${open.map(x => x.weight).join(', ')}`)
    const v = liveView(card) as { away_score: number; home_score: number }
    const id = newId('dual')
    S.duals.push({ id, meet_date: c.date, team1_school_id: c.homeId, team2_school_id: c.awayId, team1_score: v.home_score, team2_score: v.away_score, live_scored: true, edited_at: null })
    for (const x of l.bouts) {
      const winnerId = x.winner === 'b' ? x.home_wrestler_id : x.winner === 'a' ? x.away_wrestler_id : null
      S.bouts.push({
        id: `${id}-${x.weight}`, dual_meet_id: id, weight_class: x.weight, order_index: x.order_index, wrestler_a_id: x.home_wrestler_id, wrestler_b_id: x.away_wrestler_id,
        school_a_id: c.homeId, school_b_id: c.awayId, winner_id: winnerId, result_type: DB_TYPE[x.result_type ?? ''] ?? x.result_type ?? '',
        winner_score: x.winner_score, loser_score: x.loser_score, fall_time_seconds: x.fall_time_seconds, team1_points: x.home_points, team2_points: x.away_points,
        bout_actions: (x.actions as { period: number; t: number | null; w: 'a' | 'b'; pts: number; label: string }[] | null)?.map(q => ({ period: q.period, t: q.t, by: q.w === 'b' ? x.home_wrestler_id : x.away_wrestler_id, pts: q.pts, label: q.label })) ?? null,
        edited_at: null,
      })
    }
    // live: a = away; a saved dual: a = team 1 = home
    if (l.deductions.length) S.deductions.set(id, l.deductions.map(d => ({ ...d, side: d.side === 'a' ? 'b' as const : 'a' as const })))
    l.status = 'final'; l.dual_meet_id = id; l.scorer = null
    return json({ ok: true, dual_meet_id: id, state: liveView(card) })
  }
  return json({ ok: true, state: liveView(card) })
}

function seasonData() {
  return aggregateSeason(seasonLabel(), US, [...S.duals].sort((a, b) => a.meet_date.localeCompare(b.meet_date)), S.bouts, S.names, S.schoolName)
}

// ---------- the routes ----------
async function route(method: string, url: URL, body: Record<string, unknown>): Promise<Response> {
  const p = url.pathname.replace(/^\/api\/coach\/?/, ''), q = url.searchParams
  const season = { label: seasonLabel() }
  switch (p) {
    case 'roster': {
      if (method === 'GET') {
        if (q.get('q')) {
          const words = q.get('q')!.toLowerCase().split(/\s+/)
          const found = [...D.roster, ...Object.values(D.opponents).flatMap(o => Object.values(o.lineup))].filter(x => words.every(w => x.name.toLowerCase().includes(w))).slice(0, 5)
            .map(x => ({ id: x.id, name: x.name, school: D.roster.includes(x as never) ? 'Collingswood' : Object.values(D.opponents).find(o => Object.values(o.lineup).includes(x))?.name ?? null, school_id: null }))
          return json({ found })
        }
        return json({ season, weights: WEIGHTS, lines: S.roster, returning: [{ id: 'ret-1', name: 'Danny Ortiz', grade: 'Jr' }, { id: 'ret-2', name: 'Chris Malone', grade: 'So' }].filter(r => !S.roster.some(l => l.name === r.name)) })
      }
      if (method === 'POST') {
        if (body.wrestler_id) {
          const ret = { 'ret-1': ['Danny Ortiz', 'Jr'], 'ret-2': ['Chris Malone', 'So'] }[String(body.wrestler_id)]
          const any = ret ? null : [...D.roster, ...Object.values(D.opponents).flatMap(o => Object.values(o.lineup))].find(x => x.id === body.wrestler_id)
          const name = ret?.[0] ?? any?.name ?? 'Wrestler'
          S.roster.push({ id: newId('line'), name, weight: Number(body.weight) || null, grade: ret?.[1] ?? any?.grade ?? null, profile: newId('w'), waiting: !ret })
          return json({ ok: true, waiting: !ret })
        }
        const name = `${String(body.first ?? '').trim()} ${String(body.last ?? '').trim()}`.trim()
        if (name.length < 3) return err('First and last name')
        S.roster.push({ id: newId('line'), name, weight: Number(body.weight) || null, grade: (body.grade as string) || null, profile: null, waiting: true })
        return json({ ok: true, waiting: true })
      }
      if (method === 'PATCH') { const l = S.roster.find(x => x.id === body.id); if (l) l.weight = Number(body.weight) || null; return json({ ok: true }) }
      if (method === 'DELETE') { S.roster = S.roster.filter(x => x.id !== body.id); return json({ ok: true }) }
      break
    }
    case 'schedule': {
      if (method === 'GET') {
        const schools = [...S.schoolName].filter(([id]) => id !== US).map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name))
        const tours = D.tournaments.map((name, i) => ({ id: `t${i}`, name, date: iso(-20 + i * 9) }))
        return json({ season, events: [...S.events].sort((a, b) => a.date.localeCompare(b.date)), toCheck: S.events.filter(e => e.addedBy && !e.check).length, schools, tournaments: tours })
      }
      if (method === 'DELETE') { S.events = S.events.filter(e => !(e.id === body.event_id && e.addedByUs)); return json({ ok: true }) }
      const a = body.action
      if (a === 'confirm' || a === 'dispute') { const e = S.events.find(x => x.id === body.event_id); if (e) e.check = { action: String(a), status: 'open' }; return json({ ok: true }) }
      if (a === 'ask_tournament') return json({ ok: true })
      if (a === 'join') {
        const t = D.tournaments[Number(String(body.event_id).slice(1))]
        S.events.push({ id: newId('ev'), kind: 'tournament', date: iso(-20 + Number(String(body.event_id).slice(1)) * 9), dateEnd: null, time: null, label: t ?? 'Tournament', addedByUs: true, addedBy: null, check: null })
        return json({ ok: true })
      }
      if (a === 'add') {
        if (!body.date) return err('Pick a date')
        const nm = (x: unknown) => S.schoolName.get(Number(x)) ?? String(x)
        if (body.kind === 'dual') {
          const opp = body.opponent ? Number(body.opponent) : null
          const where = body.where === 'away' ? '@' : 'vs.'
          const id = newId('ev')
          S.events.push({ id, kind: 'dual', date: String(body.date), dateEnd: null, time: (body.time as string) || null, label: `${where} ${opp ? nm(opp) : String(body.opponent_name ?? '')}`, addedByUs: true, addedBy: null, check: null,
            ...(opp && D.opponents[String(opp)] ? { card: `card-${id}`, opp, home: body.where !== 'away' } : {}) })
        } else {
          const teams = [...((body.teams as number[]) ?? []).map(nm), ...((body.others as string[]) ?? [])]
          S.events.push({ id: newId('ev'), kind: teams.length >= 3 ? 'quad' : 'tri', date: String(body.date), dateEnd: null, time: (body.time as string) || null, label: `with ${teams.join(', ')}`, addedByUs: true, addedBy: null, check: null })
        }
        return json({ ok: true })
      }
      break
    }
    case 'score': {
      const cards = S.events.filter(e => e.card).sort((a, b) => a.date.localeCompare(b.date)).map(e => {
        const l = S.live.get(e.card!)
        return { card: e.card!, date: e.date, time: e.time, label: S.schoolName.get(e.opp!) ?? e.label, where: e.home ? 'home' : 'away', live: l?.status ?? null, dual_meet_id: l?.dual_meet_id ?? null }
      })
      return json({ cards })
    }
    case 'live': return method === 'GET' ? json(liveView(q.get('card') ?? '')) : liveAction(body)
    case 'wrestlers-at-weight': {
      if (method === 'GET') return json({ wrestlers: atWeight(Number(q.get('school_id')), Number(q.get('weight_class'))) })
      return err('Pick a wrestler on the list')
    }
    case 'results': {
      if (method === 'GET') {
        const dual = q.get('dual')
        if (dual) {
          const d = S.duals.find(x => x.id === dual)
          if (!d) return err('Not one of your duals', 404)
          if (q.get('weight')) return json({ wrestlers: atWeight(Number(q.get('school_id')), Number(q.get('weight'))) })
          const bouts = S.bouts.filter(b => b.dual_meet_id === dual).sort((a, b) => a.order_index - b.order_index)
          return json({
            deductions: S.deductions.get(dual) ?? [],
            dual: { ...d, team1_name: S.schoolName.get(d.team1_school_id), team2_name: S.schoolName.get(d.team2_school_id) },
            bouts: bouts.map(b => ({
              id: b.id, weight: b.weight_class, school_a_id: b.school_a_id, school_b_id: b.school_b_id, wrestler_a_id: b.wrestler_a_id, wrestler_b_id: b.wrestler_b_id,
              a_name: b.wrestler_a_id ? S.names.get(b.wrestler_a_id) ?? null : null, b_name: b.wrestler_b_id ? S.names.get(b.wrestler_b_id) ?? null : null,
              winner: b.winner_id ? (b.winner_id === b.wrestler_a_id ? 'a' : 'b') : null, result_type: b.result_type, winner_score: b.winner_score, loser_score: b.loser_score,
              fall_time_seconds: b.fall_time_seconds, team1_points: b.team1_points, team2_points: b.team2_points, edited_at: b.edited_at,
            })),
          })
        }
        return json({ season: season.label, duals: [...S.duals].sort((a, b) => b.meet_date.localeCompare(a.meet_date)).map(d => {
          const mine1 = d.team1_school_id === US
          return { id: d.id, date: d.meet_date, opponent: S.schoolName.get(mine1 ? d.team2_school_id : d.team1_school_id) ?? 'TBD', us: mine1 ? d.team1_score : d.team2_score, them: mine1 ? d.team2_score : d.team1_score, how: d.live_scored ? 'Scored live' : 'Imported', edited: !!d.edited_at }
        }) })
      }
      const d = S.duals.find(x => x.id === body.dual)
      if (!d) return err('Not one of your duals', 404)
      const total = () => {
        const off = (k: 'a' | 'b') => (S.deductions.get(d.id) ?? []).filter(x => x.side === k).reduce((n, x) => n + x.points, 0)
        const bs = S.bouts.filter(b => b.dual_meet_id === d.id)
        d.team1_score = bs.reduce((n, b) => n + b.team1_points, 0) + off('a'); d.team2_score = bs.reduce((n, b) => n + b.team2_points, 0) + off('b')
      }
      if (method === 'PATCH') {
        const m = S.bouts.find(b => b.id === body.match && b.dual_meet_id === d.id)
        if (!m) return err('No such bout')
        const rt = RESULT_TYPES.find(r => r.type === body.result_type || r.label === body.result_type)
        const winner = body.winner === 'a' || body.winner === 'b' ? body.winner : null
        if (!rt && winner) return err('Pick how it ended')
        const num = (v: unknown) => (v === '' || v == null ? null : Number(v))
        m.wrestler_a_id = (body.wrestler_a_id as string) ?? null; m.wrestler_b_id = (body.wrestler_b_id as string) ?? null
        m.winner_id = winner === 'a' ? m.wrestler_a_id : winner === 'b' ? m.wrestler_b_id : null
        m.result_type = rt?.type ?? ''; m.winner_score = num(body.winner_score); m.loser_score = num(body.loser_score); m.fall_time_seconds = num(body.fall_time_seconds)
        const pts = rt?.points ?? 0
        const aPts = winner === 'a' ? pts : 0, bPts = winner === 'b' ? pts : 0
        const aIsT1 = m.school_a_id === d.team1_school_id
        m.team1_points = aIsT1 ? aPts : bPts; m.team2_points = aIsT1 ? bPts : aPts
        m.edited_at = d.edited_at = nowIso()
        total()
        return json({ ok: true })
      }
      if (method === 'POST') {
        // a deduction on a saved dual (side a = team 1 here, as the panel names them)
        const x = cleanDeduction(body)
        if ('error' in x) return err(x.error)
        const name = x.wrestler_id ? S.names.get(x.wrestler_id) ?? null : null
        S.deductions.set(d.id, [...(S.deductions.get(d.id) ?? []), { id: ++nextId, ...x, wrestler_name: name, label: deductionLabel(x.reason, x.weight, name), removable: true }])
        d.edited_at = nowIso(); total()
        return json({ ok: true })
      }
      if (method === 'DELETE') { S.deductions.set(d.id, (S.deductions.get(d.id) ?? []).filter(x => x.id !== Number(body.id))); total(); return json({ ok: true }) }
      break
    }
    case 'stats': return json(seasonData())
    case 'school': {
      if (method === 'GET') return json({ school: S.school, program: S.program, needsMigration: false, streams: { ...S.streams, season: season.label } })
      if (method === 'PATCH') { Object.assign(S.program, body.fields ?? {}); return json({ ok: true }) }
      if (method === 'PUT') { S.streams = { hudl: (body.hudl as string) || null, nfhs: (body.nfhs as string) || null } as typeof S.streams; return json({ ok: true, streams: S.streams }) }
      break
    }
    case 'school/image': return json({ url: S.school.logo_url })
    case 'requests': {
      if (method === 'GET') return json({ requests: [...S.requests].reverse() })
      S.requests.push({ id: ++nextId, school_id: US, program: 'M', kind: body.kind, action: body.action ?? 'change', proposed: body.proposed ?? null, note: body.note ?? null, status: body.action === 'confirm' ? 'resolved' : 'open', created_by_email: DEMO_ME, created_at: nowIso(), resolved_by: null, resolved_at: null, admin_note: null })
      return json({ ok: true })
    }
    case 'posts': {
      if (method === 'GET') return json({ posts: [...S.posts].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.created_at.localeCompare(a.created_at)) })
      const now = nowIso()
      if (method === 'POST') { S.posts.push({ id: S.nextPost++, school_id: US, program: 'M', title: String(body.title ?? ''), body: String(body.body ?? ''), audience: body.audience === 'team' ? 'team' : 'public', pinned: !!body.pinned, author_name: 'Coach Demo', created_at: now, updated_at: now }); return json({ ok: true }) }
      const post = S.posts.find(x => x.id === Number(body.id))
      if (method === 'PATCH' && post) { for (const k of ['title', 'body', 'audience', 'pinned'] as const) if (k in body) (post as Record<string, unknown>)[k] = body[k]; post.updated_at = now; return json({ ok: true }) }
      if (method === 'DELETE') { S.posts = S.posts.filter(x => x.id !== Number(body.id)); return json({ ok: true }) }
      break
    }
    case 'team': {
      if (method === 'GET') return json({ private: S.corner.private, followers: S.corner.followers, requests: S.corner.requests, approved: S.corner.approved })
      if ('private' in body && !body.user_id) { S.corner.private = !!body.private; return json({ ok: true }) }
      if (typeof body.can_score === 'boolean') {
        const p = S.corner.approved.find(x => x.id === body.user_id)
        if (!p) return err('Approve them first')
        p.can_score = body.can_score; return json({ ok: true })
      }
      const who = [...S.corner.requests, ...S.corner.approved].find(x => x.id === body.user_id)
      S.corner.requests = S.corner.requests.filter(x => x.id !== body.user_id); S.corner.approved = S.corner.approved.filter(x => x.id !== body.user_id)
      if (who && body.approve) S.corner.approved.push({ ...who, approved_at: nowIso(), can_score: false })
      return json({ ok: true })
    }
    case 'message': {
      if (method === 'GET') return json({ messages: [...S.messages].reverse() })
      if (!String(body.title ?? '').trim()) return err('A title')
      S.messages.push({ id: ++nextId, title: String(body.title), audience: String(body.audience ?? 'followers'), created_at: nowIso(), seen: 0 })
      return json({ ok: true })
    }
    case 'users': {
      if (method === 'GET') return json({ head: true, me: DEMO_ME, users: S.users })
      if (method === 'POST') {
        const email = String(body.email ?? '').trim().toLowerCase()
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return err('An email address')
        if (S.users.some(u => u.email === email)) return err('They already have access')
        S.users.push({ id: newId('u'), email, name: null as unknown as string, head: false, active: true, added_by: DEMO_ME, added_at: nowIso() })
        return json({ ok: true, invited: true, active: true })
      }
      if (method === 'PATCH') { const u = S.users.find(x => x.id === body.user_id); if (u && !u.head) u.active = !!body.active; return json({ ok: true }) }
      break
    }
    case 'uploads': {
      if (method === 'GET') return json({ uploads: [...S.uploads].reverse() })
      if (body.action === 'start') return json({ path: `demo/${body.name}`, token: 'demo' })
      if (body.action === 'done') {
        for (const f of (body.files as { name: string; size: number }[]) ?? []) S.uploads.push({ id: ++nextId, file_name: f.name, size_bytes: f.size, seasons: body.seasons ?? null, note: body.note ?? null, status: 'new', admin_note: null, created_at: nowIso() })
        return json({ ok: true })
      }
      break
    }
    case 'settings': return json({ ok: true })
  }
  return err('The demo doesn’t do that one', 404)
}

/** answers a coach-area request in the demo; null = not one of ours */
export async function demoFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response | null> {
  const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  const url = new URL(raw, location.origin)
  if (url.origin !== location.origin || !url.pathname.startsWith('/api/coach')) return null
  const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
  let body: Record<string, unknown> = {}
  if (typeof init?.body === 'string') { try { body = JSON.parse(init.body) } catch { body = {} } }
  await new Promise(r => setTimeout(r, 120))   // feels like a real request
  const res = await route(method, url, body)
  if (method !== 'GET') changed()
  return res
}
