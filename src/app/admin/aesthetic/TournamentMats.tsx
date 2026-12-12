'use client'
// Youth tournament mock, step 5: running the mats (Kyle 2026-12-12: "how they order bouts and keep that flowing, how do
// they adjust the flow if one mat is racking up pins but the next mat is racking up ot matches. i would imagine there is
// some type of queue"). ONE shared line: when a mat finishes, it takes the next ready match. A match is ready when both
// kids are free (not on, on deck or in the hole anywhere) and rested. Each mat shows on the mat / on deck / in the hole.
// So a mat of pins simply takes more matches and a mat of overtimes fewer: nobody rebalances. The director can pause a
// mat or hold a match. A simulation with made-up kids and results (set a mat to pins or overtimes and watch); nothing is
// saved. docs/plans/youth_tournament_software.md
import { useMemo } from 'react'
import { poolsFor, type FieldKid, type GroupSet } from './TournamentGroups'
import { bracketPlan, sideName, type Slot } from './TournamentBracket'

export type MatDivision = { name: string; split: boolean; format: 'pools' | 'bracket'; poolSize: number; period: number }
export type Bout = { id: number; a: number; b: number; division: string; pool: string; period: number; ifNeeded?: boolean
  status: 'wait' | 'queued' | 'on' | 'done' | 'skip'; winner?: number; how?: string; mat?: number; end?: number; fixed?: boolean
  // a bracket match: a or b is 0 until the match it waits on (fromA / fromB) is over
  kind?: 'bracket'; round?: string; col?: number; fromA?: { id: number; take: 'W' | 'L' }; fromB?: { id: number; take: 'W' | 'L' } }
type Mode = 'normal' | 'pins' | 'ot'
// forced: the winner a table phone saved; manual: a phone is scoring this mat, so its matches end only when the phone says
export type Mat = { paused: boolean; mode: Mode; slots: number[]; startedAt: number | null; endsAt: number | null; how: string | null; done: number; forced: number | null; manual: boolean }
export type Sim = { now: number; running: boolean; speed: number; seed: number; mats: Mat[]; bouts: Bout[]; lastEnd: Record<number, number>; held: number[]; rest: number; took: number[] }
const DEPTH = 3            // on the mat, on deck, in the hole
const TURNOVER = 60        // seconds to clear the mat and bring the next two out
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

/** every pool's matches, round by round across the whole event, numbered once (the numbers never change) */
export function buildBouts(field: FieldKid[], divisions: MatDivision[], actual: Record<number, number>, out: Set<number>, gs: GroupSet): Bout[] {
  type Draft = Omit<Bout, 'id' | 'status'> & { key?: string; wa?: Slot; wb?: Slot }
  const rounds: Draft[][] = []
  const put = (r: number, b: Draft) => { (rounds[r] ??= []).push(b) }
  for (const d of divisions) {
    const levels: (boolean | null)[] = d.split ? [true, false] : [null]
    for (const lv of levels) {
      let n = 0
      for (const p of poolsFor(field, d, lv, actual, out, gs).pools) {
        if (p.length < 2) continue   // a kid left alone has nobody to wrestle
        const pool = `${d.name}${lv == null ? '' : lv ? ' Novice' : ' Open'} · ${d.format === 'bracket' ? 'Bracket' : 'Pool'} ${++n}`
        const base = { division: d.name, pool, period: d.period }
        if (d.format === 'bracket') {
          const kidOf = (s: Slot) => ('kid' in s ? s.kid : 0)
          for (const m of bracketPlan(p)) put(m.r, { ...base, kind: 'bracket', round: m.round, col: m.col, key: `${pool}|${m.key}`, a: kidOf(m.a), b: kidOf(m.b), wa: m.a, wb: m.b })
          continue
        }
        if (p.length === 2) { for (let r = 0; r < 3; r++) put(r, { ...base, a: p[0], b: p[1], ifNeeded: r === 2 }); continue }   // best 2 of 3
        // everyone wrestles everyone: the circle method (an odd pool: one kid sits each round)
        const ids: (number | null)[] = p.length % 2 ? [...p, null] : [...p]
        for (let r = 0; r < ids.length - 1; r++) {
          for (let i = 0; i < ids.length / 2; i++) { const a = ids[i], b = ids[ids.length - 1 - i]; if (a != null && b != null) put(r, { ...base, a, b }) }
          ids.splice(1, 0, ids.pop()!)
        }
      }
    }
  }
  // numbered once, in the order they'll be called; then a bracket match learns the number of the match it waits on
  const drafts = rounds.flat(), idOf = new Map(drafts.map((b, i) => [b.key, i + 1]))
  return drafts.map(({ key, wa, wb, ...b }, i) => {
    const from = (pool: string, s?: Slot) => (s && 'key' in s ? { id: idOf.get(`${pool}|${s.key}`)!, take: s.take } : undefined)
    void key
    return { ...b, id: i + 1, status: 'wait' as const, ...(b.kind ? { fromA: from(b.pool, wa), fromB: from(b.pool, wb) } : {}) }
  })
}
/** a result reaches the bracket matches waiting on it */
function advance(s: Sim, b: Bout) {
  const loser = b.winner === b.a ? b.b : b.a
  for (const x of s.bouts) {
    if (x.fromA?.id === b.id) x.a = x.fromA.take === 'W' ? b.winner! : loser
    if (x.fromB?.id === b.id) x.b = x.fromB.take === 'W' ? b.winner! : loser
  }
}
/** a bracket result can change winner only while the matches that follow from it haven't been called */
export const canFlip = (s: Sim, b: Bout) => !s.bouts.some(x => (x.fromA?.id === b.id || x.fromB?.id === b.id) && x.status !== 'wait')

