'use client'
// Youth tournament mock, step 7: parents (the #1 complaint in the research: paying to find out when your own kid
// wrestles). A free page, no account: type a name, see the kid's next match (which mat, how soon), today's results and
// the pool. Follow more than one kid. Plus the gym screen: every mat's on the mat / on deck / in the hole for a TV or
// projector. Both read the same line as step 5 (a made-up day, part-way through). Only name, team and division show:
// never a birth date or weight. Nothing is saved. docs/plans/youth_tournament_software.md
import { useEffect, useMemo, useReducer, useState } from 'react'
import type { FieldKid } from './TournamentGroups'
import { reduce, start, type MatDivision } from './TournamentMats'

type Sim = ReturnType<typeof start>
type Bout = Sim['bouts'][number]
const forward = (s: Sim, minutes: number) => { for (let i = 0; i < minutes * 12; i++) s = reduce(s, { t: 'tick', secs: 5 }); return s }
const avg = (s: Sim) => (s.took.length ? s.took.reduce((a, b) => a + b, 0) / s.took.length : 240)

/** where a kid stands right now: the next match (and how soon), what's done, the record */
export function kidStatus(s: Sim, id: number) {
  const mine = s.bouts.filter(b => (b.a === id || b.b === id) && b.status !== 'skip')
  const done = mine.filter(b => b.status === 'done')
  const wins = done.filter(b => b.winner === id).length
  const next = mine.find(b => b.status !== 'done' && !(b.ifNeeded && b.status === 'wait'))
  let where = '', tone: 'now' | 'soon' | 'later' | 'none' = 'none', mat: number | null = null
  if (next?.status === 'on') { where = 'On the mat now'; tone = 'now'; mat = next.mat ?? null }
  else if (next?.status === 'queued') {
    const m = s.mats[next.mat ?? 0], k = m.slots.indexOf(next.id) - (m.startedAt != null ? 1 : 0)
    where = k <= 0 ? 'On deck: head to the mat' : 'In the hole: get ready'; tone = 'soon'; mat = next.mat ?? null
  } else if (next) {
    const ahead = s.bouts.filter(b => b.status === 'wait' && !b.ifNeeded && b.id < next.id).length
    const open = Math.max(1, s.mats.filter(m => !m.paused).length)
    const mins = Math.max(5, Math.round(((ahead + open * 2) * avg(s)) / open / 60 / 5) * 5)
    where = `Not called yet · about ${mins} minutes`; tone = 'later'
  }
  return { mine, done, wins, losses: done.length - wins, next, where, tone, mat }
}

