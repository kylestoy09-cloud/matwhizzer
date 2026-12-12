'use client'
// Coach area → Schedule (Kyle 2026-12-11: "add event's which automatically puts in on calendar. next time other school
// logs on - they can dispute it, otherwise it's live"). The season's events; add a dual, a tri / quad, or join a
// tournament; take off an event you added; confirm or dispute one another school put on your schedule.
import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { PublicLink } from './CoachContext'

type Ev = { id: string; kind: string; date: string; dateEnd: string | null; time: string | null; label: string; addedByUs: boolean; addedBy: string | null; check: { action: string; status: string } | null }
type School = { id: number; name: string }
const input = 'border border-slate-300 bg-white px-2 py-1 text-sm'
const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
const KIND: Record<string, string> = { dual: 'Dual', tri: 'Tri', quad: 'Quad', tournament: 'Tournament', dual_tournament: 'Dual tournament', jamboree: 'Jamboree' }

function TeamPick({ schools, value, onChange, placeholder }: { schools: School[]; value: string; onChange: (v: string) => void; placeholder: string }) {
  return (<>
    <input list="coach-schools" value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} className={`${input} w-64`} />
    <datalist id="coach-schools">{schools.map(s => <option key={s.id} value={s.name} />)}</datalist>
  </>)
}

