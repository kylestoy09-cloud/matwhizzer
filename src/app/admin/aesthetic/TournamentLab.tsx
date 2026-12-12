'use client'
// Youth tournament software, mock (Kyle 2026-12-12: "build out software to run tournaments ... purely live in the aesthetic
// tool to start as we mold it"). Youth programs only; never high school data. Design: docs/plans/youth_tournament_software.md.
// Nothing here is saved: it's a mock to react to. Step 1 (create the tournament and its divisions) is built, and a Settings
// page where the director changes any of it later (Kyle 2026-12-12: "create a settings page where tournament directors can
// modify all of this"); the rest follow in the plan's order.
import { useEffect, useMemo, useReducer, useState } from 'react'
import { WeighIns, Groups, sampleField, GROUP_DEFAULT, type GroupSet } from './TournamentGroups'
import { RunMats, DayBar, reduce, start } from './TournamentMats'
import { TableScoring } from './TournamentTable'
import { Parents } from './TournamentParents'
import { Results } from './TournamentResults'
import { TournamentRosters } from './TournamentRosters'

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
const PAGES = ['create', 'rosters', 'weigh', 'groups', 'mats', 'table', 'parents', 'results'] as const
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
  const [sample] = useState(sampleDates)
  const [name, setName] = useState('Collingswood Youth Classic')
  const [date, setDate] = useState(sample.day)
  const [gym, setGym] = useState('Collingswood High School')
  const [mats, setMats] = useState(4)
  const [deadline, setDeadline] = useState(sample.due)
  const [entry, setEntry] = useState<'invite' | 'open'>('invite')
  const [rest, setRest] = useState(10)
  // asked when the tournament is created (Kyle 2026-12-12: "team scores should just be a question in creation")
  const [teamScores, setTeamScores] = useState<boolean | null>(null)
  // the director's call (Kyle 2026-12-12: "let tournament director make the call"): a kid with a grade but no birth date
  const [noBirth, setNoBirth] = useState<'guess' | 'hold'>('guess')
  const [preset, setPreset] = useState<'ages' | 'grades'>('ages')
  const [divs, setDivs] = useState<Division[]>(make(AGES))
  // create: the first time through; settings: the same choices, changed any time after (Kyle 2026-12-12)
  const [page, setPage] = useState<'create' | 'rosters' | 'weigh' | 'groups' | 'mats' | 'table' | 'parents' | 'results' | 'settings'>('create')
  const [created, setCreated] = useState(false)
  const [saved, setSaved] = useState(false)
  const set = (id: number, patch: Partial<Division>) => { setSaved(false); setDivs(d => d.map(x => (x.id === id ? { ...x, ...patch } : x))) }
  const pickPreset = (p: 'ages' | 'grades') => { setPreset(p); setDivs(make(p === 'ages' ? AGES : GRADES)) }
  const add = () => setDivs(d => [...d, { id: Math.max(0, ...d.map(x => x.id)) + 1, name: 'New division', who: 'Mixed', split: false, weights: 'grouped', format: 'pools', poolSize: 4, period: 60 }])
  const count = divs.reduce((n, d) => n + (d.split ? 2 : 1), 0)
  const settings = page === 'settings'
  // steps 3 and 4 share a made-up field of kids for these divisions, their weigh-in weights and who didn't show
  const divNames = divs.map(d => d.name).join('|')
  const field = useMemo(() => sampleField(divNames ? divNames.split('|') : []), [divNames])
  const [actual, setActual] = useState<Record<number, number>>({})
  const [out, setOut] = useState<Set<number>>(new Set())
  const [published, setPublished] = useState(false)
  const matKey = JSON.stringify(divs.map(d => [d.name, d.split, d.format, d.poolSize, d.period]))
  const matDivs = useMemo(() => (JSON.parse(matKey) as [string, boolean, 'pools' | 'bracket', number, number][]).map(([name, split, format, poolSize, period]) => ({ name, split, format, poolSize, period })), [matKey])
  // ONE tournament day behind steps 5 to 8: the pools from step 4 (the director's moves included) become the numbered
  // matches; the mats, the table phones, the parent page and the results all read and change the same day. Changing the
  // pools, weights, mats or rest starts the day over (a mock: the real thing would only re-plan what hasn't been wrestled).
  const [gs, setGs] = useState<GroupSet>(GROUP_DEFAULT)
  const base = useMemo(() => start(field, matDivs, actual, out, mats, rest, gs), [field, matDivs, actual, out, mats, rest, gs])
  const [sim, act] = useReducer(reduce, base)
  useEffect(() => { act({ t: 'reset', sim: base }) }, [base])
  useEffect(() => {
    if (!sim.running) return
    const t = setInterval(() => act({ t: 'tick', secs: sim.speed / 4 }), 250)
    return () => clearInterval(t)
  }, [sim.running, sim.speed])
  const dayPage = page === 'mats' || page === 'table' || page === 'parents' || page === 'results'
  const touch = <T,>(f: (v: T) => void) => (v: T) => { setSaved(false); f(v) }

  return (
    <div className="space-y-6 bg-white p-4 sm:p-6">
      <div className="border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
        <b>Mock: youth tournament software.</b> Nothing is saved. All 8 steps and the Settings page are built, with made-up kids. Steps 4 to 8 are one tournament: the pools you set become the matches, and the mats, the table phone, the parent page and the results all show the same day.
      </div>

      {/* the steps, in the order a director works; Settings is always there once the tournament exists */}
      <div className="flex flex-wrap items-center gap-1 text-xs">
        {STEPS.map((s, i) => (
          i < 8
            ? <button key={s} onClick={() => setPage(PAGES[i])} className={`px-2.5 py-1 font-semibold ${page === PAGES[i] ? 'bg-slate-900 text-white' : 'bg-slate-200 text-slate-700 hover:bg-slate-300'}`}>{i + 1}. {s}</button>
            : <span key={s} className="bg-slate-100 px-2.5 py-1 font-semibold text-slate-400">{i + 1}. {s}<span className="ml-1 font-normal">(next)</span></span>
        ))}
        <button onClick={() => setPage('settings')} className={`ml-auto px-2.5 py-1 font-semibold ${settings ? 'bg-slate-900 text-white' : 'border border-slate-300 text-slate-700 hover:bg-slate-50'}`}>⚙ Settings</button>
      </div>

      {page === 'rosters' && <TournamentRosters divisions={divs.map(d => ({ name: d.name, who: d.who }))} date={date} open={entry === 'open'} guessFromGrade={noBirth === 'guess'} />}
      {page === 'weigh' && <WeighIns field={field} actual={actual} setActual={setActual} out={out} setOut={setOut} />}
      {page === 'groups' && <Groups field={field} divisions={matDivs} actual={actual} out={out} published={published} onPublish={() => setPublished(true)} gs={gs} setGs={setGs} />}
      {dayPage && <DayBar sim={sim} act={act} onRestart={() => act({ t: 'reset', sim: base })} />}
      {page === 'mats' && <RunMats sim={sim} act={act} field={field} />}
      {page === 'table' && <TableScoring sim={sim} act={act} field={field} />}
      {page === 'parents' && <Parents sim={sim} field={field} name={name} />}
      {page === 'results' && <Results sim={sim} act={act} field={field} name={name} teamScores={teamScores} />}
      {(page === 'create' || page === 'settings') && <>
      {settings && (
        <div className="max-w-3xl">
          <h2 className="text-lg font-bold text-slate-900">Settings</h2>
          <p className="text-sm text-slate-500">Everything you chose when you created the tournament. Change any of it, any time before the event. {created ? '' : '(In the real thing this page appears once the tournament is created.)'}</p>
        </div>
      )}

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-slate-900">{settings ? 'The tournament' : '1. Create the tournament'}</h2>
        <div className="grid max-w-3xl gap-3 sm:grid-cols-2">
          <label className={label}>Tournament name<input value={name} onChange={e => touch(setName)(e.target.value)} className={input} /></label>
          <label className={label}>Where<input value={gym} onChange={e => touch(setGym)(e.target.value)} className={input} /></label>
          <label className={label}>Date<input type="date" value={date} onChange={e => touch(setDate)(e.target.value)} className={input} /></label>
          <label className={label}>Rosters due<input type="date" value={deadline} onChange={e => touch(setDeadline)(e.target.value)} className={input} /></label>
          <label className={label}>Mats
            <select value={mats} onChange={e => touch(setMats)(Number(e.target.value))} className={input}>{Array.from({ length: 12 }, (_, i) => i + 1).map(n => <option key={n}>{n}</option>)}</select>
          </label>
          <label className={label}>Rest between a kid&apos;s matches
            <select value={rest} onChange={e => touch(setRest)(Number(e.target.value))} className={input}>{[5, 10, 15, 20].map(n => <option key={n} value={n}>{n} minutes</option>)}</select>
          </label>
        </div>
        <div className="flex flex-wrap gap-x-10 gap-y-3 text-sm">
          <div>
            <span className={label}>Who can enter?</span>
            <div className="mt-1 flex gap-4">
              <label className="flex items-center gap-1.5"><input type="radio" checked={entry === 'invite'} onChange={() => touch(setEntry)('invite')} />Teams I invite</label>
              <label className="flex items-center gap-1.5"><input type="radio" checked={entry === 'open'} onChange={() => touch(setEntry)('open')} />Any team with the link</label>
            </div>
          </div>
          <div>
            <span className={label}>A kid on a roster with no birth date?</span>
            <div className="mt-1 flex gap-4">
              <label className="flex items-center gap-1.5"><input type="radio" checked={noBirth === 'guess'} onChange={() => touch(setNoBirth)('guess')} />Place them by grade, marked to check</label>
              <label className="flex items-center gap-1.5"><input type="radio" checked={noBirth === 'hold'} onChange={() => touch(setNoBirth)('hold')} />Hold them until a birth date is in</label>
            </div>
          </div>
          <div>
            <span className={label}>Do you want to keep team scores?</span>
            <div className="mt-1 flex gap-4">
              <label className="flex items-center gap-1.5"><input type="radio" checked={teamScores === true} onChange={() => touch(setTeamScores)(true)} />Yes, name a team champion</label>
              <label className="flex items-center gap-1.5"><input type="radio" checked={teamScores === false} onChange={() => touch(setTeamScores)(false)} />No, individual results only</label>
            </div>
          </div>
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <h2 className="text-lg font-bold text-slate-900">Divisions</h2>
          <div className="inline-flex border border-slate-300 text-xs font-semibold">
            <button onClick={() => { setSaved(false); pickPreset('ages') }} className={`px-3 py-1 ${preset === 'ages' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-50'}`}>By age (6U – 14U)</button>
            <button onClick={() => { setSaved(false); pickPreset('grades') }} className={`border-l border-slate-300 px-3 py-1 ${preset === 'grades' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-50'}`}>By grade (K-2 – 7-8)</button>
          </div>
          <span className="text-xs text-slate-500">{settings ? 'Picking a preset starts the divisions over.' : 'A preset fills everything in. Change anything below, including how long the periods are.'}</span>
        </div>
        <div className="overflow-x-auto border border-black">
          <table className="w-full text-[13px]">
            <thead><tr className="bg-slate-900 text-white">
              <th className={th}>Division</th><th className={th}>Who</th><th className={th}>Novice / open</th><th className={th}>Weights</th><th className={th}>Format</th><th className={th}>Kids per pool</th><th className={th}>Period length</th><th className={th} />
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
                  {/* the director picks (Kyle 2026-12-12: "let them choose upon creation - default to those") */}
                  <td className={td}><select value={d.period} onChange={e => set(d.id, { period: Number(e.target.value) })} className={sel}>{[30, 45, 60, 90, 120].map(n => <option key={n} value={n}>3 periods of {mmss(n)}</option>)}</select></td>
                  <td className={`${td} text-right`}><button onClick={() => { setSaved(false); setDivs(x => x.filter(y => y.id !== d.id)) }} aria-label={`Remove ${d.name}`} className="text-slate-400 hover:text-red-600">×</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button onClick={() => { setSaved(false); add() }} className="border border-slate-300 bg-white px-3 py-1 text-sm hover:bg-slate-50">+ Add a division</button>
      </section>

      {/* what the director has set, in plain words */}
      <section className="max-w-3xl border border-slate-200 bg-slate-50 p-3 text-sm">
        <p className="font-semibold text-slate-900">{name || 'Your tournament'}</p>
        <p className="text-slate-600">{new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })} · {gym} · {mats} mat{mats === 1 ? '' : 's'} · {entry === 'invite' ? 'invited teams only' : 'open to any team with the link'}</p>
        <p className="mt-1 text-slate-600">{count} division{count === 1 ? '' : 's'}: {divs.map(d => `${d.name}${d.who === 'Mixed' ? '' : ` ${d.who}`}${d.split ? ' (novice + open)' : ''}`).join(', ') || 'none yet'}. {rest} minutes of rest between a kid&apos;s matches. {teamScores == null ? '' : teamScores ? 'Team scores kept.' : 'No team scores.'}</p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          {settings ? (
            <>
              <button onClick={() => setSaved(true)} className="bg-slate-900 px-4 py-1.5 font-semibold text-white">Save changes</button>
              {saved && <span className="text-sm text-green-700">Saved (in the mock, nothing is kept).</span>}
            </>
          ) : (
            <>
              <button disabled={teamScores == null || !divs.length} onClick={() => { setCreated(true); setPage('rosters') }} className="bg-slate-900 px-4 py-1.5 font-semibold text-white disabled:opacity-40">Create tournament</button>
              {teamScores == null && <span className="text-xs text-amber-700">Answer the team scores question first.</span>}
              <span className="text-xs text-slate-500">You can change all of this later in Settings.</span>
            </>
          )}
        </div>
      </section>
      </>}
    </div>
  )
}
