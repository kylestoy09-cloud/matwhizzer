'use client'
// Schedule Import (preseason step 4 and the in-season rounds). Rules: src/lib/trackIntake/scheduleReview.ts.
import { useEffect, useMemo, useState } from 'react'
import { rtfToText } from '@/lib/hubFiles'
import { readTrackSchedules } from '@/lib/trackIntake/schedules'
import type { Side } from '@/lib/trackIntake/teamReview'

type Ev = {
  id: string; kind: string; name: string; date_start: string; date_end: string | null; meet_time: string | null
  host_school_id: number | null; home_school_id: number | null; teams: number[]; teamNames: (string | null)[]; other_teams: string[]
  homeName: string | null; hostName: string | null; out_of_state: boolean; tournament_id: string | null; aliases: string[]
  status: 'ready' | 'review' | 'held' | 'pushed' | 'hidden'; reason: string | null; changed_round: number | null; first_round?: number
  listings: { school: string | null; raw: string; level: string | null }[]
  check?: ('listed' | 'missing' | 'not_in' | 'oos')[]
  venue_status?: 'confirmed' | 'assumed' | 'unknown'; venue_note?: string | null; venue_set_by?: string | null
  matchups?: { id: string; a: string | null; b: string | null; status: 'scheduled' | 'wrestled' | 'didnt_happen'; dual_meet_id: string | null }[]   // per team: its own schedule lists it / doesn't / isn't loaded yet
}
type Tracker = { schoolId: number; name: string; district: number | null; schedule: { round: number; lines: number; at: string } | null; roster: { round: number; listed: number } | null; events: number }
type Data = { season?: { label: string }; events?: Ev[]; unknown?: { name: string; count: number }[]; tracker?: Tracker[]; schools?: { id: number; name: string }[]; migrationPending?: boolean; error?: string }
type Tab = 'label' | 'check' | 'venues' | 'names' | 'ready' | 'pushed' | 'held' | 'hidden' | 'tournaments' | 'schools'

const fmt = (d: string) => { const [y, m, dd] = d.split('-'); return `${Number(m)}/${Number(dd)}/${y.slice(2)}` }
const KIND: Record<string, string> = { dual: 'Dual', tri: 'Tri', quad: 'Quad', tournament: 'Tournament', dual_tournament: 'Dual tournament', jamboree: 'Jamboree', jv: 'JV' }

