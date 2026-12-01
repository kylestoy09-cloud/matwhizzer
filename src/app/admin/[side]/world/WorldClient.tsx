'use client'
// World stage — Men's Freestyle (Kyle 2026-11-30), modeled on College (../college/CollegeClient.tsx): Progress — every
// event by year (Olympics, Worlds, Non-Olympic Worlds), red until reviewed, green after; Review — US reps who might be
// NJSIAA wrestlers, with each candidate; Matched — the ones tied to our wrestlers (automatic = certain, or confirmed),
// with undo; Championships — what's loaded, and loading a new reps file. API: /api/admin/world (src/lib/world/world.ts).
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useAdminGender } from '@/components/admin/AdminGenderContext'

type Cand = { wrestler_id: string; name: string; schools: string; hs: string; gap: string; why: string }
type Row = { id: number; event: string; year: number; location: string | null; weight: string; name: string; finish: string | null; place: number | null; wrestler_id: string | null; wrestler: string | null; match_status: string; note: string | null; candidates: Cand[] }
type Ev = { id: number; event: string; year: number; location: string | null; source: string | null; imported_at: string; reviewed_at: string | null; reviewed_by: string | null; reps: number; medals: number; bouts: number; auto: number; confirmed: number; review: number; not_ours: number }
const EVENTS = ['Olympics', 'Worlds', 'Non-Olympic Worlds']
const th = 'px-2 py-1 text-left text-[11px] font-semibold uppercase text-slate-500 whitespace-nowrap'
const medal = (p: number | null) => (p === 1 ? 'bg-amber-300' : p === 2 ? 'bg-slate-300' : p === 3 ? 'bg-orange-300' : '')