const rnd = (s: Sim) => { s.seed = (s.seed * 1103515245 + 12345) % 2147483648; return s.seed / 2147483648 }
/** how a match on this mat will end, and how long it runs (the mat's setting tilts it) */
function outcome(s: Sim, mode: Mode, period: number): { how: string; secs: number } {
  const r = rnd(s), full = 3 * period + 45
  const pin = mode === 'pins' ? 0.85 : mode === 'ot' ? 0 : 0.35, ot = mode === 'ot' ? 0.6 : mode === 'pins' ? 0 : 0.1
  if (r < pin) return { how: 'Pin', secs: 20 + Math.floor(rnd(s) * period * 1.5) }
  if (r < pin + ot) return { how: 'Overtime', secs: full + 90 + Math.floor(rnd(s) * 120) }
  return { how: rnd(s) < 0.3 ? 'Major' : 'Decision', secs: full }
}
const busyKids = (s: Sim) => new Set(s.bouts.filter(b => b.status === 'queued' || b.status === 'on').flatMap(b => [b.a, b.b]))
const restedAt = (s: Sim, b: Bout) => Math.max(s.lastEnd[b.a] ?? -Infinity, s.lastEnd[b.b] ?? -Infinity) + s.rest * 60
export const avgBout = (s: Sim) => (s.took.length ? s.took.reduce((a, b) => a + b, 0) / s.took.length : 240)

/** a match is over: the result is kept, both kids start their rest, the mat is free */
function finishBout(s: Sim, i: number, b: Bout, winner: number, how: string) {
  const m = s.mats[i], wasOn = m.slots[0] === b.id && m.startedAt != null
  s.took.push(wasOn && !m.manual ? s.now - m.startedAt! + TURNOVER : avgBout(s)); m.done++
  b.status = 'done'; b.winner = winner; b.how = how; b.end = s.now; b.mat = i
  advance(s, b)
  s.lastEnd[b.a] = s.now; s.lastEnd[b.b] = s.now
  m.slots = m.slots.filter(id => id !== b.id)
  if (wasOn) { m.startedAt = null; m.endsAt = null; m.how = null; m.forced = null }
  // best 2 of 3: the third match is only wrestled when they split the first two
  const third = s.bouts.find(x => x.ifNeeded && x.pool === b.pool && x.status !== 'done' && x.status !== 'skip')
  if (third) { const first = s.bouts.filter(x => x.pool === b.pool && !x.ifNeeded && x.status === 'done'); if (first.length === 2 && first[0].winner === first[1].winner) { third.status = 'skip'; s.mats.forEach(mm => { mm.slots = mm.slots.filter(id => id !== third.id) }) } }
}
export const live = (s: Sim) => s.bouts.some(b => b.status === 'on' || b.status === 'queued' || (b.status === 'wait' && !b.ifNeeded))
export function progress(s: Sim) { const real = s.bouts.filter(b => b.status !== 'skip'); const done = real.filter(b => b.status === 'done').length, total = real.filter(b => !b.ifNeeded || b.status !== 'wait').length; return { done, total, left: total - done } }
/** a phone takes a mat over (its match waits for the phone) or gives it back (the match gets a made-up ending) */
function setManual(s: Sim, i: number, on: boolean) {
  const m = s.mats[i]; m.manual = on
  if (m.startedAt == null) return
  if (on) { m.endsAt = null; m.how = null }
  else if (m.endsAt == null) { const o = outcome(s, m.mode, s.bouts.find(b => b.id === m.slots[0])?.period ?? 60); m.endsAt = s.now + o.secs; m.how = o.how }
}

