'use client'
// Youth tournament mock, step 5: running the mats (Kyle 2026-12-12: "how they order bouts and keep that flowing, how do
// they adjust the flow if one mat is racking up pins but the next mat is racking up ot matches. i would imagine there is
// some type of queue"). ONE shared line: when a mat finishes, it takes the next ready match. A match is ready when both
// kids are free (not on, on deck or in the hole anywhere) and rested. Each mat shows on the mat / on deck / in the hole.
// So a mat of pins simply takes more matches and a mat of overtimes fewer: nobody rebalances. The director can pause a
// mat or hold a match. A simulation with made-up kids and results (set a mat to pins or overtimes and watch); nothing is
// saved. docs/plans/youth_tournament_software.md
import { useEffect, useMemo, useReducer } from 'react'
import { makePools, type FieldKid } from './TournamentGroups'

export type MatDivision = { name: string; split: boolean; format: 'pools' | 'bracket'; poolSize: number; period: number }
type Bout = { id: number; a: number; b: number; division: string; pool: string; period: number; ifNeeded?: boolean
  status: 'wait' | 'queued' | 'on' | 'done' | 'skip'; winner?: number; how?: string; mat?: number; end?: number }
type Mode = 'normal' | 'pins' | 'ot'
type Mat = { paused: boolean; mode: Mode; slots: number[]; startedAt: number | null; endsAt: number | null; how: string | null; done: number }
type Sim = { now: number; running: boolean; speed: number; seed: number; mats: Mat[]; bouts: Bout[]; lastEnd: Record<number, number>; held: number[]; rest: number; took: number[] }
const DEPTH = 3            // on the mat, on deck, in the hole
const TURNOVER = 60        // seconds to clear the mat and bring the next two out
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