export function ScheduleIntakeClient({ side }: { side: Side }) {
  const [data, setData] = useState<Data | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('label')
  const [kindFilter, setKindFilter] = useState<'all' | 'dual' | 'multi' | 'tournament'>('all')

  useEffect(() => { fetch(`/api/admin/schedule-intake?side=${side}`).then(r => r.json()).then(setData) }, [side])
  const post = async (body: Record<string, unknown>, label: string) => {
    setBusy(label); setMsg(null)
    try {
      const r = await fetch('/api/admin/schedule-intake', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ side, ...body }) })
      const d = await r.json().catch(() => ({ error: `The server didn’t finish (${r.status}). Reload the page to see what was saved.` }))
      if (d.error) { setMsg(d.error); return null }
      setData(prev => ({ ...prev, ...d }))
      return d
    } finally { setBusy(null) }
  }
  const read = async (text: string) => {
    const schedules = readTrackSchedules(rtfToText(text))
    if (!schedules.length) { setMsg('No schedules found. Save Track’s team schedule pages (each starting “<School> Schedule”) as RTF, or copy them.'); return }
    setMsg(`Sorting ${schedules.length} schedules (${schedules.reduce((n, s) => n + s.listings.length, 0)} lines)…`)
    const d = await post({ action: 'load', schedules }, 'load')
    if (d) setMsg(`Loaded ${schedules.length - d.unmatched.length} schedules: ${d.added} new lines, ${d.seen} already here.${d.unmatched.length ? ` Not loaded (match them in the School Data Review first): ${d.unmatched.map((u: { team: string }) => u.team).join(', ')}.` : ''}`)
  }

  const events = useMemo(() => data?.events ?? [], [data])
  const by = (s: Ev['status']) => events.filter(e => e.status === s)
  const kindOk = (e: Ev) => kindFilter === 'all' || (kindFilter === 'dual' ? e.kind === 'dual' : kindFilter === 'multi' ? e.kind === 'tri' || e.kind === 'quad' : ['tournament', 'dual_tournament', 'jamboree'].includes(e.kind))
  const tournaments = events.filter(e => ['tournament', 'dual_tournament', 'jamboree'].includes(e.kind))
  // the review in two steps (see the tabs): an event with a name we couldn't place or no host needs labeling first
  const needsLabel = (e: Ev) => e.other_teams.some(o => !/^(tbd|tba)$/i.test(o)) || /Host unknown|Host: the schedules disagree/.test(e.reason ?? '')

  if (!data) return <p className="text-sm text-slate-500">Loading…</p>
  if (data.migrationPending) return <div className="border-l-4 border-amber-500 bg-amber-50 p-3 text-sm text-amber-900">Run <code>docs/migrations/20261128_schedule_intake.sql</code> in the Supabase SQL editor first.</div>
  const tabs: [Tab, string][] = [
    ['label', `1 · Label teams · ${by('review').filter(needsLabel).length}`], ['check', `2 · Check · ${by('review').filter(e => !needsLabel(e)).length}`], ['venues', `Venues · ${events.filter(e => (e.kind === 'tri' || e.kind === 'quad') && e.status !== 'hidden' && e.venue_status !== 'confirmed').length} to confirm`], ['names', `Names · ${data.unknown?.length ?? 0}`], ['ready', `Ready · ${by('ready').length}`],
    ['pushed', `Master schedule · ${by('pushed').length}`], ['held', `Held · ${by('held').length}`], ['hidden', `Not needed · ${by('hidden').length}`],
    ['tournaments', `Tournaments · ${tournaments.length}`], ['schools', `Schools · ${data.tracker?.length ?? 0}`],
  ]
  const list = (s: Ev['status']) => by(s).filter(kindOk)
  // the review in two steps (Kyle 2026-11-30: "first label the teams in it and then you check those teams to see if they
  // have it"): 1 · an event with a name we couldn't place or no host — say who's in it; 2 · the rest — check the teams
  const labelList = list('review').filter(needsLabel), checkList = list('review').filter(e => !needsLabel(e))

  return (
    <div className="space-y-4 text-sm">
      <div className="border border-slate-300 bg-white p-3">
        <h2 className="mb-1 font-semibold text-slate-900">Track’s {data.season?.label} schedules</h2>
        <p className="mb-2 text-xs text-slate-500">Every school’s schedule page, one after another. Each round adds what’s new and sorts everything again: a dual waiting on the other school’s schedule, or a quad missing teams, fills in when those schedules come in. Nothing pushed is ever taken off; a change to it comes back here.</p>
        <label className={`inline-block cursor-pointer border border-slate-400 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 ${busy ? 'pointer-events-none opacity-50' : ''}`}>
          {busy === 'load' ? 'Sorting…' : 'Choose the schedule file (.rtf or .txt)'}
          <input type="file" accept=".rtf,.txt,text/plain,application/rtf" className="hidden" onChange={async e => { const f = e.target.files?.[0]; if (f) await read(await f.text()); e.target.value = '' }} />
        </label>
        {msg && <p className="mt-2 border-l-4 border-sky-500 bg-sky-50 px-2 py-1 text-xs text-sky-900">{msg}</p>}
      </div>

      <div className="flex flex-wrap items-center gap-1">
        {tabs.map(([k, l]) => <button key={k} onClick={() => setTab(k)} className={`border px-2 py-1 text-xs ${tab === k ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700'}`}>{l}</button>)}
        {['label', 'check', 'ready', 'pushed', 'held', 'hidden'].includes(tab) && (
          <select value={kindFilter} onChange={e => setKindFilter(e.target.value as typeof kindFilter)} className="ml-auto border border-slate-300 px-1 py-1 text-xs">
            <option value="all">All kinds</option><option value="dual">Duals</option><option value="multi">Tris &amp; quads</option><option value="tournament">Tournaments</option>
          </select>
        )}
      </div>

      {tab === 'label' && (
        <div className="space-y-2">
          <p className="text-xs text-slate-600">Step 1 · Say who’s in it. For each name we couldn’t place, pick the school (saved for every event and later round) or mark it not a team; for a tri / quad with no host, pick the host. Each event then re-checks itself and moves to Ready or Step 2.</p>
          {labelList.map(e => <EventCard key={e.id} e={e} busy={!!busy} post={post} schools={data.schools ?? []} />)}
          {labelList.length === 0 && <p className="text-xs text-slate-500">Nothing to label.</p>}
        </div>
      )}
      {tab === 'check' && (
        <div className="space-y-2">
          <p className="text-xs text-slate-600">Step 2 · Check the teams. Each team shows whether its own schedule lists the event: <span className="text-emerald-700">✓ lists it</span> · <span className="text-red-700">✗ its schedule doesn’t</span> · <span className="text-slate-500">… schedule not in yet</span>. Fix the date or home if they disagree, Push it if you know it’s on, or Hold it for the next round.</p>
          {checkList.map(e => <EventCard key={e.id} e={e} busy={!!busy} post={post} schools={data.schools ?? []} />)}
          {checkList.length === 0 && <p className="text-xs text-slate-500">Nothing to check.</p>}
        </div>
      )}
      {tab === 'venues' && <Venues events={events} schools={data.schools ?? []} busy={!!busy} post={post} />}
      {tab === 'names' && <Names unknown={data.unknown ?? []} schools={data.schools ?? []} busy={!!busy} post={post} />}
      {tab === 'ready' && (
        <div className="space-y-2">
          {by('ready').length > 0 && (
            <div className="flex items-center gap-3 border-l-4 border-emerald-500 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
              <span><b>{by('ready').length}</b> events settled: both schools agree, or the tournament is on our list.</span>
              <button disabled={!!busy} onClick={() => post({ action: 'push-ready' }, 'push')} className="ml-auto bg-emerald-700 px-3 py-1 font-semibold text-white disabled:opacity-50">{busy === 'push' ? 'Pushing…' : `Push all ${by('ready').length} to the master schedule`}</button>
            </div>
          )}
          <EventTable rows={list('ready')} busy={!!busy} post={post} />
        </div>
      )}
      {tab === 'pushed' && <EventTable rows={list('pushed')} busy={!!busy} post={post} />}
      {tab === 'held' && <EventTable rows={list('held')} busy={!!busy} post={post} />}
      {tab === 'hidden' && <EventTable rows={list('hidden')} busy={!!busy} post={post} />}
      {tab === 'tournaments' && (
        <table className="w-full border border-slate-200 bg-white text-xs">
          <thead><tr className="bg-slate-50 text-left"><th className="px-3 py-1">Date</th><th className="px-3 py-1">Tournament</th><th className="px-3 py-1">Kind</th><th className="px-3 py-1">In our tournaments</th><th className="px-3 py-1 text-right">Teams</th><th className="px-3 py-1">Status</th></tr></thead>
          <tbody>{tournaments.map(e => (
            <tr key={e.id} className="border-t border-slate-100 align-top">
              <td className="px-3 py-1 whitespace-nowrap">{fmt(e.date_start)}{e.date_end ? `–${fmt(e.date_end)}` : ''}</td>
              <td className="px-3 py-1">{e.name}{e.out_of_state && <span className="ml-1 text-slate-400">(out of state)</span>}{e.aliases.length > 1 && <div className="text-[10px] text-slate-400">also: {e.aliases.filter(a => a !== e.name).join(' · ')}</div>}</td>
              <td className="px-3 py-1">{KIND[e.kind]}</td>
              <td className="px-3 py-1">{e.tournament_id ? <span className="text-emerald-700">yes</span> : <span className="text-red-700">{/last season/.test(e.reason ?? '') ? 'last season’s: not set up' : 'no'}</span>}</td>
              <td className="px-3 py-1 text-right" title={e.teamNames.join(', ')}>{e.teams.length}</td>
              <td className="px-3 py-1">{e.status}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
      {tab === 'schools' && <Schools rows={data.tracker ?? []} />}
    </div>
  )
}

function Actions({ e, busy, post }: { e: Ev; busy: boolean; post: (b: Record<string, unknown>, l: string) => Promise<unknown> }) {
  const go = (status: string, extra: Record<string, unknown> = {}) => post({ action: 'decide', id: e.id, status, ...extra }, 'decide')
  return (
    <span className="flex flex-wrap gap-1">
      {e.status !== 'pushed' && <button disabled={busy} onClick={() => go('pushed')} className="bg-slate-900 px-2 py-0.5 font-semibold text-white disabled:opacity-50">Push</button>}
      {e.status !== 'held' && <button disabled={busy} onClick={() => go('held')} className="border border-slate-400 px-2 py-0.5 hover:bg-slate-50">Hold</button>}
      {e.status !== 'hidden' && <button disabled={busy} onClick={() => go('hidden')} className="border border-slate-300 px-2 py-0.5 text-slate-500 hover:bg-slate-50">Not needed</button>}
      {e.status !== 'review' && <button disabled={busy} onClick={() => go('review')} className="px-1 text-slate-400 underline">back to review</button>}
    </span>
  )
}

function EventCard({ e, busy, post, schools }: { e: Ev; busy: boolean; post: (b: Record<string, unknown>, l: string) => Promise<unknown>; schools: { id: number; name: string }[] }) {
  const [name, setName] = useState(e.name)
  const dates = [...new Set((e.reason?.match(/\d{4}-\d\d-\d\d/g) ?? []))]
  const multi = e.kind === 'tri' || e.kind === 'quad'
  return (
    <div className="border border-slate-300 bg-white p-3 text-xs">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <span className="text-slate-500">{fmt(e.date_start)}{e.meet_time ? ` · ${e.meet_time}` : ''}</span>
        <b className="text-slate-900">{e.name}</b>
        <span className="border border-slate-300 px-1 text-[10px] text-slate-600">{KIND[e.kind]}</span>
        {e.changed_round && <span className="text-amber-700">changed in round {e.changed_round}</span>}
        {(e.first_round ?? 1) > 1 && <span className="border border-sky-300 bg-sky-50 px-1 text-[10px] font-semibold text-sky-800">new in round {e.first_round}</span>}
      </div>
      <p className="mt-1 text-red-700">{e.reason}</p>
      {/* each team: does its own schedule list it (the Check step) */}
      <div className="mt-1 flex flex-wrap items-center gap-1 text-slate-600">
        <span>Teams:</span>
        {e.teams.map((t, i) => {
          const c = e.check?.[i]
          return <span key={t} title={c === 'listed' ? 'its schedule lists it' : c === 'missing' ? 'its schedule doesn’t list it' : c === 'oos' ? 'out of state: linked to its profile (no schedule of ours)' : 'its schedule isn’t in yet'}
            className={`border px-1.5 py-0.5 ${c === 'listed' ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : c === 'missing' ? 'border-red-300 bg-red-50 text-red-800' : c === 'oos' ? 'border-sky-300 bg-sky-50 text-sky-800' : 'border-slate-300 bg-slate-50 text-slate-500'}`}>
            {c === 'listed' ? '✓' : c === 'missing' ? '✗' : c === 'oos' ? 'OOS' : '…'} {e.teamNames[i]}{e.home_school_id === t ? ' (home)' : ''}</span>
        })}
        {e.teams.length === 0 && <span>—</span>}
      </div>
      {/* names we couldn't place (the Label step): which school, or not a team */}
      {e.other_teams.filter(o => !/^(tbd|tba)$/i.test(o)).map(o => (
        <div key={o} className="mt-1 flex flex-wrap items-center gap-1.5">
          <span className="border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-amber-900">“{o}”</span>
          <span className="text-slate-500">is</span>
          <select defaultValue="" disabled={busy} onChange={ev => { const id = Number(ev.target.value); if (id) post({ action: 'name', name: o, schoolId: id }, 'name') }} className="border border-sky-600 px-1 py-0.5 text-sky-900">
            <option value="">pick the school…</option>
            {schools.map(sc => <option key={sc.id} value={sc.id}>{sc.name}</option>)}
          </select>
          <button disabled={busy} onClick={() => post({ action: 'name', name: o, ignore: true }, 'name')} className="border border-slate-300 px-1.5 py-0.5 text-slate-500 hover:bg-slate-50">not a team</button>
          <span className="text-[11px] text-slate-400">an out-of-state team: leave it, Push the event</span>
        </div>
      ))}
      <ul className="mt-1 text-[11px] text-slate-500">{e.listings.map((l, i) => <li key={i}>{l.school}: “{l.raw}”{l.level ? '' : <span className="text-amber-700"> (no level)</span>}</li>)}</ul>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {e.kind === 'dual' && dates.length > 1 && dates.map(d => <button key={d} disabled={busy} onClick={() => post({ action: 'decide', id: e.id, status: 'ready', date: d }, 'decide')} className="border border-sky-600 px-2 py-0.5 text-sky-900 hover:bg-sky-50">It’s on {fmt(d)}</button>)}
        {e.kind === 'dual' && /Home team|home/i.test(e.reason ?? '') && e.teams.map((t, i) => <button key={t} disabled={busy} onClick={() => post({ action: 'decide', id: e.id, status: 'ready', homeId: t }, 'decide')} className="border border-sky-600 px-2 py-0.5 text-sky-900 hover:bg-sky-50">At {e.teamNames[i]}</button>)}
        {multi && e.teams.length > 0 && (
          <select defaultValue="" disabled={busy} onChange={async ev => { const id = Number(ev.target.value); if (id && await post({ action: 'group', id: e.id, hostId: id, venueStatus: 'confirmed' }, 'group')) post({ action: 'decide', id: e.id, status: 'ready' }, 'decide') }} className="border border-sky-600 px-1 py-0.5 text-sky-900">
            <option value="">Host is…</option>{e.teams.map((t, i) => <option key={t} value={t}>{e.teamNames[i]}</option>)}
          </select>
        )}
        {multi && <span className="flex items-center gap-1"><input value={name} onChange={ev => setName(ev.target.value)} className="w-48 border border-slate-300 px-1 py-0.5" />{name !== e.name && <button disabled={busy} onClick={() => post({ action: 'decide', id: e.id, status: 'review', name }, 'decide')} className="underline">rename</button>}</span>}
        <span className="ml-auto"><Actions e={e} busy={busy} post={post} /></span>
      </div>
    </div>
  )
}

function EventTable({ rows, busy, post }: { rows: Ev[]; busy: boolean; post: (b: Record<string, unknown>, l: string) => Promise<unknown> }) {
  if (!rows.length) return <p className="text-xs text-slate-500">None.</p>
  return (
    <table className="w-full border border-slate-200 bg-white text-xs">
      <thead><tr className="bg-slate-50 text-left"><th className="px-3 py-1">Date</th><th className="px-3 py-1">Event</th><th className="px-3 py-1">Kind</th><th className="px-3 py-1">Teams</th><th className="px-3 py-1"></th></tr></thead>
      <tbody>{rows.map(e => (
        <tr key={e.id} className="border-t border-slate-100 align-top">
          <td className="px-3 py-1 whitespace-nowrap">{fmt(e.date_start)}</td>
          <td className="px-3 py-1">{e.name}
            {(e.first_round ?? 1) > 1 && <span className="ml-1 border border-sky-300 bg-sky-50 px-1 text-[10px] font-semibold text-sky-800">new in round {e.first_round}</span>}
            {e.changed_round && <span className="ml-1 text-[10px] text-amber-700">changed in round {e.changed_round}</span>}
            {e.reason && <div className="text-[10px] text-slate-400">{e.reason}</div>}</td>
          <td className="px-3 py-1">{KIND[e.kind]}</td>
          <td className="px-3 py-1 text-slate-600" title={e.teamNames.join(', ')}>{e.kind === 'dual' || e.kind === 'tri' || e.kind === 'quad' ? e.teamNames.join(', ') : `${e.teams.length} teams`}</td>
          <td className="px-3 py-1 text-right"><Actions e={e} busy={busy} post={post} /></td>
        </tr>
      ))}</tbody>
    </table>
  )
}

function Names({ unknown, schools, busy, post }: { unknown: { name: string; count: number }[]; schools: { id: number; name: string }[]; busy: boolean; post: (b: Record<string, unknown>, l: string) => Promise<unknown> }) {
  const [q, setQ] = useState<Record<string, string>>({})
  if (!unknown.length) return <p className="text-xs text-slate-500">Every school name in the schedules is placed.</p>
  return (
    <div className="space-y-1 text-xs">
      <p className="text-[11px] text-slate-500">Names the schedules use that aren’t one of our schools by any name we know (nicknames like “Pt. Beach”, “AC”, misspellings, out-of-state teams). Pick the school once: it’s saved as that school’s name and every event using it is sorted again. Leave out-of-state teams as they are.</p>
      {unknown.map(u => {
        const term = (q[u.name] ?? '').toLowerCase()
        const hits = term.length >= 2 ? schools.filter(s => s.name.toLowerCase().includes(term)).slice(0, 6) : []
        return (
          <div key={u.name} className="flex flex-wrap items-center gap-2 border border-slate-200 bg-white px-2 py-1">
            <b className="w-56">{u.name}</b><span className="w-16 text-slate-400">{u.count} event{u.count === 1 ? '' : 's'}</span>
            <input value={q[u.name] ?? ''} onChange={e => setQ(s => ({ ...s, [u.name]: e.target.value }))} placeholder="which school?" className="w-44 border border-slate-300 px-1 py-0.5" />
            {hits.map(h => <button key={h.id} disabled={busy} onClick={() => post({ action: 'name', name: u.name, schoolId: h.id }, 'name')} className="border border-sky-600 px-1.5 py-0.5 text-sky-900 hover:bg-sky-50">{h.name}</button>)}
          </div>
        )
      })}
    </div>
  )
}

function Schools({ rows }: { rows: Tracker[] }) {
  // every school on the NJSIAA district list must end up with a roster and a schedule (Kyle 2026-11-28)
  const district = rows.filter(r => r.district != null)
  const gaps = district.filter(r => !r.roster || !r.schedule)
  const [view, setView] = useState<'district' | 'follow' | 'all'>(gaps.length ? 'district' : 'all')
  const shown = view === 'district' ? gaps : view === 'follow' ? rows.filter(r => !r.schedule || r.events < 15 || !r.roster) : rows
  return (
    <div className="space-y-2">
      <p className={`border-l-4 px-3 py-1.5 text-xs ${gaps.length ? 'border-red-500 bg-red-50 text-red-900' : 'border-emerald-500 bg-emerald-50 text-emerald-900'}`}>
        <b>{district.length - gaps.length} of {district.length}</b> district schools have both a roster and a schedule.{gaps.length ? ` ${gaps.filter(r => !r.roster).length} without a roster, ${gaps.filter(r => !r.schedule).length} without a schedule.` : ' Every district school is in.'}
      </p>
      <div className="flex gap-1 text-xs">
        {([['district', `District schools missing data · ${gaps.length}`], ['follow', 'To follow up (no schedule, no roster, or fewer than 15 events)'], ['all', `All · ${rows.length}`]] as const).map(([k, l]) => (
          <button key={k} onClick={() => setView(k)} className={`border px-2 py-0.5 ${view === k ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white'}`}>{l}</button>
        ))}
      </div>
      <table className="w-full border border-slate-200 bg-white text-xs">
        <thead><tr className="bg-slate-50 text-left"><th className="px-3 py-1">School</th><th className="px-3 py-1">District</th><th className="px-3 py-1">Roster</th><th className="px-3 py-1">Schedule</th><th className="px-3 py-1 text-right">Events</th></tr></thead>
        <tbody>{shown.map(r => (
          <tr key={r.schoolId} className="border-t border-slate-100">
            <td className="px-3 py-1">{r.name}</td>
            <td className="px-3 py-1 text-slate-500">{r.district ?? '—'}</td>
            <td className={`px-3 py-1 ${r.roster ? '' : 'text-red-700'}`}>{r.roster ? `round ${r.roster.round} · ${r.roster.listed}` : 'none yet'}</td>
            <td className={`px-3 py-1 ${r.schedule ? '' : 'text-red-700'}`}>{r.schedule ? `round ${r.schedule.round} · ${r.schedule.lines} lines` : 'none yet'}</td>
            <td className={`px-3 py-1 text-right ${r.events < 15 ? 'font-semibold text-red-700' : ''}`}>{r.events}{r.events < 15 && r.schedule ? ' · follow up' : ''}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  )
}

// Venues (Kyle 2026-12-01: "a quick way to scan a day, and change the venue of that multi team event"): a day's tris and
// quads — venue (a team or TBD) and how sure (confirmed / assumed / unknown), the teams (fix any time), and on results day
// each matchup: wrestled ✓, or no result → "didn't happen" takes it off the schedule.
function Venues({ events, schools, busy, post }: { events: Ev[]; schools: { id: number; name: string }[]; busy: boolean; post: (b: Record<string, unknown>, l: string) => Promise<unknown> }) {
  const multis = events.filter(e => (e.kind === 'tri' || e.kind === 'quad') && e.status !== 'hidden')
  const days = [...new Set(multis.map(e => e.date_start))].sort()
  const today = new Date().toISOString().slice(0, 10)
  const [day, setDay] = useState(days.find(d => d >= today) ?? days[0] ?? '')
  const [onlyOpen, setOnlyOpen] = useState(false)
  const [res, setRes] = useState<string | null>(null)
  const rows = multis.filter(e => e.date_start === day && (!onlyOpen || e.venue_status !== 'confirmed'))
  const open = (d: string) => multis.filter(e => e.date_start === d && e.venue_status !== 'confirmed').length
  const VS: Record<string, string> = { confirmed: 'border-emerald-300 bg-emerald-50 text-emerald-800', assumed: 'border-amber-300 bg-amber-50 text-amber-900', unknown: 'border-red-300 bg-red-50 text-red-800' }
  return (
    <div className="space-y-2 text-xs">
      <p className="text-slate-600">Every tri and quad by day. Set the venue (or leave TBD — it’s still on the schedule) and how sure you are; a later schedule that disagrees with a venue you set is flagged, never applied. Fix the teams any time. On results day, matchups with a result turn ✓; the rest get “didn’t happen”.</p>
      <div className="flex flex-wrap items-center gap-2">
        <select value={day} onChange={ev => { setDay(ev.target.value); setRes(null) }} className="border border-slate-300 px-1 py-0.5">
          {days.map(d => <option key={d} value={d}>{fmt(d)} · {multis.filter(e => e.date_start === d).length} events{open(d) ? ` · ${open(d)} to confirm` : ''}</option>)}
        </select>
        <button disabled={busy || !day} onClick={() => setDay(days[days.indexOf(day) - 1] ?? day)} className="border border-slate-300 px-1.5">◀</button>
        <button disabled={busy || !day} onClick={() => setDay(days[days.indexOf(day) + 1] ?? day)} className="border border-slate-300 px-1.5">▶</button>
        <label className="flex items-center gap-1"><input type="checkbox" checked={onlyOpen} onChange={ev => setOnlyOpen(ev.target.checked)} /> only TBD / assumed</label>
        <button disabled={busy || !day} onClick={async () => { const d = await post({ action: 'reconcile', date: day }, 'reconcile') as { reconcile?: { wrestled: number; noResult: number; outside: number } } | null; if (d?.reconcile) setRes(`${d.reconcile.wrestled} matchups matched to results · ${d.reconcile.noResult} with no result${d.reconcile.outside ? ` · ${d.reconcile.outside} results with a team outside its group` : ''}`) }}
          className="ml-auto border border-slate-900 px-2 py-0.5 font-semibold">Check this day’s results</button>
      </div>
      {res && <p className="text-emerald-800">{res}</p>}
      {rows.map(e => {
        const ms = e.matchups ?? []
        return (
          <div key={e.id} className="border border-slate-300 bg-white p-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="border border-slate-300 px-1 text-[10px]">{KIND[e.kind]}</span>
              <b className="text-slate-900">{e.name}</b>
              <span className="text-slate-400">{e.meet_time ?? ''} · {e.status}</span>
              <span className="ml-auto flex items-center gap-1">
                venue
                <select value={e.host_school_id ?? ''} disabled={busy} onChange={ev => post({ action: 'group', id: e.id, hostId: ev.target.value ? Number(ev.target.value) : null, venueStatus: ev.target.value ? (e.venue_status === 'assumed' ? 'assumed' : 'confirmed') : 'unknown' }, 'group')} className="border border-slate-300 px-1 py-0.5">
                  <option value="">TBD</option>
                  {e.teams.map((t, i) => <option key={t} value={t}>{e.teamNames[i]}</option>)}
                </select>
                <select value={e.venue_status ?? 'unknown'} disabled={busy || e.host_school_id == null} onChange={ev => post({ action: 'group', id: e.id, venueStatus: ev.target.value }, 'group')} className={`border px-1 py-0.5 ${VS[e.venue_status ?? 'unknown']}`}>
                  <option value="confirmed">confirmed</option><option value="assumed">assumed</option><option value="unknown">unknown</option>
                </select>
              </span>
            </div>
            {e.venue_note && <p className="mt-1 text-amber-800">⚑ {e.venue_note}</p>}
            <div className="mt-1 flex flex-wrap items-center gap-1">
              {e.teams.map((t, i) => (
                <span key={t} className="border border-slate-300 bg-slate-50 px-1.5 py-0.5">{e.teamNames[i]}{e.host_school_id === t ? ' (venue)' : ''}
                  <button disabled={busy || e.teams.length <= 2} title="not in this event" onClick={() => post({ action: 'group', id: e.id, teams: e.teams.filter(x => x !== t) }, 'group')} className="ml-1 text-slate-400 hover:text-red-700">×</button></span>
              ))}
              {e.other_teams.map(o => <span key={o} className="border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-amber-900">“{o}”</span>)}
              <select defaultValue="" disabled={busy} onChange={ev => { const id = Number(ev.target.value); if (id) post({ action: 'group', id: e.id, teams: [...e.teams, id] }, 'group') }} className="border border-slate-300 px-1 py-0.5 text-slate-600">
                <option value="">+ add a team…</option>
                {schools.filter(sc => !e.teams.includes(sc.id)).map(sc => <option key={sc.id} value={sc.id}>{sc.name}</option>)}
              </select>
            </div>
            {ms.length > 0 && (
              <div className="mt-1 flex flex-wrap gap-1">
                {ms.map(m => (
                  <span key={m.id} className={`border px-1.5 py-0.5 ${m.status === 'wrestled' ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : m.status === 'didnt_happen' ? 'border-slate-200 text-slate-400 line-through' : 'border-slate-200 text-slate-600'}`}>
                    {m.status === 'wrestled' ? '✓ ' : ''}{m.a} vs {m.b}
                    {m.status === 'scheduled' && day <= today && <button disabled={busy} onClick={() => post({ action: 'matchup', id: m.id, status: 'didnt_happen' }, 'matchup')} className="ml-1 text-red-700 underline">didn’t happen</button>}
                    {m.status === 'didnt_happen' && <button disabled={busy} onClick={() => post({ action: 'matchup', id: m.id, status: 'scheduled' }, 'matchup')} className="ml-1 text-slate-500 underline no-underline">put back</button>}
                  </span>
                ))}
              </div>
            )}
          </div>
        )
      })}
      {rows.length === 0 && <p className="text-slate-500">Nothing on this day.</p>}
    </div>
  )
}
