'use client'
// Youth tournament mock, step 6: the scoring table's phone (Kyle 2026-12-12: tables score with a mat code, no account).
// A volunteer types the mat's code, sees that mat's matches, and scores the one on the mat: clock, big point buttons
// for each kid, undo, pin, and a confirm screen before anything is saved. With no signal the result is kept on the
// phone and sent when the signal returns. Saving a result is what moves the line in step 5 (not joined up in the mock:
// here each mat just has its own short list). Nothing is saved. docs/plans/youth_tournament_software.md
import { useEffect, useMemo, useState } from 'react'
import type { FieldKid } from './TournamentGroups'
import { buildBouts, type MatDivision } from './TournamentMats'

type Ev = { side: 0 | 1; label: string; pts: number; period: number }
export type Match = { period: number; left: number; running: boolean; ev: Ev[]; finish: boolean; pin: null | { side: 0 | 1; text: string } }
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const OT = 60
export const fresh = (period: number): Match => ({ period: 1, left: period, running: false, ev: [], finish: false, pin: null })
export const score = (m: Match, side: 0 | 1) => m.ev.filter(e => e.side === side).reduce((n, e) => n + e.pts, 0)
/** one second off the clock; at zero the period ends: next period, overtime if tied after three, or the finish screen */
export function tick(m: Match, period: number): Match {
  if (!m.running) return m
  if (m.left > 1) return { ...m, left: m.left - 1 }
  if (m.period < 3) return { ...m, period: m.period + 1, left: period, running: false }
  if (m.period === 3 && score(m, 0) === score(m, 1)) return { ...m, period: 4, left: OT, running: false }
  return { ...m, left: 0, running: false, finish: true }
}
const periodName = (p: number) => (p === 4 ? 'Overtime' : `Period ${p}`)
/** how a match that went the distance is recorded, from the margin */
const byMargin = (d: number, ot: boolean) => (ot ? 'Overtime decision' : d >= 15 ? 'Tech fall' : d >= 8 ? 'Major decision' : 'Decision')
const POINTS: [string, number][] = [['Takedown', 3], ['Escape', 1], ['Reversal', 2], ['Near fall', 2], ['Near fall', 3], ['Near fall', 4], ['Penalty point', 1]]
const SIDE = [{ name: 'Red', bar: 'bg-red-700', btn: 'border-red-300 bg-red-50 text-red-900', text: 'text-red-700' }, { name: 'Green', bar: 'bg-green-700', btn: 'border-green-300 bg-green-50 text-green-900', text: 'text-green-700' }] as const
const codeFor = (i: number, salt: number) => String(1000 + ((i + 1) * 2741 + salt * 977) % 9000)