/** every pool's matches, round by round across the whole event, numbered once (the numbers never change) */
export function buildBouts(field: FieldKid[], divisions: MatDivision[], actual: Record<number, number>, out: Set<number>): Bout[] {
  const rounds: Omit<Bout, 'id' | 'status'>[][] = []
  const put = (r: number, b: Omit<Bout, 'id' | 'status'>) => { (rounds[r] ??= []).push(b) }
  for (const d of divisions) {
    const levels: (boolean | null)[] = d.split ? [true, false] : [null]
    let n = 0
    for (const lv of levels) {
      const kids = field.filter(k => k.division === d.name && !out.has(k.id) && (lv == null || k.novice === lv)).map(k => ({ ...k, w: actual[k.id] ?? k.listed, weighed: true }))
      for (const p of makePools(kids, d.poolSize, 'sliding', true)) {
        const pool = `${d.name}${lv == null ? '' : lv ? ' Novice' : ' Open'} · Pool ${++n}`
        const base = { division: d.name, pool, period: d.period }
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
  return rounds.flat().map((b, i) => ({ ...b, id: i + 1, status: 'wait' as const }))
}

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
const avgBout = (s: Sim) => (s.took.length ? s.took.reduce((a, b) => a + b, 0) / s.took.length : 240)

/** the line moves: finished matches come off, mats start their next one, open spots fill from the shared line */
export function settle(s: Sim) {
  const byId = new Map(s.bouts.map(b => [b.id, b]))
  // 1 · a match that has run its time is over
  s.mats.forEach((m, i) => {
    const b = m.slots.length && m.startedAt != null ? byId.get(m.slots[0])! : null
    if (!b || m.endsAt == null || s.now < m.endsAt) return
    b.status = 'done'; b.winner = rnd(s) < 0.5 ? b.a : b.b; b.how = m.how ?? 'Decision'; b.end = s.now; b.mat = i
    s.lastEnd[b.a] = s.now; s.lastEnd[b.b] = s.now
    s.took.push(s.now - m.startedAt! + TURNOVER); m.done++
    m.slots.shift(); m.startedAt = null; m.endsAt = null; m.how = null
    // best 2 of 3: the third match is only wrestled when they split the first two
    const third = s.bouts.find(x => x.ifNeeded && x.pool === b.pool && x.status !== 'done' && x.status !== 'skip')
    if (third) { const first = s.bouts.filter(x => x.pool === b.pool && !x.ifNeeded && x.status === 'done'); if (first.length === 2 && first[0].winner === first[1].winner) { third.status = 'skip'; s.mats.forEach(mm => { mm.slots = mm.slots.filter(id => id !== third.id) }) } }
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
    const next = s.bouts.find(b => b.status === 'wait' && !s.held.includes(b.id) && !pending.includes(b.id) && !busy.has(b.a) && !busy.has(b.b) && restedAt(s, b) <= startsAbout)
    if (!next) break
    next.status = 'queued'; next.mat = i; m.slots.push(next.id)
  }
  // 4 · an empty mat starts its next match once both kids have had their rest (a rested match further back goes first)
  s.mats.forEach(m => {
    if (m.paused || m.startedAt != null || !m.slots.length) return
    const k = m.slots.findIndex(id => restedAt(s, byId.get(id)!) <= s.now)
    if (k < 0) return
    if (k > 0) m.slots.unshift(m.slots.splice(k, 1)[0])
    const b = byId.get(m.slots[0])!, o = outcome(s, m.mode, b.period)
    b.status = 'on'; m.startedAt = s.now; m.endsAt = s.now + o.secs; m.how = o.how
  })
}

type Act = { t: 'tick'; secs: number } | { t: 'run' } | { t: 'speed'; v: number } | { t: 'mode'; mat: number; v: Mode } | { t: 'pause'; mat: number } | { t: 'end'; mat: number; how: string } | { t: 'ot'; mat: number } | { t: 'hold'; id: number } | { t: 'reset'; sim: Sim }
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
  settle(s)
  return s
}
export function start(field: FieldKid[], divisions: MatDivision[], actual: Record<number, number>, out: Set<number>, mats: number, rest: number): Sim {
  const s: Sim = { now: 0, running: false, speed: 30, seed: 11, rest, lastEnd: {}, held: [], took: [], bouts: buildBouts(field, divisions.filter(d => d.format === 'pools'), actual, out),
    mats: Array.from({ length: mats }, () => ({ paused: false, mode: 'normal' as Mode, slots: [], startedAt: null, endsAt: null, how: null, done: 0 })) }
  settle(s)
  return s
}

export function RunMats({ field, divisions, actual, out, mats, rest }: { field: FieldKid[]; divisions: MatDivision[]; actual: Record<number, number>; out: Set<number>; mats: number; rest: number }) {
  const fresh = useMemo(() => start(field, divisions, actual, out, mats, rest), [field, divisions, actual, out, mats, rest])
  const [s, act] = useReducer(reduce, fresh)
  useEffect(() => { act({ t: 'reset', sim: fresh }) }, [fresh])
  useEffect(() => {
    if (!s.running) return
    const t = setInterval(() => act({ t: 'tick', secs: s.speed / 4 }), 250)
    return () => clearInterval(t)
  }, [s.running, s.speed])

  const kid = useMemo(() => new Map(field.map(k => [k.id, k])), [field])
  const byId = new Map(s.bouts.map(b => [b.id, b]))
  const real = s.bouts.filter(b => b.status !== 'skip')
  const done = real.filter(b => b.status === 'done').length, total = real.filter(b => !b.ifNeeded || b.status !== 'wait').length
  const left = total - done, active = s.mats.filter(m => !m.paused).length
  const eta = left > 0 && active ? (left * avgBout(s)) / active : 0
  const busy = busyKids(s)
  const line = s.bouts.filter(b => b.status === 'wait' && !b.ifNeeded).slice(0, 8)
  const why = (b: Bout) => s.held.includes(b.id) ? 'held by you' : busy.has(b.a) || busy.has(b.b) ? `${kid.get(busy.has(b.a) ? b.a : b.b)?.name.split(' ')[0]} is already called` : restedAt(s, b) > s.now ? `resting ${Math.ceil((restedAt(s, b) - s.now) / 60)} more min` : 'ready'
  const Names = ({ b }: { b: Bout }) => <><b>{kid.get(b.a)?.name}</b> <span className="text-slate-400">vs</span> <b>{kid.get(b.b)?.name}</b></>
  const noPools = !s.bouts.length

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-bold text-slate-900">5. Run the mats</h2>
      <p className="max-w-3xl text-sm text-slate-600">One line for the whole gym. When a table saves a result, that mat takes the next match whose two kids are free and rested. Set a mat to <b>Pins</b> and another to <b>Overtimes</b>, press Start, and watch the fast mat take more matches while nobody moves anything by hand.</p>
      {noPools ? <p className="text-sm text-amber-700">No pool divisions to run. Set a division to pools in Settings.</p> : (
        <>
          <div className="flex flex-wrap items-center gap-3 border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
            <button onClick={() => act({ t: 'run' })} className={`px-4 py-1 font-semibold text-white ${s.running ? 'bg-red-700' : 'bg-green-700'}`}>{s.running ? 'Pause the clock' : done ? 'Resume' : 'Start'}</button>
            <label className="flex items-center gap-1.5 text-xs">Speed
              <select value={s.speed} onChange={e => act({ t: 'speed', v: Number(e.target.value) })} className="border border-slate-300 bg-white px-1.5 py-0.5">
                <option value={10}>10 sec a second</option><option value={30}>30 sec a second</option><option value={120}>2 min a second</option><option value={300}>5 min a second</option>
              </select>
            </label>
            <button onClick={() => act({ t: 'reset', sim: fresh })} className="border border-slate-300 bg-white px-3 py-1 text-xs">Start over</button>
            <span className="ml-auto tabular-nums"><b>{done}</b> of {total} matches done · clock {mmss(s.now / 60)}{left > 0 && s.took.length > 0 && <> · about <b>{Math.round(eta / 60)} min</b> to go</>}{left === 0 && <b className="ml-2 text-green-700">Finished</b>}</span>
          </div>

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
                        <p className="text-xs text-slate-500">Match {on.id} · {on.pool} · {mmss(s.now - m.startedAt!)}</p>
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
          <p className="text-xs text-slate-500">In the mock, the results are made up and the &quot;Pin now / End it / + Overtime&quot; buttons stand in for the table saving a result. This run uses the automatic pools (moves you made in step 4 aren&apos;t carried over yet), {s.rest} minutes of rest, and about a minute to turn a mat over.</p>
        </>
      )}
    </div>
  )
}