/** the line moves: finished matches come off, mats start their next one, open spots fill from the shared line */
export function settle(s: Sim) {
  const byId = new Map(s.bouts.map(b => [b.id, b]))
  // 1 · a match that has run its time is over (a mat a phone is scoring has no end time: the phone ends it)
  s.mats.forEach((m, i) => {
    const b = m.slots.length && m.startedAt != null ? byId.get(m.slots[0])! : null
    if (!b || m.endsAt == null || s.now < m.endsAt) return
    finishBout(s, i, b, m.forced ?? (rnd(s) < 0.5 ? b.a : b.b), m.how ?? 'Decision')
  })
  // 2 · a paused mat gives its waiting matches back to the line
  s.mats.forEach(m => { if (m.paused) { m.slots.filter((id, k) => !(k === 0 && m.startedAt != null)).forEach(id => { byId.get(id)!.status = 'wait' }); m.slots = m.startedAt != null ? m.slots.slice(0, 1) : [] } })
  // 3 · open spots fill, one at a time, to the mat that will be free soonest
  const avg = avgBout(s)
  for (let guard = 0; guard < 200; guard++) {
    const open = s.mats.map((m, i) => ({ m, i })).filter(x => !x.m.paused && x.m.slots.length < DEPTH)
    if (!open.length) break
    const freeAt = (m: Mat) => (m.endsAt ?? s.now) + Math.max(0, m.slots.length - (m.startedAt != null ? 1 : 0)) * avg
    open.sort((x, y) => x.m.slots.length - y.m.slots.length || freeAt(x.m) - freeAt(y.m))
    const { m, i } = open[0], busy = busyKids(s), startsAbout = freeAt(m)
    const pending = s.bouts.filter(b => b.ifNeeded && b.status === 'wait').filter(b => s.bouts.some(x => x.pool === b.pool && !x.ifNeeded && x.status !== 'done')).map(b => b.id)
    const next = s.bouts.find(b => b.status === 'wait' && !!b.a && !!b.b && !s.held.includes(b.id) && !pending.includes(b.id) && !busy.has(b.a) && !busy.has(b.b) && restedAt(s, b) <= startsAbout)
    if (!next) break
    next.status = 'queued'; next.mat = i; m.slots.push(next.id)
  }
  // 4 · an empty mat starts its next match once both kids have had their rest (a rested match further back goes first)
  s.mats.forEach(m => {
    if (m.paused || m.startedAt != null || !m.slots.length) return
    const k = m.slots.findIndex(id => restedAt(s, byId.get(id)!) <= s.now)
    if (k < 0) return
    if (k > 0) m.slots.unshift(m.slots.splice(k, 1)[0])
    const b = byId.get(m.slots[0])!
    b.status = 'on'; m.startedAt = s.now
    if (m.manual) { m.endsAt = null; m.how = null } else { const o = outcome(s, m.mode, b.period); m.endsAt = s.now + o.secs; m.how = o.how }
  })
}