export function Parents({ field, divisions, actual, out, mats, rest, name }: { field: FieldKid[]; divisions: MatDivision[]; actual: Record<number, number>; out: Set<number>; mats: number; rest: number; name: string }) {
  // the day, 25 minutes in
  const snap = useMemo(() => forward(start(field, divisions, actual, out, mats, rest), 25), [field, divisions, actual, out, mats, rest])
  const [s, act] = useReducer((x: Sim, a: { minutes: number } | { sim: Sim }) => ('sim' in a ? a.sim : forward(x, a.minutes)), snap)
  useEffect(() => { act({ sim: snap }) }, [snap])
  const kid = useMemo(() => new Map(field.map(k => [k.id, k])), [field])
  const inIt = useMemo(() => { const ids = new Set(s.bouts.flatMap(b => [b.a, b.b])); return field.filter(k => ids.has(k.id)) }, [s.bouts, field])
  const [view, setView] = useState<'phone' | 'gym'>('phone')
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<number | null>(null)
  const [follow, setFollow] = useState<number[]>([])
  const hits = q.trim().length >= 2 ? inIt.filter(k => k.name.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 8) : []
  const byId = new Map(s.bouts.map(b => [b.id, b]))
  const other = (b: Bout, id: number) => kid.get(b.a === id ? b.b : b.a)?.name
  const toneCls = { now: 'bg-green-700 text-white', soon: 'bg-amber-400 text-slate-900', later: 'bg-slate-100 text-slate-800', none: 'bg-slate-100 text-slate-500' }
  const clock = `${Math.floor(s.now / 3600) + 9}:${String(Math.floor((s.now % 3600) / 60)).padStart(2, '0')}`
  const total = s.bouts.filter(b => b.status !== 'skip' && !(b.ifNeeded && b.status === 'wait')).length, doneN = s.bouts.filter(b => b.status === 'done').length

  const card = (id: number) => {
    const k = kid.get(id)!, st = kidStatus(s, id)
    const pool = st.mine[0]?.pool ?? ''
    const mates = [...new Set(s.bouts.filter(b => b.pool === pool).flatMap(b => [b.a, b.b]))].map(x => ({ x, ...kidStatus(s, x) })).sort((a, b) => b.wins - a.wins || a.losses - b.losses)
    return (
      <div>
        <button onClick={() => setOpen(null)} className="px-3 pt-2 text-xs text-slate-500 underline">← Back</button>
        <div className="flex items-start gap-2 px-3 py-2">
          <div className="flex-1"><p className="text-lg font-bold leading-tight">{k.name}</p><p className="text-xs text-slate-500">{k.team} · {pool}</p></div>
          <button onClick={() => setFollow(f => (f.includes(id) ? f.filter(x => x !== id) : [...f, id]))} className={`border px-2 py-1 text-xs font-semibold ${follow.includes(id) ? 'border-amber-400 bg-amber-50 text-amber-800' : 'border-slate-300'}`}>{follow.includes(id) ? '★ Following' : '☆ Follow'}</button>
        </div>
        <div className={`mx-3 px-3 py-2.5 ${toneCls[st.tone]}`}>
          {st.next ? <>
            <p className="text-[10px] font-bold uppercase tracking-wide opacity-80">Next match</p>
            <p className="text-base font-bold">{st.mat != null ? `Mat ${st.mat + 1} · ` : ''}{st.where}</p>
            <p className="text-sm">Match {st.next.id} vs {other(st.next, id)}</p>
          </> : <p className="text-sm font-semibold">Done for the day · {st.wins}-{st.losses}</p>}
        </div>
        <div className="px-3 pt-3">
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Today · {st.wins}-{st.losses}</p>
          {st.mine.map(b => (
            <p key={b.id} className="flex gap-2 border-b border-slate-100 py-1 text-sm">
              <span className="w-7 tabular-nums text-slate-400">{b.id}</span>
              <span className="flex-1">vs {other(b, id)}</span>
              {b.status === 'done' ? <span className={b.winner === id ? 'font-semibold text-green-700' : 'text-slate-500'}>{b.winner === id ? 'Won' : 'Lost'} · {b.how}</span> : <span className="text-slate-400">{b.ifNeeded ? 'if needed' : 'to come'}</span>}
            </p>
          ))}
        </div>
        <div className="px-3 py-3">
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{pool}</p>
          {mates.map((m, i) => <p key={m.x} className={`flex gap-2 border-b border-slate-100 py-1 text-sm ${m.x === id ? 'font-semibold' : ''}`}><span className="w-4 text-slate-400">{i + 1}</span><span className="flex-1">{kid.get(m.x)?.name}</span><span className="tabular-nums">{m.wins}-{m.losses}</span></p>)}
        </div>
      </div>
    )
  }
  const line = (id: number) => { const k = kid.get(id)!, st = kidStatus(s, id); return (
    <button key={id} onClick={() => { setOpen(id); setQ('') }} className="flex w-full items-center gap-2 border-b border-slate-100 px-3 py-2 text-left">
      <span className="flex-1"><b className="text-sm">{k.name}</b><span className="block text-xs text-slate-500">{k.team} · {k.division}</span></span>
      <span className={`px-2 py-0.5 text-[11px] font-semibold ${toneCls[st.tone]}`}>{st.next ? (st.mat != null ? `Mat ${st.mat + 1} · ${st.tone === 'now' ? 'now' : 'soon'}` : 'later') : 'done'}</span>
    </button>
  ) }

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-bold text-slate-900">7. Parents</h2>
      <p className="max-w-3xl text-sm text-slate-600">Free, with no account and no app: a parent opens the tournament&apos;s link, types their kid&apos;s name and sees where to be and when. The gym screen is the same information for a TV or projector.</p>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <div className="inline-flex border border-slate-300 text-xs font-semibold">
          <button onClick={() => setView('phone')} className={`px-3 py-1 ${view === 'phone' ? 'bg-slate-900 text-white' : 'text-slate-700'}`}>A parent&apos;s phone</button>
          <button onClick={() => setView('gym')} className={`border-l border-slate-300 px-3 py-1 ${view === 'gym' ? 'bg-slate-900 text-white' : 'text-slate-700'}`}>The gym screen</button>
        </div>
        <span className="text-slate-500">It&apos;s {clock} · {doneN} of {total} matches done</span>
        <button onClick={() => act({ minutes: 5 })} className="border border-slate-300 bg-white px-3 py-1 text-xs">Move the day ahead 5 minutes (mock)</button>
        <button onClick={() => act({ sim: snap })} className="text-xs text-slate-500 underline">Start over</button>
      </div>

      {view === 'phone' ? (
        <div className="flex flex-wrap items-start gap-8">
          <div className="w-[340px] shrink-0 overflow-hidden rounded-[28px] border-[10px] border-slate-900 bg-white shadow-lg">
            <div className="bg-slate-900 px-3 py-1.5 text-xs text-white"><b>{name || 'Youth tournament'}</b></div>
            <div className="min-h-[560px]">
              {open != null ? card(open) : (
                <>
                  <div className="p-3">
                    <input value={q} onChange={e => setQ(e.target.value)} placeholder="Find a wrestler by name" className="w-full border-2 border-slate-300 px-3 py-2 text-base" />
                    {q.trim().length >= 2 && !hits.length && <p className="pt-2 text-sm text-slate-500">Nobody by that name. Check the spelling, or ask the head table.</p>}
                  </div>
                  {hits.map(k => line(k.id))}
                  {!q && follow.length > 0 && <><p className="px-3 pt-1 text-[10px] font-bold uppercase tracking-wide text-slate-500">Following</p>{follow.map(line)}</>}
                  {!q && !follow.length && <p className="px-3 text-xs text-slate-400">Try &quot;{inIt[3]?.name.split(' ')[0]}&quot; or &quot;{inIt[20]?.name.split(' ')[1]}&quot;. Follow a kid to keep them on this page.</p>}
                </>
              )}
            </div>
          </div>
          <div className="max-w-sm space-y-2 text-xs text-slate-500">
            <p className="text-sm font-semibold text-slate-700">What a parent sees</p>
            <p><b className="text-green-700">Green</b>: on the mat now. <b className="text-amber-600">Amber</b>: on deck or in the hole, with the mat number. Grey: not called yet, with a rough wait.</p>
            <p>The wait is an estimate (how many matches are ahead, how fast the mats are moving) and says &quot;about&quot;. The mat number only shows once the match is actually called, so nobody walks to the wrong mat.</p>
            <p>Only the kid&apos;s name, team and division are shown. No birth date, no weight. Following is kept on the phone, not in an account.</p>
            <p>In the real thing the page updates by itself, and a parent could turn on an alert for &quot;in the hole&quot;.</p>
          </div>
        </div>
      ) : (
        <div className="bg-slate-950 p-4 text-white">
          <div className="mb-3 flex items-baseline justify-between"><b className="text-xl">{name || 'Youth tournament'}</b><span className="text-slate-400">{clock} · {doneN} of {total} matches done</span></div>
          <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${Math.min(mats, 4)}, minmax(0, 1fr))` }}>
            {s.mats.map((m, i) => {
              const ids = m.slots.map(id => byId.get(id)!), on = m.startedAt != null ? ids[0] : null, wait = ids.slice(on ? 1 : 0)
              const cell = (label: string, b: Bout | null | undefined, cls: string) => (
                <div className={`px-3 py-2 ${cls}`}>
                  <p className="text-[10px] font-bold uppercase tracking-widest opacity-70">{label}{b ? ` · ${b.id}` : ''}</p>
                  {b ? <p className="text-base font-semibold leading-tight">{kid.get(b.a)?.name}<br />{kid.get(b.b)?.name}</p> : <p className="text-base opacity-40">—</p>}
                </div>
              )
              return (
                <div key={i} className="border border-slate-700">
                  <p className="bg-slate-800 px-3 py-1 text-center text-lg font-bold">Mat {i + 1}{m.paused ? ' · paused' : ''}</p>
                  {cell('On the mat', on, 'bg-green-800')}{cell('On deck', wait[0], 'bg-amber-500 text-slate-950')}{cell('In the hole', wait[1], 'bg-slate-900')}
                </div>
              )
            })}
          </div>
          <p className="mt-3 text-center text-sm text-slate-400">Find your wrestler on your phone: matwhizzer.com/t/{(name || 'tournament').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}</p>
        </div>
      )}
    </div>
  )
}