export function WorldClient() {
  const { gender } = useAdminGender()
  const [tab, setTab] = useState<'progress' | 'review' | 'matched' | 'events'>('progress')
  const [events, setEvents] = useState<Ev[]>([])
  const [rows, setRows] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState<number | null>(null)

  const load = useCallback(async () => {
    if (gender !== 'M') return
    setLoading(true)
    try {
      const d = await (await fetch(`/api/admin/world?view=${tab === 'events' || tab === 'progress' ? 'events' : tab}`)).json()
      if (d.error) { setMsg({ ok: false, text: d.error }); setEvents([]); setRows([]); return }
      if (tab === 'events' || tab === 'progress') setEvents(d.events); else setRows(d.rows)
    } finally { setLoading(false) }
  }, [tab, gender])
  useEffect(() => { load() }, [load])

  async function act(id: number, action: 'accept' | 'not_ours' | 'undo', wrestler_id?: string) {
    setBusy(id)
    try {
      const d = await (await fetch('/api/admin/world', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, action, wrestler_id }) })).json()
      if (d.error) { setMsg({ ok: false, text: d.error }); return }
      setMsg({ ok: true, text: action === 'undo' ? 'Back to review.' : `Saved${d.changed > 1 ? ` (and the same name in ${d.changed - 1} other year${d.changed > 2 ? 's' : ''})` : ''}.` })
      load()
    } finally { setBusy(null) }
  }

  if (gender === 'F') return <p className="text-sm text-slate-500">Women&apos;s freestyle isn&apos;t set up yet. This tool is Men&apos;s Freestyle on the boys side.</p>
  return (
    <div>
      <div className="mb-4 flex border-b border-slate-200">
        {([['progress', 'Progress'], ['review', 'Review'], ['matched', 'Matched'], ['events', 'Championships']] as const).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`-mb-px border-b-2 px-4 py-2 text-xs font-semibold ${tab === k ? 'border-slate-900 text-slate-900' : 'border-transparent text-slate-400 hover:text-slate-700'}`}>{l}</button>
        ))}
      </div>
      {msg && <p className={`mb-3 text-sm ${msg.ok ? 'text-emerald-700' : 'text-red-700'}`}>{msg.text}</p>}
      {loading && <p className="text-sm text-slate-400">Loading…</p>}

      {tab === 'progress' && !loading && <Progress events={events} onChanged={load} setMsg={setMsg} />}

      {tab === 'review' && !loading && (rows.length === 0 ? <p className="text-sm text-slate-400">Nothing waiting.</p> : (
        <div className="space-y-2">
          <p className="text-xs text-slate-500">{rows.length} US reps might be NJSIAA wrestlers. Your call on one carries to the same name in his other years.</p>
          {groupByName(rows).map(g => <ReviewCard key={g[0].id} reps={g} busy={busy === g[0].id} onAct={(a, w) => act(g[0].id, a, w)} />)}
        </div>
      ))}

      {tab === 'matched' && !loading && (rows.length === 0 ? <p className="text-sm text-slate-400">No matches yet.</p> : (
        <div className="overflow-x-auto border border-slate-200">
          <table className="min-w-full text-sm">
            <thead className="border-b border-slate-200 bg-slate-50"><tr>{['Year', 'Event', 'Wt', 'Rep', 'Finish', 'Our wrestler', 'How', ''].map(h => <th key={h} className={th}>{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map(r => (
                <tr key={r.id}>
                  <td className="px-2 py-1 tabular-nums">{r.year}</td><td className="px-2 py-1 text-xs text-slate-500">{r.event}</td><td className="px-2 py-1 whitespace-nowrap">{r.weight}</td>
                  <td className="px-2 py-1">{r.name}</td>
                  <td className="px-2 py-1 whitespace-nowrap"><span className={`px-1 ${medal(r.place)}`}>{r.finish}</span></td>
                  <td className="px-2 py-1">{r.wrestler_id && <Link href={`/wrestler/${r.wrestler_id}`} target="_blank" className="hover:underline">{r.wrestler}</Link>}</td>
                  <td className="px-2 py-1 text-xs text-slate-500">{r.match_status === 'auto' ? 'automatic' : 'confirmed'}</td>
                  <td className="px-2 py-1 text-right"><button onClick={() => act(r.id, 'undo')} className="text-xs text-slate-500 underline hover:text-red-700">Undo</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}

      {tab === 'events' && !loading && <Championships events={events} onSaved={load} setMsg={setMsg} />}
    </div>
  )
}

function groupByName(rows: Row[]) {
  const m = new Map<string, Row[]>()
  for (const r of rows) m.set(r.name, [...(m.get(r.name) ?? []), r])
  return [...m.values()]
}

function ReviewCard({ reps, onAct, busy }: { reps: Row[]; onAct: (a: 'accept' | 'not_ours', w?: string) => void; busy: boolean }) {
  const r = reps[0]
  const cands = [...new Map(reps.flatMap(x => x.candidates).map(c => [c.wrestler_id, c])).values()]
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<{ id: string; display_name: string }[]>([])
  async function find(v: string) {
    setQ(v)
    if (v.trim().length < 3) { setHits([]); return }
    const d = await (await fetch(`/api/admin/search-wrestlers?gender=M&q=${encodeURIComponent(v.trim())}`)).json()
    setHits(d.wrestlers ?? [])
  }
  return (
    <div className={`border border-slate-200 bg-white p-3 ${busy ? 'pointer-events-none opacity-50' : ''}`}>
      <div className="flex flex-wrap items-baseline gap-x-3">
        <span className="font-semibold text-slate-900">{r.name}</span>
        <span className="text-xs text-slate-500">{reps.map(x => `${x.year} ${x.event} ${x.weight}${x.finish ? ` · ${x.finish}` : ''}`).join(' | ')}</span>
      </div>
      <ul className="mt-2 space-y-1">
        {cands.map(c => (
          <li key={c.wrestler_id} className="flex flex-wrap items-center gap-2 text-sm">
            <button onClick={() => onAct('accept', c.wrestler_id)} className="bg-slate-900 px-2 py-0.5 text-xs font-semibold text-white hover:bg-slate-700">This is him</button>
            <Link href={`/wrestler/${c.wrestler_id}`} target="_blank" className="font-medium hover:underline">{c.name}</Link>
            <span className="text-xs text-slate-500">{c.schools} · {c.hs} · {c.gap} · {c.why}</span>
          </li>
        ))}
      </ul>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input value={q} onChange={e => find(e.target.value)} placeholder="Someone else: search our wrestlers" className="w-64 border border-slate-300 px-2 py-1 text-xs" />
        <button onClick={() => onAct('not_ours')} className="border border-slate-300 px-2 py-0.5 text-xs text-slate-600 hover:bg-slate-50">Not an NJSIAA wrestler</button>
      </div>
      {hits.length > 0 && (
        <ul className="mt-1 space-y-0.5">
          {hits.slice(0, 8).map(h => <li key={h.id}><button onClick={() => onAct('accept', h.id)} className="text-xs text-slate-700 hover:underline">→ {h.display_name}</button></li>)}
        </ul>
      )}
    </div>
  )
}

function Progress({ events, onChanged, setMsg }: { events: Ev[]; onChanged: () => void; setMsg: (m: { ok: boolean; text: string }) => void }) {
  const [pick, setPick] = useState<Ev | null>(null)
  const [busy, setBusy] = useState(false)
  if (!events.length) return <p className="text-sm text-slate-400">Nothing loaded yet: load the reps file on Championships.</p>
  const years = [...new Set(events.map(e => e.year))].sort((a, b) => b - a)
  const byKey = new Map(events.map(e => [`${e.event}|${e.year}`, e]))
  async function setReviewed(e: Ev, reviewed: boolean) {
    setBusy(true)
    try {
      const d = await (await fetch('/api/admin/world', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'event_reviewed', event_id: e.id, reviewed }) })).json()
      if (d.error) { setMsg({ ok: false, text: d.error }); return }
      setMsg({ ok: true, text: `${e.year} ${e.event}: ${reviewed ? 'reviewed' : 'back to not reviewed'}.` }); setPick(null); onChanged()
    } finally { setBusy(false) }
  }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
        <span><span className="mr-1 inline-block h-3 w-3 border border-red-200 bg-red-100 align-middle" />not reviewed</span>
        <span><span className="mr-1 inline-block h-3 w-3 border border-green-200 bg-green-100 align-middle" />reviewed</span>
        <span>R reps · M medals · B bouts researched · NJ = NJSIAA wrestlers matched. Click a year for its numbers and the Reviewed switch.</span>
      </div>
      <div className="overflow-x-auto">
        <table className="text-xs">
          <thead><tr><th className={th}>Event</th>{years.map(y => <th key={y} className="px-1 py-1 text-[10px] font-semibold text-slate-500 tabular-nums">{y}</th>)}</tr></thead>
          <tbody>
            {EVENTS.map(ev => (
              <tr key={ev}>
                <td className="whitespace-nowrap px-2 py-1 font-medium text-slate-700">{ev}</td>
                {years.map(y => {
                  const e = byKey.get(`${ev}|${y}`)
                  if (!e) return <td key={y} className="border border-white bg-slate-50" />
                  const nj = e.auto + e.confirmed
                  return (
                    <td key={y} onClick={() => setPick(e)} title={`${y} ${ev}: ${e.reps} reps, ${e.medals} medals, ${nj} NJSIAA, ${e.review} waiting`}
                      className={`cursor-pointer border border-white px-1 py-0.5 text-center tabular-nums ${e.reviewed_at ? 'bg-green-100 text-green-900' : 'bg-red-100 text-red-900'} ${pick?.id === e.id ? 'ring-2 ring-slate-900' : ''}`}>
                      {nj ? <b>NJ{nj}</b> : e.reps}{e.review ? '?' : ''}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pick && (
        <div className="border border-slate-200 bg-white p-3 text-sm">
          <div className="font-semibold">{pick.year} {pick.event}{pick.location ? ` · ${pick.location}` : ''}</div>
          <p className="mt-1 text-xs text-slate-600">R {pick.reps} · M {pick.medals} · B {pick.bouts} · NJSIAA: {pick.auto} automatic, {pick.confirmed} confirmed · {pick.review} waiting · {pick.not_ours} not ours</p>
          <p className="mt-1 text-xs text-slate-500">{pick.reviewed_at ? `Reviewed by ${pick.reviewed_by} ${pick.reviewed_at.slice(0, 10)}` : 'Not reviewed'}</p>
          <button disabled={busy} onClick={() => setReviewed(pick, !pick.reviewed_at)} className="mt-2 bg-slate-900 px-3 py-1 text-xs font-semibold text-white disabled:opacity-40">{pick.reviewed_at ? 'Back to not reviewed' : 'Mark reviewed'}</button>
        </div>
      )}
    </div>
  )
}

function Championships({ events, onSaved, setMsg }: { events: Ev[]; onSaved: () => void; setMsg: (m: { ok: boolean; text: string }) => void }) {
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  async function upload() {
    if (!file) return
    setBusy(true)
    try {
      const d = await (await fetch('/api/admin/world', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'import', csv: await file.text(), file: file.name }) })).json()
      if (d.error) { setMsg({ ok: false, text: d.error }); return }
      setMsg({ ok: true, text: `Loaded ${d.entries} reps in ${d.events} events: ${d.auto} matched automatically, ${d.review} to review, ${d.kept} kept your earlier decision.` })
      setFile(null); onSaved()
    } finally { setBusy(false) }
  }
  return (
    <div className="space-y-4">
      <div className="border border-slate-200 bg-white p-3">
        <div className="text-sm font-semibold">Load a reps file</div>
        <p className="mt-1 text-xs text-slate-500">CSV with Year, Event (Olympics / Worlds / Non-Olympic Worlds), Location, Style, Weight_Class, Representative, Finish, Notes — one row per US rep. Each new year&apos;s team goes in the same way; loading a year again keeps your decisions and the bouts.</p>
        <div className="mt-2 flex items-center gap-2">
          <input type="file" accept=".csv,text/csv" onChange={e => setFile(e.target.files?.[0] ?? null)} className="text-xs" />
          <button disabled={!file || busy} onClick={upload} className="bg-slate-900 px-3 py-1 text-xs font-semibold text-white disabled:opacity-40">{busy ? 'Loading…' : 'Load'}</button>
        </div>
      </div>
      {events.length > 0 && (
        <table className="min-w-full border border-slate-200 text-sm">
          <thead className="border-b border-slate-200 bg-slate-50"><tr>{['Year', 'Event', 'Location', 'Reps', 'Medals', 'NJSIAA', 'Waiting', 'Bouts', 'Reviewed'].map(h => <th key={h} className={th}>{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-100">
            {events.map(e => (
              <tr key={e.id}>
                <td className="px-2 py-1 tabular-nums">{e.year}</td><td className="px-2 py-1">{e.event}</td><td className="px-2 py-1 text-xs text-slate-500">{e.location}</td>
                <td className="px-2 py-1 tabular-nums">{e.reps}</td><td className="px-2 py-1 tabular-nums">{e.medals}</td><td className="px-2 py-1 tabular-nums font-semibold">{e.auto + e.confirmed || ''}</td>
                <td className="px-2 py-1 tabular-nums text-red-700">{e.review || ''}</td><td className="px-2 py-1 tabular-nums">{e.bouts || ''}</td>
                <td className="px-2 py-1 text-xs">{e.reviewed_at ? '✓' : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