export function CoachSchedule({ schoolId, program, side }: { schoolId: number; program: 'M' | 'F'; side: string }) {
  const router = useRouter()
  const q = `school=${schoolId}&program=${program}`
  const [season, setSeason] = useState('')
  const [events, setEvents] = useState<Ev[]>([])
  const [schools, setSchools] = useState<School[]>([])
  const [tours, setTours] = useState<{ id: string; name: string; date: string }[]>([])
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [mode, setMode] = useState<'dual' | 'multi' | 'tournament' | null>(null)
  const [date, setDate] = useState(''); const [time, setTime] = useState('')
  const [opp, setOpp] = useState(''); const [where, setWhere] = useState('home')
  const [teams, setTeams] = useState(['', '', '']); const [host, setHost] = useState('me')
  const [tour, setTour] = useState('')
  const [notListed, setNotListed] = useState(false); const [tourName, setTourName] = useState('')
  const [dispute, setDispute] = useState<string | null>(null); const [note, setNote] = useState('')

  const load = useCallback(() => fetch(`/api/coach/schedule?${q}`, { cache: 'no-store' }).then(r => r.json()).then(d => {
    if (d.error) { setMsg({ ok: false, text: d.error }); return }
    setSeason(d.season.label); setEvents(d.events); setSchools(d.schools); setTours(d.tournaments)
  }), [q])
  useEffect(() => { load() }, [load])
  const call = async (method: string, body: object) => {
    const r = await fetch('/api/coach/schedule', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ school: schoolId, program, ...body }) })
    const d = await r.json().catch(() => ({}))
    if (!r.ok) { setMsg({ ok: false, text: d.error ?? 'Something went wrong' }); return null }
    return d
  }
  const done = (text: string) => { setMsg({ ok: true, text }); setMode(null); setDate(''); setTime(''); setOpp(''); setTeams(['', '', '']); setHost('me'); setTour(''); setNotListed(false); setTourName(''); load(); router.refresh() }
  const idOf = (name: string) => schools.find(s => s.name.toLowerCase() === name.trim().toLowerCase())?.id ?? null

  const addDual = async () => {
    const id = idOf(opp)
    if (await call('POST', { action: 'add', kind: 'dual', date, time, where, ...(id ? { opponent: id } : { opponent_name: opp }) })) done('Added. It’s on the schedule now.')
  }
  const addMulti = async () => {
    const named = teams.map(t => t.trim()).filter(Boolean)
    const ids = named.map(idOf)
    const hostId = host === 'me' ? schoolId : host === 'none' ? null : ids[Number(host)]
    if (await call('POST', { action: 'add', kind: 'multi', date, time, teams: ids.filter((x): x is number => x != null), others: named.filter((_, i) => ids[i] == null), host: hostId })) done('Added. It’s on the schedule now.')
  }

  const toCheck = events.filter(e => e.addedBy && !e.check)
  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex items-baseline gap-3">
        <h1 className="text-xl font-bold">Schedule</h1><span className="text-sm text-slate-500">{season}</span>
        <PublicLink href={`/${side}/schools/${schoolId}?tab=schedule`} className="text-sm text-blue-700 underline">See your public schedule</PublicLink>
      </div>
      {msg && <div className={`border px-3 py-2 text-sm ${msg.ok ? 'border-green-200 bg-green-50 text-green-800' : 'border-red-200 bg-red-50 text-red-700'}`}>{msg.text}</div>}

      {toCheck.length > 0 && (
        <section className="border border-amber-300 bg-amber-50 p-4">
          <h2 className="font-semibold">Added by other schools: is this right?</h2>
          <div className="mt-2 divide-y divide-amber-200">
            {toCheck.map(e => (
              <div key={e.id} className="py-2 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <b className="w-28">{day(e.date)}</b><span>{e.label}</span><span className="text-xs text-slate-500">added by {e.addedBy}</span>
                  <span className="ml-auto flex gap-2">
                    <button onClick={async () => { if (await call('POST', { action: 'confirm', event_id: e.id })) { load(); router.refresh() } }} className="border border-green-600 bg-white px-3 py-0.5 text-green-700">It&apos;s right</button>
                    <button onClick={() => { setDispute(dispute === e.id ? null : e.id); setNote('') }} className="border border-red-500 bg-white px-3 py-0.5 text-red-600">Something&apos;s wrong</button>
                  </span>
                </div>
                {dispute === e.id && (
                  <div className="mt-2 space-y-2">
                    <textarea value={note} onChange={x => setNote(x.target.value)} rows={2} placeholder="What's wrong? The date, the time, home or away, it isn't happening…" className={`${input} w-full`} />
                    <button disabled={note.trim().length < 10} onClick={async () => { if (await call('POST', { action: 'dispute', event_id: e.id, note })) { setDispute(null); setMsg({ ok: true, text: 'Sent to Mat Whizzer. We’ll sort it out with both schools.' }); load(); router.refresh() } }}
                      className="bg-red-600 px-4 py-1 text-sm font-semibold text-white disabled:opacity-40">Send to Mat Whizzer</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <button onClick={() => setMode(mode === 'dual' ? null : 'dual')} className="bg-black px-3 py-1.5 text-sm font-semibold text-white">+ Dual</button>
          <button onClick={() => setMode(mode === 'multi' ? null : 'multi')} className="bg-black px-3 py-1.5 text-sm font-semibold text-white">+ Tri / Quad</button>
          <button onClick={() => setMode(mode === 'tournament' ? null : 'tournament')} className="bg-black px-3 py-1.5 text-sm font-semibold text-white">+ Tournament</button>
        </div>
        {mode && (
          <div className="space-y-2 border border-slate-200 bg-white p-4 text-sm">
            {mode !== 'tournament' && (
              <div className="flex flex-wrap gap-2">
                <input type="date" value={date} onChange={e => setDate(e.target.value)} className={input} />
                <input value={time} onChange={e => setTime(e.target.value)} placeholder="Time (6:00 PM)" className={`${input} w-32`} />
              </div>
            )}
            {mode === 'dual' && (<>
              <div className="flex flex-wrap items-center gap-2">
                <TeamPick schools={schools} value={opp} onChange={setOpp} placeholder="Other team" />
                {opp.trim() && !idOf(opp) && <span className="text-xs text-amber-700">Not one of our schools: it&apos;s added by name (out of state)</span>}
              </div>
              <div className="flex gap-4">
                {[['home', 'Home'], ['away', 'Away'], ['neutral', 'Neutral site']].map(([v, l]) => <label key={v} className="flex items-center gap-1"><input type="radio" checked={where === v} onChange={() => setWhere(v)} />{l}</label>)}
              </div>
              <button disabled={!date || !opp.trim()} onClick={addDual} className="bg-blue-600 px-4 py-1.5 font-semibold text-white disabled:opacity-40">Put it on the schedule</button>
            </>)}
            {mode === 'multi' && (<>
              <p className="text-xs text-slate-500">The other teams (you&apos;re in it already). Two for a tri, three for a quad.</p>
              {teams.map((t, i) => <div key={i}><TeamPick schools={schools} value={t} onChange={v => setTeams(ts => ts.map((x, j) => j === i ? v : x))} placeholder={`Team ${i + 1}${i === 2 ? ' (a quad)' : ''}`} /></div>)}
              <label className="flex items-center gap-2">Host
                <select value={host} onChange={e => setHost(e.target.value)} className={input}>
                  <option value="me">Us</option>
                  {teams.map((t, i) => t.trim() && idOf(t) ? <option key={i} value={String(i)}>{t}</option> : null)}
                  <option value="none">Neutral site</option>
                </select>
              </label>
              <button disabled={!date || teams.filter(t => t.trim()).length < 2} onClick={addMulti} className="bg-blue-600 px-4 py-1.5 font-semibold text-white disabled:opacity-40">Put it on the schedule</button>
            </>)}
            {mode === 'tournament' && (<>
              {!notListed && (
                <select value={tour} onChange={e => setTour(e.target.value)} className={`${input} w-full`}>
                  <option value="">Pick the tournament</option>
                  {tours.map(t => <option key={t.id} value={t.id}>{day(t.date)} · {t.name}</option>)}
                </select>
              )}
              <label className="flex items-center gap-2"><input type="checkbox" checked={notListed} onChange={e => { setNotListed(e.target.checked); setTour('') }} />Not listed</label>
              {notListed ? (<>
                <input value={tourName} onChange={e => setTourName(e.target.value)} placeholder="Tournament name" className={`${input} w-full`} />
                <p className="text-xs text-slate-500">We&apos;ll add it. Once it&apos;s in the list, pick it and press &ldquo;We&apos;re going&rdquo;.</p>
                <button disabled={tourName.trim().length < 3} onClick={async () => { if (await call('POST', { action: 'ask_tournament', name: tourName })) done('Sent to Mat Whizzer. We’ll add it to the list.') }} className="bg-blue-600 px-4 py-1.5 font-semibold text-white disabled:opacity-40">Send to Mat Whizzer</button>
              </>) : (
                <button disabled={!tour} onClick={async () => { if (await call('POST', { action: 'join', event_id: tour })) done('You’re in it. It’s on your schedule now.') }} className="bg-blue-600 px-4 py-1.5 font-semibold text-white disabled:opacity-40">We&apos;re going</button>
              )}
            </>)}
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-1 font-semibold">This season ({events.length})</h2>
        {events.length === 0 ? <p className="text-sm text-slate-400">Nothing yet.</p> : (
          // on a phone: the date and time on one line, the event under it (Kyle 2026-12-11: tables wider than the phone)
          <table className="block w-full border border-slate-200 bg-white text-sm sm:table">
            <tbody className="block divide-y divide-slate-100 sm:table-row-group">
              {events.map(e => (
                <tr key={e.id} className="flex flex-wrap items-baseline gap-x-2 px-3 py-1.5 sm:table-row sm:p-0">
                  <td className="whitespace-nowrap font-semibold sm:table-cell sm:px-3 sm:py-1 sm:font-normal">{day(e.date)}{e.dateEnd && e.dateEnd !== e.date ? ` – ${day(e.dateEnd)}` : ''}</td>
                  <td className="whitespace-nowrap text-slate-500 sm:table-cell sm:px-3 sm:py-1">{e.time ?? ''}</td>
                  <td className="order-1 basis-full sm:order-none sm:table-cell sm:basis-auto sm:px-3 sm:py-1"><span className="mr-2 text-xs text-slate-400">{KIND[e.kind] ?? e.kind}</span>{e.label}</td>
                  <td className="ml-auto text-right text-xs sm:table-cell sm:px-3 sm:py-1">
                    {e.addedByUs ? <button onClick={async () => { if (confirm('Take this off your schedule?') && await call('DELETE', { event_id: e.id })) { setMsg({ ok: true, text: 'Taken off.' }); load() } }} className="text-slate-400 hover:text-red-600">Take off</button>
                      : e.check?.action === 'dispute' ? <span className="text-red-600">{e.check.status === 'open' ? 'You disputed it' : 'Settled'}</span>
                      : e.check?.action === 'confirm' ? <span className="text-green-700">Confirmed</span> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  )
}
