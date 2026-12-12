// Builds src/lib/demo/schoolAccessData.json: the fake season for the coach-area demo at /schoolaccess (Kyle 2026-12-11).
// Collingswood boys = its all-time lineup + Kyle Stoy (215, backup to Cory Ferguson), Sean Ferguson 285, Sam Robinson 157,
// Brandon Whittington 175 (171 isn't a weight now); opponents wrestle their own all-time teams. Results are made up,
// seeded so a rebuild gives the same season. Dates are offsets from the demo's "today", Jan 21 of the season (demoServer.ts): always halfway through.
// Run: npx tsx --env-file=.env.local scripts/build_schoolaccess_demo.mts
import { writeFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const WEIGHTS = [106, 113, 120, 126, 132, 138, 144, 150, 157, 165, 175, 190, 215, 285]
const US = 238
// opponents: real schools near Collingswood (Audubon = today's match)
const OPP = [239, 270, 240, 259, 244, 245, 309, 268, 241, 291, 236, 242, 278, 311, 307, 301]
let seed = 20261211
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 }
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)]

type P = { id: string; name: string; grade: string | null; weight: number }
// nobody still in high school: an all-time entry's class graduates after the season shown (Sr that year, Jr the next ...);
// the current season ends in the spring of CUR_END. Applies to Collingswood and every opponent.
const now = new Date(), CUR_END = now.getMonth() >= 6 ? now.getFullYear() + 1 : now.getFullYear()
const LEFT: Record<string, number> = { Sr: 0, Jr: 1, So: 2, Fr: 3, '8th': 4 }
const graduated = (season: number, grade: string | undefined) => season + (LEFT[grade ?? 'Sr'] ?? 0) < CUR_END
async function allTime(id: number) {
  const r = await fetch(`https://matwhizzer.com/api/h2h/lineup?gender=M&school=${id}&allstar=1`).then(x => x.json())
  const p = r.pool
  if (!p?.byWeight) return null
  const seen = new Set<string>()
  // anyone with an entry from their school years still going is out, every entry of theirs
  const current = new Set<string>()
  p.byWeight.forEach((l: { name: string; season: number }[]) => l.forEach(x => { const [n, g] = String(x.name).split(', '); if (!graduated(x.season, g)) current.add(n) }))
  const byW = new Map<number, P[]>()
  // each man once, at the weight where he ranks highest on the all-time list (Andrew Clark: 144, not 106 as a Fr)
  const best = new Map<string, { i: number; at: number }>()
  p.byWeight.forEach((l: { name: string }[], i: number) => l.forEach((x, at) => {
    const n = String(x.name).split(', ')[0]
    const b = best.get(n)
    if (!b || at < b.at) best.set(n, { i, at })
  }))
  p.ladder.forEach((w: number, i: number) => {
    const list: P[] = []
    for (const x of p.byWeight[i] ?? []) {
      const [name, grade] = String(x.name).split(', ')
      if (seen.has(name) || current.has(name) || best.get(name)?.i !== i) continue
      seen.add(name)
      list.push({ id: '', name, grade: grade ?? null, weight: WEIGHTS[i] })
    }
    byW.set(WEIGHTS[i], list)
  })
  return byW
}
const { data: sch } = await db.from('boys_schools').select('school_id, display_name').in('school_id', [US, ...OPP])
const sname = new Map((sch ?? []).map(s => [s.school_id as number, s.display_name as string]))
const { data: logos } = await db.from('schools').select('id, logo_url, color_primary').in('id', [US, ...OPP])
const logo = new Map((logos ?? []).map(s => [s.id as number, s.logo_url as string | null]))

