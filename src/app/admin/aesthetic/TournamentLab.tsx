'use client'
// Youth tournament software, mock (Kyle 2026-12-12: "build out software to run tournaments ... purely live in the aesthetic
// tool to start as we mold it"). Youth programs only; never high school data. Design: docs/plans/youth_tournament_software.md.
// Nothing here is saved: it's a mock to react to. Step 1 (create the tournament and its divisions) is built; the rest
// follow in the plan's order.
import { useState } from 'react'

type Division = {
  id: number; name: string; who: 'Boys' | 'Girls' | 'Mixed'
  split: boolean            // novice / open as two divisions (Kyle: "give them the option")
  weights: 'grouped' | 'fixed'   // grouped by actual weight after weigh-ins (Madison), or fixed weight classes
  format: 'pools' | 'bracket'
  poolSize: number          // 4 by default, the director can change it (Kyle)
  period: number            // seconds per period
}
// ages by default, grades as the other preset (Kyle 2026-12-12: "offer both but default to 6U")
const AGES: [string, number][] = [['6U', 60], ['8U', 60], ['10U', 60], ['12U', 90], ['14U', 90]]
const GRADES: [string, number][] = [['K-2', 60], ['3-4', 60], ['5-6', 90], ['7-8', 90]]
const make = (list: [string, number][]): Division[] => list.map(([name, period], i) => ({ id: i + 1, name, who: 'Mixed', split: false, weights: 'grouped', format: 'pools', poolSize: 4, period }))
const STEPS = ['Create', 'Teams & rosters', 'Weigh-ins', 'Groups & seeding', 'Run the mats', 'Table scoring', 'Parents', 'Results']
// sample dates: a Saturday about five weeks out, rosters due three days before
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
function sampleDates() {
  const d = new Date(); d.setDate(d.getDate() + 35); d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7))
  const due = new Date(d); due.setDate(due.getDate() - 3)
  return { day: iso(d), due: iso(due) }
}
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

const label = 'block text-[11px] font-bold uppercase tracking-wide text-slate-500'
const input = 'mt-0.5 w-full border border-slate-300 bg-white px-2 py-1 text-sm'
const th = 'px-3 py-1 text-left text-xs font-bold uppercase tracking-wide whitespace-nowrap'
const td = 'px-3 py-1'
const sel = 'border border-slate-300 bg-white px-1.5 py-0.5 text-sm'