export type Act = { t: 'result'; id: number; winner: number; how: string } | { t: 'manual'; mat: number; on: boolean } | { t: 'fix'; id: number; winner: number; how: string } | { t: 'skip'; minutes: number } | { t: 'finish' } | { t: 'tick'; secs: number } | { t: 'run' } | { t: 'speed'; v: number } | { t: 'mode'; mat: number; v: Mode } | { t: 'pause'; mat: number } | { t: 'end'; mat: number; how: string } | { t: 'ot'; mat: number } | { t: 'hold'; id: number } | { t: 'reset'; sim: Sim }
export function reduce(prev: Sim, a: Act): Sim {
  if (a.t === 'reset') return a.sim
  const s: Sim = { ...prev, mats: prev.mats.map(m => ({ ...m, slots: [...m.slots] })), bouts: prev.bouts.map(b => ({ ...b })), lastEnd: { ...prev.lastEnd }, held: [...prev.held], took: [...prev.took] }
  if (a.t === 'run') s.running = !s.running
  else if (a.t === 'speed') s.speed = a.v
  else if (a.t === 'mode') s.mats[a.mat].mode = a.v
  else if (a.t === 'pause') s.mats[a.mat].paused = !s.mats[a.mat].paused
  else if (a.t === 'end') { const m = s.mats[a.mat]; if (m.startedAt != null) { m.endsAt = s.now; m.how = a.how } }
  else if (a.t === 'ot') { const m = s.mats[a.mat]; if (m.endsAt != null) { m.endsAt += 120; m.how = 'Overtime' } }
  else if (a.t === 'hold') {
    if (s.held.includes(a.id)) s.held = s.held.filter(x => x !== a.id)
    else { s.held.push(a.id); const b = s.bouts.find(x => x.id === a.id)!; if (b.status === 'queued') { b.status = 'wait'; s.mats.forEach(m => { m.slots = m.slots.filter(id => id !== a.id) }) } }
  } else if (a.t === 'tick') s.now += a.secs
  else if (a.t === 'result') {   // a table phone saved a result
    const b = s.bouts.find(x => x.id === a.id), i = s.mats.findIndex(m => m.slots.includes(a.id))
    if (b && i >= 0 && b.status !== 'done') finishBout(s, i, b, a.winner, a.how)
  } else if (a.t === 'manual') setManual(s, a.mat, a.on)
  else if (a.t === 'fix') { const b = s.bouts.find(x => x.id === a.id); if (b) { if (canFlip(s, b)) { b.winner = a.winner; advance(s, b) } b.how = a.how; b.fixed = true } }
  else if (a.t === 'skip') { for (let i = 0; i < a.minutes * 12; i++) { s.now += 5; settle(s) } }
  else if (a.t === 'finish') {
    s.mats.forEach((m, i) => { m.paused = false; setManual(s, i, false) }); s.held = []; s.running = false
    for (let i = 0; i < 6000 && live(s); i++) { s.now += 5; settle(s) }
  }
  settle(s)
  return s
}
export function start(field: FieldKid[], divisions: MatDivision[], actual: Record<number, number>, out: Set<number>, mats: number, rest: number, gs: GroupSet): Sim {
  const s: Sim = { now: 0, running: false, speed: 30, seed: 11, rest, lastEnd: {}, held: [], took: [], bouts: buildBouts(field, divisions, actual, out, gs),
    mats: Array.from({ length: mats }, () => ({ paused: false, mode: 'normal' as Mode, slots: [], startedAt: null, endsAt: null, how: null, done: 0, forced: null, manual: false })) }
  settle(s)
  return s
}