export function TableScoring({ field, divisions, actual, out, mats }: { field: FieldKid[]; divisions: MatDivision[]; actual: Record<number, number>; out: Set<number>; mats: number }) {
  const kid = useMemo(() => new Map(field.map(k => [k.id, k])), [field])
  // each mat's own short list for the mock: the numbered matches dealt around the mats
  const lists = useMemo(() => { const all = buildBouts(field, divisions.filter(d => d.format === 'pools'), actual, out); return Array.from({ length: mats }, (_, i) => all.filter((_, k) => k % mats === i)) }, [field, divisions, actual, out, mats])
  const [salt, setSalt] = useState<number[]>(() => Array(12).fill(0))
  const codes = Array.from({ length: mats }, (_, i) => codeFor(i, salt[i] ?? 0))
  const [typed, setTyped] = useState('')
  const [mat, setMat] = useState<number | null>(null)
  const [pos, setPos] = useState<Record<number, number>>({})          // how far down its list each mat is
  const [scoring, setScoring] = useState(false)
  const [m, setM] = useState<Match>(fresh(60))
  const [offline, setOffline] = useState(false)
  const [saved, setSaved] = useState<{ mat: number; id: number; text: string; sent: boolean }[]>([])
  const [winner, setWinner] = useState<0 | 1 | null>(null)
  const [how, setHow] = useState('')

  const list = mat != null ? lists[mat] ?? [] : []
  const at = mat != null ? pos[mat] ?? 0 : 0
  const bout = list[at]
  const period = bout?.period ?? 60
  useEffect(() => {
    if (!m.running) return
    const t = setInterval(() => setM(x => tick(x, period)), 1000)
    return () => clearInterval(t)
  }, [m.running, period])

  const a = score(m, 0), b = score(m, 1), lead = Math.abs(a - b)
  const names = bout ? [kid.get(bout.a), kid.get(bout.b)] : []
  const add = (side: 0 | 1, label: string, pts: number) => setM(x => ({ ...x, ev: [...x.ev, { side, label, pts, period: x.period }] }))
  const open = () => { setM(fresh(period)); setWinner(null); setHow(''); setScoring(true) }
  const toFinish = (pin?: 0 | 1) => setM(x => {
    const gone = x.period === 4 ? OT - x.left : period - x.left
    return { ...x, running: false, finish: true, pin: pin == null ? null : { side: pin, text: `Pin, ${periodName(x.period).toLowerCase()}, ${mmss(gone)}` } }
  })
  const autoWinner: 0 | 1 | null = m.pin ? m.pin.side : a === b ? null : a > b ? 0 : 1
  const autoHow = m.pin ? m.pin.text : byMargin(lead, m.period === 4)
  const w = winner ?? autoWinner, h = how || autoHow
  const save = () => {
    if (mat == null || !bout || w == null) return
    const text = `${names[w]?.name} over ${names[w === 0 ? 1 : 0]?.name} · ${h}${/Pin|Forfeit|Injury|Disq/.test(h) ? '' : ` ${Math.max(a, b)}-${Math.min(a, b)}`}`
    setSaved(s => [{ mat, id: bout.id, text, sent: !offline }, ...s])
    setPos(p => ({ ...p, [mat]: at + 1 })); setScoring(false)
  }
  const signal = (off: boolean) => { setOffline(off); if (!off) setSaved(s => s.map(x => ({ ...x, sent: true }))) }
  const waiting = saved.filter(x => !x.sent).length
  const row = (label: string, i: number) => { const x = list[at + i]; return (
    <div key={label} className="border-b border-slate-200 px-3 py-2">
      <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{label}</p>
      {x ? <p className="text-sm"><b>{kid.get(x.a)?.name}</b> <span className="text-slate-400">vs</span> <b>{kid.get(x.b)?.name}</b><span className="block text-xs text-slate-500">Match {x.id} · {x.pool}</span></p> : <p className="text-sm text-slate-300">—</p>}
    </div>
  ) }

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-bold text-slate-900">6. Table scoring</h2>
      <p className="max-w-3xl text-sm text-slate-600">Each mat has a code. A volunteer opens the scoring page on any phone, types the code, and scores that mat. No account, no app to install. Saving a result is what sends the next match to the mat.</p>
      <div className="flex flex-wrap items-start gap-8">
        {/* the phone */}
        <div className="w-[340px] shrink-0 overflow-hidden rounded-[28px] border-[10px] border-slate-900 bg-white shadow-lg">
          <div className="flex items-center justify-between bg-slate-900 px-3 py-1.5 text-xs text-white">
            <b>{mat == null ? 'Mat Whizzer scoring' : `Mat ${mat + 1}`}</b>
            <span className={offline ? 'text-amber-300' : 'text-green-300'}>{offline ? `No signal${waiting ? ` · ${waiting} waiting to send` : ''}` : 'Connected'}</span>
          </div>
          <div className="min-h-[560px]">
            {mat == null ? (
              <div className="space-y-3 p-5 text-center">
                <p className="pt-10 text-sm text-slate-600">Type the code taped to your table</p>
                <input value={typed} onChange={e => setTyped(e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" placeholder="0000" className="w-40 border-2 border-slate-300 px-2 py-2 text-center text-3xl tracking-[0.3em]" />
                <div><button disabled={typed.length < 4} onClick={() => { const i = codes.indexOf(typed); if (i >= 0) { setMat(i); setTyped('') } else setTyped('') }} className="bg-slate-900 px-6 py-2 font-semibold text-white disabled:opacity-40">Open my mat</button></div>
                <p className="text-xs text-slate-400">A wrong code just clears. Codes are on the right.</p>
              </div>
            ) : !scoring ? (
              <div>
                {bout ? (
                  <div className="border-b border-green-200 bg-green-50 px-3 py-3">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-green-800">On the mat</p>
                    <p className="text-base"><b className="text-red-700">{names[0]?.name}</b> <span className="text-slate-400">vs</span> <b className="text-green-700">{names[1]?.name}</b></p>
                    <p className="text-xs text-slate-500">Match {bout.id} · {bout.pool} · 3 periods of {mmss(period)}</p>
                    <button onClick={open} className="mt-2 w-full bg-slate-900 py-2.5 font-semibold text-white">Score this match</button>
                  </div>
                ) : <p className="px-3 py-6 text-center text-sm text-slate-500">This mat is done for the day. Thank you!</p>}
                {row('On deck', 1)}{row('In the hole', 2)}
                {saved.filter(x => x.mat === mat).length > 0 && <div className="px-3 py-2">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Saved from this table</p>
                  {saved.filter(x => x.mat === mat).slice(0, 4).map(x => <p key={x.id} className="border-b border-slate-100 py-1 text-xs"><span className="text-slate-400">{x.id}</span> {x.text} <span className={x.sent ? 'text-green-700' : 'text-amber-700'}>{x.sent ? '✓ sent' : 'on this phone'}</span></p>)}
                  <p className="pt-1 text-[11px] text-slate-400">Wrong result? Tell the head table: they can fix any match.</p>
                </div>}
                <button onClick={() => setMat(null)} className="m-3 text-xs text-slate-500 underline">Leave this mat</button>
              </div>
            ) : !m.finish ? (
              <div>
                <div className="bg-slate-100 px-3 py-2 text-center">
                  <p className="text-xs text-slate-500">Match {bout?.id} · {periodName(m.period)}</p>
                  <p className="text-4xl font-bold tabular-nums">{mmss(m.left)}</p>
                  <button onClick={() => setM(x => ({ ...x, running: !x.running }))} className={`mt-1 w-40 py-2 font-semibold text-white ${m.running ? 'bg-red-700' : 'bg-green-700'}`}>{m.running ? 'Stop' : m.left === (m.period === 4 ? OT : period) ? `Start ${periodName(m.period).toLowerCase()}` : 'Start'}</button>
                </div>
                {lead >= 15 && <button onClick={() => toFinish()} className="w-full bg-amber-100 px-3 py-1.5 text-sm font-semibold text-amber-900">15-point lead: tech fall. Tap to end the match</button>}
                <div className="grid grid-cols-2">
                  {([0, 1] as const).map(s => (
                    <div key={s} className={s === 0 ? 'border-r border-slate-200' : ''}>
                      <div className={`${SIDE[s].bar} px-2 py-1.5 text-center text-white`}><p className="truncate text-xs">{names[s]?.name}</p><p className="text-4xl font-bold tabular-nums">{s === 0 ? a : b}</p></div>
                      <div className="space-y-1 p-1.5">
                        {POINTS.map(([label, pts]) => <button key={label + pts} onClick={() => add(s, label, pts)} className={`flex w-full justify-between border px-2 py-2 text-sm font-semibold ${SIDE[s].btn}`}><span>{label}</span><span>+{pts}</span></button>)}
                        <button onClick={() => add(s, 'Stalling warning', 0)} className="w-full border border-slate-300 px-2 py-1.5 text-xs text-slate-600">Stalling warning</button>
                        <button onClick={() => toFinish(s)} className={`w-full ${SIDE[s].bar} py-2.5 text-sm font-bold text-white`}>PIN</button>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex items-center gap-2 border-t border-slate-200 px-2 py-1.5 text-xs">
                  <button disabled={!m.ev.length} onClick={() => setM(x => ({ ...x, ev: x.ev.slice(0, -1) }))} className="border border-slate-300 px-2 py-1.5 font-semibold disabled:opacity-40">↩ Undo</button>
                  <span className="flex-1 truncate text-slate-500">{m.ev.length ? `Last: ${SIDE[m.ev[m.ev.length - 1].side].name} ${m.ev[m.ev.length - 1].label}${m.ev[m.ev.length - 1].pts ? ` +${m.ev[m.ev.length - 1].pts}` : ''}` : 'Nothing scored yet'}</span>
                  <button onClick={() => toFinish()} className="border border-slate-300 px-2 py-1.5 font-semibold">End match</button>
                </div>
              </div>
            ) : (
              <div className="space-y-3 p-4">
                <p className="text-center text-xs font-bold uppercase tracking-wide text-slate-500">Check before saving · Match {bout?.id}</p>
                <p className="text-center text-3xl font-bold tabular-nums"><span className="text-red-700">{a}</span> – <span className="text-green-700">{b}</span></p>
                {w == null && <p className="bg-amber-50 px-2 py-1.5 text-center text-sm text-amber-900">Still tied. Pick the winner the referee named.</p>}
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Winner</p>
                  <div className="mt-1 grid grid-cols-2 gap-2">{([0, 1] as const).map(s => <button key={s} onClick={() => setWinner(s)} className={`border-2 px-2 py-2.5 text-sm font-semibold ${w === s ? `${SIDE[s].bar} border-transparent text-white` : 'border-slate-300'}`}>{names[s]?.name}</button>)}</div>
                </div>
                <label className="block text-xs font-bold uppercase tracking-wide text-slate-500">How
                  <select value={h} onChange={e => setHow(e.target.value)} className="mt-1 block w-full border border-slate-300 px-2 py-2 text-sm font-normal normal-case">
                    {[...new Set([autoHow, 'Decision', 'Major decision', 'Tech fall', 'Overtime decision', 'Pin', 'Forfeit', 'Injury default', 'Disqualification'])].map(x => <option key={x}>{x}</option>)}
                  </select>
                </label>
                <button disabled={w == null} onClick={save} className="w-full bg-slate-900 py-3 font-semibold text-white disabled:opacity-40">Save result</button>
                <button onClick={() => setM(x => ({ ...x, finish: false, pin: null }))} className="w-full border border-slate-300 py-2 text-sm">Back to the match</button>
                {offline && <p className="text-center text-xs text-amber-700">No signal: it will be kept on this phone and sent by itself when the signal is back.</p>}
              </div>
            )}
          </div>
        </div>

        {/* what the director has, and the mock's switches */}
        <div className="max-w-sm space-y-4 text-sm">
          <div>
            <h3 className="font-semibold">Mat codes (the director&apos;s screen)</h3>
            <div className="mt-1 border border-slate-200 bg-white">
              {codes.map((c, i) => <div key={i} className="flex items-center gap-3 border-b border-slate-100 px-3 py-1"><span className="w-14">Mat {i + 1}</span><b className="flex-1 font-mono text-base tracking-widest">{c}</b><button onClick={() => { setSalt(s => s.map((x, k) => (k === i ? x + 1 : x))); if (mat === i) { setMat(null); setScoring(false) } }} className="text-xs text-slate-500 underline">New code</button></div>)}
            </div>
            <p className="mt-1 text-xs text-slate-500">Print a code sheet for each table. A new code locks out any phone using the old one. Codes stop working when the tournament ends.</p>
          </div>
          <div>
            <h3 className="font-semibold">Try it with no signal (mock)</h3>
            <label className="mt-1 flex items-center gap-2"><input type="checkbox" checked={offline} onChange={e => signal(e.target.checked)} />The gym has no signal</label>
            <p className="mt-1 text-xs text-slate-500">Score and save a match with this on, then turn it off: the result goes from &quot;on this phone&quot; to &quot;sent&quot;.</p>
          </div>
          <div className="text-xs text-slate-500">
            <p className="font-semibold text-slate-700">In the mock</p>
            <p>The clock runs in real time. Points are high school folkstyle (takedown 3). A tie after three periods goes to one 1:00 overtime; still tied, the table picks the winner the referee named. This phone isn&apos;t joined to step 5&apos;s line yet: each mat has its own short list here.</p>
          </div>
        </div>
      </div>
    </div>
  )
}