let n = 0
const id = (p: string) => `demo-${p}-${(++n).toString(36)}`
// Collingswood: a starter and a backup at each weight from the all-time team, then Kyle's five
const usPool = (await allTime(US))!
const roster: (P & { starter: boolean })[] = []
// Kyle's adds (Mark McGaurn: "is missing and needs to be in there")
const ADD: Record<number, { name: string; grade: string; starter: boolean }[]> = {
  157: [{ name: 'Sam Robinson', grade: 'Sr', starter: true }],
  175: [{ name: 'Brandon Whittington', grade: 'Sr', starter: true }, { name: 'Mark McGaurn', grade: 'Jr', starter: false }, { name: 'Joel Caruso', grade: 'Sr', starter: false }],
  215: [{ name: 'Kyle Stoy', grade: 'Sr', starter: false }],
  285: [{ name: 'Sean Ferguson', grade: 'Sr', starter: true }],
}
for (const w of WEIGHTS) {
  const add = ADD[w] ?? []
  // this weight's all-time men, then the next weights' (a weight left empty once current kids are out)
  const near = [w, ...WEIGHTS.filter(x => x !== w).sort((a, b) => Math.abs(a - w) - Math.abs(b - w))]
  const used = (n: string) => roster.some(r => r.name === n) || Object.values(ADD).flat().some(a => a.name === n)
  const list = near.flatMap(x => usPool.get(x) ?? []).filter(p => !used(p.name))
  const starterAdd = add.find(a => a.starter)
  const take = list.slice(0, starterAdd ? (add.length > 1 ? 0 : 1) : add.length ? 1 : 2)   // Kyle is the 215 backup (no other)
  if (starterAdd) roster.push({ id: id('us'), name: starterAdd.name, grade: starterAdd.grade, weight: w, starter: true })
  take.forEach((p, i) => roster.push({ ...p, id: id('us'), starter: !starterAdd && i === 0 }))
  for (const a of add.filter(a => !a.starter)) roster.push({ id: id('us'), name: a.name, grade: a.grade, weight: w, starter: false })
}
if (!roster.some(r => r.name === 'Cory Ferguson')) roster.push({ id: id('us'), name: 'Cory Ferguson', grade: 'Sr', weight: 215, starter: true })

// opponents' lineups: each school's all-time starter at each weight (nearest weight's next man if a weight is empty)
const opponents: Record<number, { name: string; logo: string | null; lineup: Record<number, P> }> = {}
for (const o of OPP) {
  const pool = await allTime(o)
  if (!pool) continue
  const used = new Set<string>()
  const lineup: Record<number, P> = {}
  for (const w of WEIGHTS) {
    const cands = [w, ...WEIGHTS.filter(x => x !== w).sort((a, b) => Math.abs(a - w) - Math.abs(b - w))]
    for (const c of cands) { const p = (pool.get(c) ?? []).find(x => !used.has(x.name)); if (p) { used.add(p.name); lineup[w] = { ...p, id: id(`o${o}`), weight: w }; break } }
  }
  if (Object.keys(lineup).length >= 12) opponents[o] = { name: sname.get(o) ?? String(o), logo: logo.get(o) ?? null, lineup }
}
const oppIds = Object.keys(opponents).map(Number)
console.log('opponents with all-time teams:', oppIds.map(o => opponents[o].name).join(', '))

// a bout: who wins (Collingswood's all-time team is good), how, and the scorer's log
type Act = { period: number; t: number | null; w: 'us' | 'them'; pts: number; label: string }
function bout(logged: boolean, winP = 0.68) {
  const usWins = rnd() < winP
  const r = rnd()
  const rt = r < 0.32 ? 'FALL' : r < 0.42 ? 'TF' : r < 0.6 ? 'MD' : 'DEC'
  let ws = 0, ls = 0, fall: number | null = null
  const acts: Act[] = []
  const W: 'us' | 'them' = usWins ? 'us' : 'them', L: 'us' | 'them' = usWins ? 'them' : 'us'
  const target = rt === 'DEC' ? 3 + Math.floor(rnd() * 5) : rt === 'MD' ? 8 + Math.floor(rnd() * 6) : rt === 'TF' ? 15 + Math.floor(rnd() * 3) : 4 + Math.floor(rnd() * 8)
  const lose = rt === 'TF' ? Math.floor(rnd() * 3) : Math.max(0, target - (rt === 'DEC' ? 1 + Math.floor(rnd() * 4) : 8 + Math.floor(rnd() * 3)))
  let period = 1, t = 10 + Math.floor(rnd() * 50)
  const step = () => { t += 15 + Math.floor(rnd() * 40); if (t >= 120) { period = Math.min(3, period + 1); t = Math.floor(rnd() * 30) } }
  const add = (w: 'us' | 'them', pts: number, label: string) => { acts.push({ period, t, w, pts, label }); if (w === W) ws += pts; else ls += pts; step() }
  // loser's points first sometimes (escapes / a takedown), then the winner's
  while (ws < target || ls < lose) {
    if (ls < lose && (rnd() < 0.35 || ws >= target)) add(L, lose - ls >= 3 ? 3 : 1, lose - ls >= 3 ? 'Takedown' : 'Escape')
    else if (ws < target) {
      const left = target - ws
      if (left >= 3 && rnd() < 0.55) add(W, 3, 'Takedown')
      else if (left >= 2 && rnd() < 0.4) add(W, left >= 3 ? 3 : 2, left >= 3 ? 'Back Points (3)' : 'Back Points (2)')
      else if (left >= 2) add(W, 2, 'Reversal')
      else add(W, 1, 'Escape')
    }
    if (acts.length > 30) break
  }
  if (rt === 'FALL') { fall = (period - 1) * 120 + Math.min(119, t); acts.push({ period, t, w: W, pts: 6, label: `Fall @ ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}` }) }
  if (rt === 'TF') ws = Math.max(ws, ls + 15)
  return { winner: W, rt, ws: rt === 'FALL' ? null : ws, ls: rt === 'FALL' ? null : ls, fall, actions: logged ? acts : null }
}
const usAt = (w: number) => roster.find(r => r.weight === w && r.starter) ?? roster.find(r => r.weight === w)!