/** the day's clock, shown above steps 5 to 8: they are all the same day */
export function DayBar({ sim: s, act, onRestart }: { sim: Sim; act: (a: Act) => void; onRestart: () => void }) {
  const { done, total, left } = progress(s), active = s.mats.filter(m => !m.paused).length
  const eta = left > 0 && active ? (left * avgBout(s)) / active : 0
  if (!s.bouts.length) return null
  return (
    <div className="flex flex-wrap items-center gap-3 border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
      <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">The day (mock clock)</span>
      <button onClick={() => act({ t: 'run' })} disabled={!left} className={`px-4 py-1 font-semibold text-white disabled:opacity-40 ${s.running ? 'bg-red-700' : 'bg-green-700'}`}>{s.running ? 'Pause the clock' : done ? 'Resume' : 'Start'}</button>
      <label className="flex items-center gap-1.5 text-xs">Speed
        <select value={s.speed} onChange={e => act({ t: 'speed', v: Number(e.target.value) })} className="border border-slate-300 bg-white px-1.5 py-0.5">
          <option value={10}>10 sec a second</option><option value={30}>30 sec a second</option><option value={120}>2 min a second</option><option value={300}>5 min a second</option>
        </select>
      </label>
      <button onClick={() => act({ t: 'skip', minutes: 5 })} disabled={!left} className="border border-slate-300 bg-white px-3 py-1 text-xs disabled:opacity-40">Jump 5 minutes</button>
      <button onClick={() => act({ t: 'finish' })} disabled={!left} className="border border-slate-300 bg-white px-3 py-1 text-xs disabled:opacity-40">Finish the day</button>
      <button onClick={onRestart} className="border border-slate-300 bg-white px-3 py-1 text-xs">Start over</button>
      <span className="ml-auto tabular-nums"><b>{done}</b> of {total} matches done · clock {mmss(s.now / 60)}{left > 0 && s.took.length > 0 && <> · about <b>{Math.round(eta / 60)} min</b> to go</>}{left === 0 && <b className="ml-2 text-green-700">Finished</b>}</span>
    </div>
  )
}