export function TournamentLab() {
  const [name, setName] = useState('Collingswood Youth Classic')
  const [sample] = useState(sampleDates)
  const [date, setDate] = useState(sample.day)
  const [gym, setGym] = useState('Collingswood High School')
  const [mats, setMats] = useState(4)
  const [deadline, setDeadline] = useState(sample.due)
  const [entry, setEntry] = useState<'invite' | 'open'>('invite')
  const [rest, setRest] = useState(10)
  const [teamScores, setTeamScores] = useState(false)
  const [preset, setPreset] = useState<'ages' | 'grades'>('ages')
  const [divs, setDivs] = useState<Division[]>(make(AGES))
  const set = (id: number, patch: Partial<Division>) => setDivs(d => d.map(x => (x.id === id ? { ...x, ...patch } : x)))
  const pickPreset = (p: 'ages' | 'grades') => { setPreset(p); setDivs(make(p === 'ages' ? AGES : GRADES)) }
  const add = () => setDivs(d => [...d, { id: Math.max(0, ...d.map(x => x.id)) + 1, name: 'New division', who: 'Mixed', split: false, weights: 'grouped', format: 'pools', poolSize: 4, period: 60 }])
  const count = divs.reduce((n, d) => n + (d.split ? 2 : 1), 0)

  return (
    <div className="space-y-6 bg-white p-4 sm:p-6">
      <div className="border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
        <b>Mock: youth tournament software.</b> Nothing is saved. Step 1 is built; the other steps come next, in order.
      </div>

      {/* the steps, in the order a director works */}
      <ol className="flex flex-wrap gap-1 text-xs">
        {STEPS.map((s, i) => (
          <li key={s} className={`px-2.5 py-1 font-semibold ${i === 0 ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-400'}`}>{i + 1}. {s}{i > 0 && <span className="ml-1 font-normal">(next)</span>}</li>
        ))}
      </ol>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-slate-900">1. Create the tournament</h2>
        <div className="grid max-w-3xl gap-3 sm:grid-cols-2">
          <label className={label}>Tournament name<input value={name} onChange={e => setName(e.target.value)} className={input} /></label>
          <label className={label}>Where<input value={gym} onChange={e => setGym(e.target.value)} className={input} /></label>
          <label className={label}>Date<input type="date" value={date} onChange={e => setDate(e.target.value)} className={input} /></label>
          <label className={label}>Rosters due<input type="date" value={deadline} onChange={e => setDeadline(e.target.value)} className={input} /></label>
          <label className={label}>Mats
            <select value={mats} onChange={e => setMats(Number(e.target.value))} className={input}>{Array.from({ length: 12 }, (_, i) => i + 1).map(n => <option key={n}>{n}</option>)}</select>
          </label>
          <label className={label}>Rest between a kid&apos;s matches
            <select value={rest} onChange={e => setRest(Number(e.target.value))} className={input}>{[5, 10, 15, 20].map(n => <option key={n} value={n}>{n} minutes</option>)}</select>
          </label>
        </div>
        <div className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
          <div>
            <span className={label}>Who can enter</span>
            <div className="mt-1 flex gap-4">
              <label className="flex items-center gap-1.5"><input type="radio" checked={entry === 'invite'} onChange={() => setEntry('invite')} />Teams I invite</label>
              <label className="flex items-center gap-1.5"><input type="radio" checked={entry === 'open'} onChange={() => setEntry('open')} />Any team with the link</label>
            </div>
          </div>
          <div>
            <span className={label}>Team scores</span>
            <label className="mt-1 flex items-center gap-1.5"><input type="checkbox" checked={teamScores} onChange={e => setTeamScores(e.target.checked)} />Keep a team score and name a team champion</label>
          </div>
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <h2 className="text-lg font-bold text-slate-900">Divisions</h2>
          <div className="inline-flex border border-slate-300 text-xs font-semibold">
            <button onClick={() => pickPreset('ages')} className={`px-3 py-1 ${preset === 'ages' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-50'}`}>By age (6U – 14U)</button>
            <button onClick={() => pickPreset('grades')} className={`border-l border-slate-300 px-3 py-1 ${preset === 'grades' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-50'}`}>By grade (K-2 – 7-8)</button>
          </div>
          <span className="text-xs text-slate-500">A preset fills everything in. Change anything below.</span>
        </div>
        <div className="overflow-x-auto border border-black">
          <table className="w-full text-[13px]">
            <thead><tr className="bg-slate-900 text-white">
              <th className={th}>Division</th><th className={th}>Who</th><th className={th}>Novice / open</th><th className={th}>Weights</th><th className={th}>Format</th><th className={th}>Kids per pool</th><th className={th}>Periods</th><th className={th} />
            </tr></thead>
            <tbody>
              {divs.map((d, i) => (
                <tr key={d.id} className={i % 2 ? 'bg-slate-50' : 'bg-white'}>
                  <td className={td}><input value={d.name} onChange={e => set(d.id, { name: e.target.value })} className="w-24 border border-slate-300 px-1.5 py-0.5 font-semibold" /></td>
                  <td className={td}><select value={d.who} onChange={e => set(d.id, { who: e.target.value as Division['who'] })} className={sel}><option>Mixed</option><option>Boys</option><option>Girls</option></select></td>
                  <td className={td}><label className="flex items-center gap-1.5 whitespace-nowrap"><input type="checkbox" checked={d.split} onChange={e => set(d.id, { split: e.target.checked })} />{d.split ? 'Split in two' : 'Together'}</label></td>
                  <td className={td}><select value={d.weights} onChange={e => set(d.id, { weights: e.target.value as Division['weights'] })} className={sel}><option value="grouped">Grouped by actual weight</option><option value="fixed">Fixed weight classes</option></select></td>
                  <td className={td}><select value={d.format} onChange={e => set(d.id, { format: e.target.value as Division['format'] })} className={sel}><option value="pools">Pools (everyone wrestles everyone)</option><option value="bracket">Bracket</option></select></td>
                  <td className={td}>{d.format === 'pools' ? <select value={d.poolSize} onChange={e => set(d.id, { poolSize: Number(e.target.value) })} className={sel}>{[3, 4, 5, 6].map(n => <option key={n}>{n}</option>)}</select> : <span className="text-slate-400">—</span>}</td>
                  <td className={td}><select value={d.period} onChange={e => set(d.id, { period: Number(e.target.value) })} className={sel}>{[60, 90, 120].map(n => <option key={n} value={n}>3 × {mmss(n)}</option>)}</select></td>
                  <td className={`${td} text-right`}><button onClick={() => setDivs(x => x.filter(y => y.id !== d.id))} aria-label={`Remove ${d.name}`} className="text-slate-400 hover:text-red-600">×</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button onClick={add} className="border border-slate-300 bg-white px-3 py-1 text-sm hover:bg-slate-50">+ Add a division</button>
      </section>

      {/* what the director has set, in plain words */}
      <section className="max-w-3xl border border-slate-200 bg-slate-50 p-3 text-sm">
        <p className="font-semibold text-slate-900">{name || 'Your tournament'}</p>
        <p className="text-slate-600">{new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })} · {gym} · {mats} mat{mats === 1 ? '' : 's'} · {entry === 'invite' ? 'invited teams only' : 'open to any team with the link'}</p>
        <p className="mt-1 text-slate-600">{count} division{count === 1 ? '' : 's'}: {divs.map(d => `${d.name}${d.who === 'Mixed' ? '' : ` ${d.who}`}${d.split ? ' (novice + open)' : ''}`).join(', ') || 'none yet'}. {rest} minutes of rest between a kid&apos;s matches.{teamScores ? ' Team scores on.' : ''}</p>
        <div className="mt-3 flex items-center gap-3">
          <span className="bg-slate-900 px-4 py-1.5 font-semibold text-white opacity-60">Next: invite teams →</span>
          <span className="text-xs text-slate-500">Step 2 isn&apos;t built yet.</span>
        </div>
      </section>
    </div>
  )
}