// the schedule: offsets in days from today. Past: 10 duals (7 scored here with stats, 3 imported), a quad, a tournament
const shuffled = [...oppIds.filter(o => o !== 236)].sort(() => rnd() - 0.5)
const past = shuffled.slice(0, 10), future = shuffled.slice(10)
// "today" in the demo is Jan 21 (mid-season); Dec 12 = -40
const pastDays = [-36, -33, -30, -26, -19, -15, -12, -8, -5, -2]
// two tough ones (Collingswood loses them)
const TOUGH = new Set([past[2], past[6]])
const duals = past.map((o, i) => {
  const logged = i % 4 !== 1
  const bouts = WEIGHTS.map(w => {
    const us = usAt(w), them = opponents[o].lineup[w]
    if (!them) return { weight: w, us: us.id, them: null, winner: 'us', rt: 'FORFEIT', ws: null, ls: null, fall: null, actions: null }
    return { weight: w, us: us.id, them: them.id, ...bout(logged, TOUGH.has(o) ? 0.3 : 0.68) }
  })
  return { id: id('dual'), day: pastDays[i], opp: o, home: i % 2 === 0, logged, bouts }
})
const events = [
  ...duals.map(d => ({ id: id('ev'), kind: 'dual', day: d.day, time: '6:00 PM', opp: d.opp, home: d.home, dual: d.id })),
  { id: id('ev'), kind: 'tournament', day: -40, dayEnd: -39, time: '9:00 AM', name: 'Ron Mazzola Memorial Tournament', host: 'Collingswood' },
  { id: id('ev'), kind: 'tournament', day: -23, dayEnd: -22, time: '9:00 AM', name: 'Walter Woods Holiday Tournament', host: 'Pennsauken' },
  { id: id('ev'), kind: 'dual', day: 0, time: '6:00 PM', opp: 236, home: true, today: true },
  ...future.map((o, i) => ({ id: id('ev'), kind: 'dual', day: [2, 5, 9, 12, 16, 19][i] ?? 22 + i * 3, time: '6:00 PM', opp: o, home: i % 2 === 1 })),
]
const out = {
  built: new Date().toISOString().slice(0, 10), weights: WEIGHTS,
  school: { id: US, name: 'Collingswood', logo: logo.get(US) ?? null },
  roster, opponents, duals, events,
  tournaments: ['Ron Mazzola Memorial Tournament', 'Walter Woods Holiday Tournament', 'Burlington County Tournament', 'Schalick Classic', 'Escape Gloucester County Cell Block', 'Cherry Hill Classic'],
}
writeFileSync('src/lib/demo/schoolAccessData.json', JSON.stringify(out))
console.log('roster', roster.length, 'duals', duals.length, 'events', events.length, 'bytes', JSON.stringify(out).length)
console.log(roster.filter(r => [157, 175, 215, 285].includes(r.weight)).map(r => `${r.weight} ${r.name}${r.starter ? ' *' : ''}`).join(' | '))