export function RunMats({ sim: s, act, field }: { sim: Sim; act: (a: Act) => void; field: FieldKid[] }) {
  const kid = useMemo(() => new Map(field.map(k => [k.id, k])), [field])
  const byId = new Map(s.bouts.map(b => [b.id, b]))
  const { done, left } = progress(s)
  const busy = busyKids(s)
  const line = s.bouts.filter(b => b.status === 'wait' && !b.ifNeeded).slice(0, 8)
  const why = (b: Bout) => !b.a || !b.b ? 'waiting on an earlier match' : s.held.includes(b.id) ? 'held by you' : busy.has(b.a) || busy.has(b.b) ? `${kid.get(busy.has(b.a) ? b.a : b.b)?.name.split(' ')[0]} is already called` : restedAt(s, b) > s.now ? `resting ${Math.ceil((restedAt(s, b) - s.now) / 60)} more min` : 'ready'
  const Names = ({ b }: { b: Bout }) => <><b>{sideName(b, 0, id => kid.get(id)?.name)}</b> <span className="text-slate-400">vs</span> <b>{sideName(b, 1, id => kid.get(id)?.name)}</b></>
  const noPools = !s.bouts.length

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-bold text-slate-900">5. Run the mats</h2>
      <p className="max-w-3xl text-sm text-slate-600">One line for the whole gym. When a table saves a result, that mat takes the next match whose two kids are free and rested. Set a mat to <b>Pins</b> and another to <b>Overtimes</b>, press Start in the clock bar, and watch the fast mat take more matches while nobody moves anything by hand.</p>
      {noPools ? <p className="text-sm text-amber-700">No matches to run. Add a division first.</p> : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {s.mats.map((m, i) => {
              const on = m.startedAt != null ? byId.get(m.slots[0]) : null
              const waiting = m.slots.slice(on ? 1 : 0).map(id => byId.get(id)!)
              return (
                <div key={i} className={`border bg-white ${m.paused ? 'border-slate-300 opacity-70' : 'border-slate-400'}`}>
                  <div className="flex items-center gap-2 bg-slate-900 px-3 py-1 text-white">
                    <b>Mat {i + 1}</b><span className="text-xs text-slate-300">{m.done} done</span>
                    <select value={m.mode} onChange={e => act({ t: 'mode', mat: i, v: e.target.value as Mode })} className="ml-auto border border-slate-600 bg-slate-800 px-1 py-0.5 text-[11px]" aria-label={`Mat ${i + 1} results (mock)`}>
                      <option value="normal">Mixed results</option><option value="pins">Pins</option><option value="ot">Overtimes</option>
                    </select>
                    <button onClick={() => act({ t: 'pause', mat: i })} className="border border-slate-600 px-1.5 py-0.5 text-[11px]">{m.paused ? 'Reopen' : 'Pause mat'}</button>
                  </div>
                  <div className="border-b border-green-200 bg-green-50 px-3 py-2 text-[13px]">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-green-800">On the mat</p>
                    {on ? (
                      <>
                        <p><Names b={on} /></p>
                        <p className="text-xs text-slate-500">Match {on.id} · {on.pool}{m.manual ? '' : ` · ${mmss(s.now - m.startedAt!)}`}</p>
                        {m.manual && <p className="text-xs font-semibold text-blue-800">A phone is scoring this mat (step 6): it ends when the table saves.</p>}
                        <div className="mt-1 flex gap-1 text-[11px]">
                          <button onClick={() => act({ t: 'end', mat: i, how: 'Pin' })} className="border border-slate-300 bg-white px-1.5 py-0.5">Pin now</button>
                          <button onClick={() => act({ t: 'end', mat: i, how: 'Decision' })} className="border border-slate-300 bg-white px-1.5 py-0.5">End it</button>
                          <button onClick={() => act({ t: 'ot', mat: i })} className="border border-slate-300 bg-white px-1.5 py-0.5">+ Overtime</button>
                        </div>
                      </>
                    ) : <p className="text-slate-400">{m.paused ? 'Paused' : waiting.length ? 'Waiting: a kid is still resting' : left ? 'Waiting for a ready match' : 'Done for the day'}</p>}
                  </div>
                  {['On deck', 'In the hole'].map((lab, k) => {
                    const b = waiting[k]
                    return (
                      <div key={lab} className={`px-3 py-1.5 text-[13px] ${k === 0 ? 'bg-amber-50' : ''} border-b border-slate-100`}>
                        <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{lab}</p>
                        {b ? <p className="flex items-start gap-2"><span className="flex-1"><Names b={b} /><span className="block text-xs text-slate-500">Match {b.id} · {b.pool}</span></span><button onClick={() => act({ t: 'hold', id: b.id })} className="text-[11px] text-slate-500 underline">Hold</button></p> : <p className="text-slate-300">—</p>}
                      </div>
                    )
                  })}
                </div>
              )
            })}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div>
              <h3 className="mb-1 text-sm font-semibold">The line (next up, not called yet)</h3>
              <div className="border border-slate-200 bg-white text-[13px]">
                {line.length ? line.map(b => (
                  <div key={b.id} className="flex items-center gap-2 border-b border-slate-100 px-3 py-1">
                    <span className="w-8 tabular-nums text-slate-400">{b.id}</span>
                    <span className="flex-1"><Names b={b} /> <span className="text-xs text-slate-500">{b.division}</span></span>
                    <span className={`text-xs ${why(b) === 'ready' ? 'text-green-700' : 'text-slate-500'}`}>{why(b)}</span>
                    <button onClick={() => act({ t: 'hold', id: b.id })} className="text-[11px] text-slate-500 underline">{s.held.includes(b.id) ? 'Release' : 'Hold'}</button>
                  </div>
                )) : <p className="px-3 py-2 text-slate-400">Everything is called or done.</p>}
              </div>
              <p className="mt-1 text-xs text-slate-500">Hold a match when a kid can&apos;t be found: the line goes around it until you release it.</p>
            </div>
            <div>
              <h3 className="mb-1 text-sm font-semibold">Latest results</h3>
              <div className="border border-slate-200 bg-white text-[13px]">
                {s.bouts.filter(b => b.status === 'done').sort((a, b) => (b.end ?? 0) - (a.end ?? 0)).slice(0, 8).map(b => (
                  <div key={b.id} className="flex items-center gap-2 border-b border-slate-100 px-3 py-1">
                    <span className="w-8 tabular-nums text-slate-400">{b.id}</span>
                    <span className="flex-1"><b>{kid.get(b.winner!)?.name}</b> over {kid.get(b.winner === b.a ? b.b : b.a)?.name}</span>
                    <span className="text-xs text-slate-500">{b.how} · Mat {(b.mat ?? 0) + 1}</span>
                  </div>
                ))}
                {!done && <p className="px-3 py-2 text-slate-400">None yet.</p>}
              </div>
            </div>
          </div>
          <p className="text-xs text-slate-500">In the mock, the results are made up and the &quot;Pin now / End it / + Overtime&quot; buttons stand in for the table saving a result. The matches come from the pools in step 4, your moves included. {s.rest} minutes of rest, and about a minute to turn a mat over.</p>
        </>
      )}
    </div>
  )
}
