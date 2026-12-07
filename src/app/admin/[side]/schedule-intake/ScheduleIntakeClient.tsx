'use client'
// Schedule Import (preseason step 4 and the in-season rounds). Rules: src/lib/trackIntake/scheduleReview.ts.
import { useEffect, useMemo, useState } from 'react'
import { rtfToText } from '@/lib/hubFiles'
import { readTrackSchedules, parseTrackDualList, masterListToSchedules, parseTrackEventList } from '@/lib/trackIntake/schedules'
import { US_STATES } from '@/lib/usStates'
import type { Side } from '@/lib/trackIntake/teamReview'

type Ev = {
  id: string; kind: string; name: string; date_start: string; date_end: string | null; meet_time: string | null
  host_school_id: number | null; home_school_id: number | null; teams: number[]; teamNames: (string | null)[]; other_teams: string[]
  homeName: string | null; hostName: string | null; out_of_state: boolean; tournament_id: string | null; aliases: string[]
  status: 'ready' | 'review' | 'held' | 'pushed' | 'hidden'; reason: string | null; changed_round: number | null; first_round?: number
  listings: { id: string; schoolId: number; school: string | null; raw: string; level: string | null; time: string | null; round: number; pinned: boolean }[]
  title?: string | null; title_set_by?: string | null; kind_set_by?: string | null; teams_set_by?: string | null
  maybeSame?: { id: string; kind: string; name: string; title: string | null; status: string; teamNames: (string | null)[]; sharedName: boolean }[]
  check?: ('listed' | 'missing' | 'not_in' | 'oos')[]
  venue_status?: 'confirmed' | 'assumed' | 'unknown'; venue_note?: string | null; venue_set_by?: string | null
  matchups?: { id: string; a: string | null; b: string | null; status: 'scheduled' | 'wrestled' | 'didnt_happen'; dual_meet_id: string | null }[]   // per team: its own schedule lists it / doesn't / isn't loaded yet
  jamboree_id?: string | null
  hubLink?: HubRec | null                                  // the Tournament Hub record it is
  hubSuggest?: (HubRec & { link: 'current' | 'prior' })[]  // the Hub's best guesses, when not linked
}
type HubRec = { id: string; name: string; start: string | null; kind: 'tournament' | 'dual_tournament' | 'jamboree'; priorId: string | null }
type Hub = { current: HubRec[]; prior: HubRec[] }
type Tracker = { schoolId: number; name: string; district: number | null; schedule: { round: number; lines: number; at: string } | null; roster: { round: number; listed: number } | null; events: number }
type School = { id: number; name: string }
type Data = { season?: { label: string }; events?: Ev[]; unknown?: { name: string; count: number }[]; tracker?: Tracker[]; schools?: School[]; oosSchools?: School[]; hub?: Hub; migrationPending?: boolean; error?: string }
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
    setBusy(label)
    // every change that re-sorts the whole schedule says so while it works (Kyle 2026-12-06: "i hit create and it just stalled")
    setMsg(['name', 'load', 'build', 'merge', 'split', 'decide'].includes(label) || body.action === 'new_oos' ? 'Working — sorting the whole schedule again. This can take a minute or two; leave this page open.' : null)
    try {
      const r = await fetch('/api/admin/schedule-intake', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ side, ...body }) })
      const d = await r.json().catch(() => ({ error: `The server didn’t finish (${r.status}). Reload the page to see what was saved.` }))
      if (d.error) { setMsg(d.error); return null }
      setData(prev => ({ ...prev, ...d }))
      return d
    } finally { setBusy(null) }
  }
  const read = async (text: string) => {
    let schedules = readTrackSchedules(rtfToText(text))
    // Track's master dual list (Kyle 2026-12-06): each dual as a line on both schools' schedules, then the usual review
    const master = schedules.length ? [] : parseTrackDualList(rtfToText(text))
    if (master.length) schedules = masterListToSchedules(master)
    // Track's group-event list (tris, quads, dual tournaments): placed on the schools each name mentions, server side
    const groups = readTrackSchedules(rtfToText(text)).length ? [] : parseTrackEventList(rtfToText(text))
    if (!schedules.length && groups.length) {
      setMsg(`Track’s event list: ${groups.length} events…`)
      const d = await post({ action: 'load', schedules: [], groups, source: 'master' }, 'load')
      if (d) setMsg(`Track’s event list: ${groups.length} events → ${d.added} new lines, ${d.seen} already here; everything sorted again.${d.unplaced?.length ? ` Not placed (no school of ours in the name — add the name in the School Data Review, or set it up in the Hub): ${d.unplaced.join(' · ')}.` : ''}`)
      return
    }
    if (!schedules.length) { setMsg('No schedules found. Load Track’s team schedule pages (each starting “<School> Schedule”) or Track’s dual list (Results: a date, then “Away @ Home”), saved as RTF or copied.'); return }
    if (master.length) setMsg(`Track’s dual list: ${master.length} duals for ${schedules.length} schools…`)
    setMsg(`Sorting ${schedules.length} schedules (${schedules.reduce((n, s) => n + s.listings.length, 0)} lines)…`)
    const d = await post({ action: 'load', schedules, ...(master.length ? { source: 'master', groups: groups.length && groups.length !== master.length ? groups : [] } : {}) }, 'load')
    if (d && master.length) setMsg(`Track’s dual list: ${master.length} duals → ${d.added} new lines, ${d.seen} already here; everything sorted again — new duals are in Review / Ready.${d.unplaced?.length ? ` Events not placed (no school of ours in the name): ${d.unplaced.join(' · ')}.` : ''}${d.unmatched.length ? ` No program of ours (their duals stay on the other school’s schedule): ${d.unmatched.map((u: { team: string }) => u.team).join(', ')}.` : ''}`)
    else if (d) setMsg(`Loaded ${schedules.length - d.unmatched.length} schedules: ${d.added} new lines, ${d.seen} already here.${d.unmatched.length ? ` Not loaded (match them in the School Data Review first): ${d.unmatched.map((u: { team: string }) => u.team).join(', ')}.` : ''}`)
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
          {labelList.map(e => <EventCard key={e.id} e={e} busy={!!busy} post={post} schools={data.schools ?? []} oos={data.oosSchools ?? []} hub={data.hub ?? { current: [], prior: [] }} side={side} />)}
          {labelList.length === 0 && <p className="text-xs text-slate-500">Nothing to label.</p>}
        </div>
      )}
      {tab === 'check' && (
        <div className="space-y-2">
          <p className="text-xs text-slate-600">Step 2 · Check the teams. Each team shows whether its own schedule lists the event: <span className="text-emerald-700">✓ lists it</span> · <span className="text-red-700">✗ its schedule doesn’t</span> · <span className="text-slate-500">… schedule not in yet</span>. Fix the date or home if they disagree, Push it if you know it’s on, or Hold it for the next round.</p>
          {checkList.map(e => <EventCard key={e.id} e={e} busy={!!busy} post={post} schools={data.schools ?? []} oos={data.oosSchools ?? []} hub={data.hub ?? { current: [], prior: [] }} side={side} />)}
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

function EventCard({ e, busy, post, schools, oos, hub, side }: { e: Ev; busy: boolean; post: (b: Record<string, unknown>, l: string) => Promise<unknown>; schools: School[]; oos: School[]; hub: Hub; side: Side }) {
  // a tournament line that is really a dual / tri / quad (Kyle 2026-12-03: "riverside dual is just a dual"): rebuilt here
  const [asKind, setAsKind] = useState<'dual' | 'tri' | 'quad' | null>(null)
  const buildable = ['dual', 'tri', 'quad'].includes(e.kind) || asKind != null
  const dates = [...new Set((e.reason?.match(/\d{4}-\d\d-\d\d/g) ?? []))]
  return (
    <div className="border border-slate-300 bg-white p-3 text-xs">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <span className="text-slate-500">{fmt(e.date_start)}{e.meet_time ? ` · ${e.meet_time}` : ''}</span>
        {e.title && <b className="text-slate-900">{e.title}</b>}
        <span className={e.title ? 'text-slate-600' : 'font-semibold text-slate-900'}>{e.name}</span>
        <span className="border border-slate-300 px-1 text-[10px] text-slate-600">{KIND[e.kind]}</span>
        {e.changed_round && <span className="text-amber-700">changed in round {e.changed_round}</span>}
        {(e.first_round ?? 1) > 1 && <span className="border border-sky-300 bg-sky-50 px-1 text-[10px] font-semibold text-sky-800">new in round {e.first_round}</span>}
      </div>
      {e.reason && <p className="mt-1 text-red-700">{e.reason}</p>}
      {e.venue_note && <p className="mt-1 text-amber-800">⚑ {e.venue_note}</p>}
      <Sources e={e} busy={busy} post={post} />
      {/* names we couldn't place: which school, or not a team */}
      {e.other_teams.filter(o => !/^(tbd|tba)$/i.test(o)).map(o => (
        <div key={o} className="mt-1 flex flex-wrap items-center gap-1.5">
          <span className="border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-amber-900">“{o}”</span>
          <span className="text-slate-500">is</span>
          <SchoolSearch schools={schools} oos={oos} busy={busy} placeholder="which school? (saved as its name)" onPick={id => post({ action: 'name', name: o, schoolId: id }, 'name')} />
          <NewOos name={o} busy={busy} post={post} />
          <button disabled={busy} onClick={() => post({ action: 'name', name: o, ignore: true }, 'name')} className="border border-slate-300 px-1.5 py-0.5 text-slate-500 hover:bg-slate-50">not a team</button>
        </div>
      ))}
      {buildable && !asKind && (
        <div className="mt-2 border-t border-slate-100 pt-1">
          <span className="text-[11px] text-slate-500">Not a {KIND[e.kind].toLowerCase()}? Really a tournament{side === 'girls' ? ' or jamboree' : ''}: link it in the Hub —</span>
          <HubRow e={e} hub={hub} side={side} busy={busy} post={post} />
        </div>
      )}
      {buildable ? <Builder key={`${e.id}|${e.kind}|${asKind ?? ''}|${e.teams.join(',')}|${e.host_school_id}|${e.title ?? ''}`} e={e} startKind={asKind ?? undefined} onCancel={asKind ? () => setAsKind(null) : undefined} busy={busy} post={post} schools={schools} oos={oos} /> : (
        <>
          {e.kind !== 'jv' && !e.hubLink && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="text-slate-500">Not a {KIND[e.kind].toLowerCase()}? It’s really a</span>
              {(['dual', 'tri', 'quad'] as const).map(k => <button key={k} disabled={busy} onClick={() => setAsKind(k)} className="border border-slate-400 bg-white px-2 py-0.5 hover:bg-slate-50">{KIND[k]}</button>)}
            </div>
          )}
          {e.kind !== 'jv' && <HubRow e={e} hub={hub} side={side} busy={busy} post={post} />}
          <TournamentTeams key={`${e.id}|${e.teams.join(',')}`} e={e} busy={busy} post={post} schools={schools} oos={oos} />
        </>
      )}
      {buildable && e.kind === 'dual' && dates.length > 1 && (
        <div className="mt-1 flex flex-wrap gap-1">{dates.map(d => <button key={d} disabled={busy} onClick={() => post({ action: 'decide', id: e.id, status: 'ready', date: d }, 'decide')} className="border border-sky-600 px-2 py-0.5 text-sky-900 hover:bg-sky-50">It’s on {fmt(d)}</button>)}</div>
      )}
      {(e.maybeSame?.length ?? 0) > 0 && (
        <div className="mt-2 border-t border-slate-100 pt-1">
          <div className="text-[11px] font-semibold text-slate-600">Same day — maybe the same event</div>
          {e.maybeSame!.map(o => (
            <div key={o.id} className="mt-0.5 flex flex-wrap items-center gap-2">
              <span className="border border-slate-300 px-1 text-[10px]">{KIND[o.kind]}</span>
              <span>{o.title ? <b>{o.title} · </b> : null}{o.name}</span>
              <span className="text-slate-400">{o.teamNames.join(', ')} · {o.status}{o.sharedName ? ' · written the same way' : ''}</span>
              <button disabled={busy} onClick={() => { if (confirm(`Merge “${o.title ?? o.name}” into this event? Its schedule lines and teams join this one.`)) post({ action: 'merge', id: e.id, from: [o.id] }, 'merge') }} className="border border-sky-600 px-1.5 py-0.5 text-sky-900 hover:bg-sky-50">same event: merge into this</button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/** where it came from: each schedule line behind the event, whose schedule, word for word; tick lines to split them off */
function Sources({ e, busy, post }: { e: Ev; busy: boolean; post: (b: Record<string, unknown>, l: string) => Promise<unknown> }) {
  const [pick, setPick] = useState<string[]>([])
  if (!e.listings.length) return <p className="mt-1 text-[11px] text-slate-400">No schedule lines (built by hand).</p>
  return (
    <div className="mt-2">
      <table className="w-full border border-slate-200 text-[11px]">
        <thead><tr className="bg-slate-50 text-left text-slate-500"><th className="px-3 py-1">On whose schedule</th><th className="px-3 py-1">As written</th><th className="px-3 py-1">Time</th><th className="px-3 py-1">Level</th><th className="px-3 py-1">Round</th>{e.listings.length > 1 && <th className="px-3 py-1">Split off</th>}</tr></thead>
        <tbody>{e.listings.map(l => (
          <tr key={l.id} className="border-t border-slate-100">
            <td className="px-3 py-1 font-semibold text-slate-800">{l.school}</td>
            <td className="px-3 py-1">“{l.raw}”</td>
            <td className="px-3 py-1 text-slate-500">{l.time ?? ''}</td>
            <td className={`px-3 py-1 ${l.level ? 'text-slate-500' : 'text-amber-700'}`}>{l.level ?? 'none'}</td>
            <td className="px-3 py-1 text-slate-500">{l.round}{l.pinned ? ' · kept here' : ''}</td>
            {e.listings.length > 1 && <td className="px-3 py-1"><input type="checkbox" checked={pick.includes(l.id)} onChange={ev => setPick(p => ev.target.checked ? [...p, l.id] : p.filter(x => x !== l.id))} /></td>}
          </tr>
        ))}</tbody>
      </table>
      {pick.length > 0 && pick.length < e.listings.length && (
        <button disabled={busy} onClick={async () => { if (await post({ action: 'split', id: e.id, listingIds: pick }, 'split')) setPick([]) }} className="mt-1 border border-slate-500 px-2 py-0.5 hover:bg-slate-50">Split the {pick.length} ticked line{pick.length === 1 ? '' : 's'} into a separate event</button>
      )}
    </div>
  )
}

/** the event builder (Kyle 2026-12-01): kind, its own name, the teams (search ours or out of state), the host */
function Builder({ e, busy, post, schools, oos, startKind, onCancel }: { e: Ev; busy: boolean; post: (b: Record<string, unknown>, l: string) => Promise<unknown>; schools: School[]; oos: School[]; startKind?: 'dual' | 'tri' | 'quad'; onCancel?: () => void }) {
  const nameOf = useMemo(() => new Map([...schools, ...oos].map(x => [x.id, x.name])), [schools, oos])
  const [kind, setKind] = useState(startKind ?? e.kind)
  const [teams, setTeams] = useState<number[]>(e.teams)
  const [host, setHost] = useState<number | null>(e.host_school_id)
  const [title, setTitle] = useState(e.title ?? '')
  const most = kind === 'dual' ? 2 : kind === 'tri' ? 3 : 4
  const dirty = kind !== e.kind || title !== (e.title ?? '') || host !== e.host_school_id || teams.join() !== e.teams.join()
  const nm = (t: number) => nameOf.get(t) ?? e.teamNames[e.teams.indexOf(t)] ?? `school ${t}`
  const checkOf = (t: number) => { const i = e.teams.indexOf(t); return i >= 0 ? e.check?.[i] : undefined }
  const ok = teams.length >= 2 && teams.length <= most && (kind !== 'dual' || teams.length === 2)
  const save = (ready: boolean) => post({ action: 'build', id: e.id, ...(kind !== e.kind ? { kind } : {}), ...(title !== (e.title ?? '') ? { title } : {}), ...(teams.join() !== e.teams.join() ? { teams } : {}), ...(host !== e.host_school_id ? { hostId: host } : {}), ready }, 'build')
  const head = title.replace(/\s+(quad|tri)$/i, '').trim()
  return (
    <div className="mt-2 space-y-1.5 border border-sky-200 bg-sky-50/40 p-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="w-14 text-slate-500">Kind</span>
        {(['dual', 'tri', 'quad'] as const).map(k => <button key={k} disabled={busy} onClick={() => setKind(k)} className={`border px-2 py-0.5 ${kind === k ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white'}`}>{KIND[k]}</button>)}
        {e.kind_set_by && <span className="text-[10px] text-slate-400">set by you</span>}
      </div>
      {kind !== 'dual' && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-14 text-slate-500">Name</span>
          <input value={title} onChange={ev => setTitle(ev.target.value)} placeholder="its own name, if it has one (Joe Dimario Quad)" className="w-72 border border-slate-300 bg-white px-1 py-0.5" />
          {head && <span className="flex items-center gap-1 text-slate-500">“{head}” is really a school →<SchoolSearch schools={schools} oos={[]} busy={busy} placeholder="which?" onPick={async id => { await post({ action: 'name', name: head, schoolId: id }, 'name') }} /></span>}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1">
        <span className="w-14 text-slate-500">Teams</span>
        {teams.map(t => {
          const c = checkOf(t)
          return <span key={t} title={c === 'listed' ? 'its own schedule lists it' : c === 'missing' ? 'its own schedule doesn’t list it' : c === 'oos' ? 'out of state' : c === 'not_in' ? 'its schedule isn’t in yet' : 'added here'}
            className={`border px-1.5 py-0.5 ${c === 'listed' ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : c === 'missing' ? 'border-red-300 bg-red-50 text-red-800' : c === 'oos' ? 'border-sky-300 bg-sky-50 text-sky-800' : 'border-slate-300 bg-white text-slate-700'}`}>
            {c === 'listed' ? '✓ ' : c === 'missing' ? '✗ ' : c === 'oos' ? 'OOS ' : c === 'not_in' ? '… ' : '+ '}{nm(t)}
            <button disabled={busy} onClick={() => { setTeams(ts => ts.filter(x => x !== t)); if (host === t) setHost(null) }} className="ml-1 text-slate-400 hover:text-red-700">×</button>
          </span>
        })}
        {teams.length < most && <SchoolSearch schools={schools.filter(x => !teams.includes(x.id))} oos={oos.filter(x => !teams.includes(x.id))} busy={busy} placeholder={`+ team (${teams.length} of ${most})`} onPick={id => setTeams(ts => [...ts, id])} />}
        {teams.length > most && <span className="text-red-700">{teams.length} teams: a {kind} is {most}</span>}
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <span className="w-14 text-slate-500">{kind === 'dual' ? 'Home' : 'Host'}</span>
        {teams.map(t => <button key={t} disabled={busy} onClick={() => setHost(t)} className={`border px-2 py-0.5 ${host === t ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white'}`}>{nm(t)}</button>)}
        <button disabled={busy} onClick={() => setHost(null)} className={`border px-2 py-0.5 ${host == null ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white'}`}>TBD</button>
      </div>
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button disabled={busy || !ok} onClick={() => save(true)} className="bg-emerald-700 px-3 py-0.5 font-semibold text-white disabled:opacity-40">{dirty ? 'Save & Ready' : 'Ready'}</button>
        {dirty && <button disabled={busy || !ok} onClick={() => save(false)} className="border border-slate-500 px-2 py-0.5 disabled:opacity-40">Save, keep in review</button>}
        {dirty && <button disabled={busy} onClick={() => { if (onCancel) return onCancel(); setKind(e.kind); setTeams(e.teams); setHost(e.host_school_id); setTitle(e.title ?? '') }} className="text-slate-400 underline">{onCancel ? `keep it a ${KIND[e.kind].toLowerCase()}` : 'undo'}</button>}
        <span className="ml-auto"><Actions e={e} busy={busy} post={post} /></span>
      </div>
    </div>
  )
}

/** a tournament and the Tournament Hub (Kyle 2026-12-02: "the hub should create a tournament on the schedule and the
 *  schedule import should feed into the schedule and tournament as well"): the Hub record it is, or — confirmed here,
 *  never automatically — this season's tournament it is, last season's to set up again, or a new one */
function HubRow({ e, hub, side, busy, post }: { e: Ev; hub: Hub; side: Side; busy: boolean; post: (b: Record<string, unknown>, l: string) => Promise<unknown> }) {
  const [q, setQ] = useState('')
  const KINDNAME = { tournament: 'tournament', dual_tournament: 'dual tournament', jamboree: 'jamboree' } as const
  const link = (mode: 'current' | 'prior' | 'new', recId?: string, kind?: string) => post({ action: 'hub-link', id: e.id, mode, recId, kind }, 'hub-link')
  if (e.hubLink) return (
    <p className="mt-2 text-[11px] text-emerald-800">Tournament Hub: <b>{e.hubLink.name}</b> ({KINDNAME[e.hubLink.kind]}{e.hubLink.start ? `, ${fmt(e.hubLink.start)}` : ''}) · its name and dates come from the Hub; each school whose schedule lists it joins its teams</p>
  )
  const t = q.trim().toLowerCase()
  const hits = t.length >= 2 ? [
    ...hub.current.filter(h => h.name.toLowerCase().includes(t)).slice(0, 6).map(h => ({ ...h, link: 'current' as const })),
    ...hub.prior.filter(h => h.name.toLowerCase().includes(t) && !hub.current.some(c => c.priorId === h.id)).slice(0, 4).map(h => ({ ...h, link: 'prior' as const })),
  ] : []
  const btn = (h: HubRec & { link: 'current' | 'prior' }) => (
    <button key={`${h.link}|${h.id}`} disabled={busy} onClick={() => { if (h.link === 'current' || confirm(`Set up “${h.name}” in the Tournament Hub for this season (its settings copied from last season), with this event as its schedule entry?`)) link(h.link, h.id) }}
      className="border border-sky-600 px-2 py-0.5 text-left text-sky-900 hover:bg-sky-50">
      {h.link === 'current' ? <>It’s <b>{h.name}</b>{h.start ? ` (${fmt(h.start)})` : ''}</> : <>Set up last season’s <b>{h.name}</b>{h.start ? ` (${fmt(h.start)})` : ''} for this season</>}
    </button>
  )
  return (
    <div className="mt-2 space-y-1 border border-amber-200 bg-amber-50/40 p-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-semibold text-amber-900">Tournament Hub:</span><span className="text-slate-600">not linked.</span>
        {(e.hubSuggest ?? []).map(btn)}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="relative inline-block">
          <input value={q} onChange={ev => setQ(ev.target.value)} disabled={busy} placeholder="find it in the Hub (this season or last)" className="w-64 border border-sky-600 bg-white px-1 py-0.5" />
          {hits.length > 0 && <span className="absolute left-0 top-full z-10 flex w-96 flex-col border border-slate-300 bg-white shadow">{hits.map(h => (
            <button key={`${h.link}|${h.id}`} onClick={() => { setQ(''); if (h.link === 'current' || confirm(`Set up “${h.name}” in the Tournament Hub for this season, with this event as its schedule entry?`)) link(h.link, h.id) }} className="px-2 py-0.5 text-left hover:bg-sky-50">
              {h.name}<span className="ml-1 text-[10px] text-slate-500">{h.link === 'current' ? 'this season' : 'last season: set up again'}{h.start ? ` · ${fmt(h.start)}` : ''}{h.kind !== 'tournament' ? ` · ${KINDNAME[h.kind]}` : ''}</span>
            </button>))}</span>}
        </span>
        <span className="text-slate-500">or new in the Hub as a</span>
        {(['tournament', 'dual_tournament', ...(side === 'girls' ? ['jamboree'] : [])] as ('tournament' | 'dual_tournament' | 'jamboree')[]).map(k => (
          <button key={k} disabled={busy} onClick={() => { if (confirm(`Create “${e.name}” in the Tournament Hub as a new ${KINDNAME[k]} for this season?`)) link('new', undefined, k) }} className="border border-slate-400 bg-white px-2 py-0.5 hover:bg-slate-50">{KINDNAME[k]}</button>
        ))}
      </div>
    </div>
  )
}

/** a tournament's teams (Kyle 2026-12-02): who's in it, whether each team's own schedule lists it, add a missing team.
 *  A team a schedule line names can't be taken off here (its line would put it back): split its line off instead. */
function TournamentTeams({ e, busy, post, schools, oos }: { e: Ev; busy: boolean; post: (b: Record<string, unknown>, l: string) => Promise<unknown>; schools: School[]; oos: School[] }) {
  const nameOf = useMemo(() => new Map([...schools, ...oos].map(x => [x.id, x.name])), [schools, oos])
  const [teams, setTeams] = useState<number[]>(e.teams)
  const dirty = teams.join() !== e.teams.join()
  const nm = (t: number) => nameOf.get(t) ?? e.teamNames[e.teams.indexOf(t)] ?? `school ${t}`
  const checkOf = (t: number) => { const i = e.teams.indexOf(t); return i >= 0 ? e.check?.[i] : undefined }
  const save = (ready: boolean) => post({ action: 'teams', id: e.id, teams, ready }, 'teams')
  return (
    <div className="mt-2 space-y-1.5 border border-sky-200 bg-sky-50/40 p-2">
      <div className="flex flex-wrap items-center gap-1">
        <span className="w-14 text-slate-500">Teams</span>
        {[...teams].sort((a, b) => nm(a).localeCompare(nm(b))).map(t => {
          const c = checkOf(t)
          return <span key={t} title={c === 'listed' ? 'its own schedule lists it' : c === 'missing' ? 'its own schedule doesn’t list it' : c === 'oos' ? 'out of state' : c === 'not_in' ? 'its schedule isn’t in yet' : 'added here'}
            className={`border px-1.5 py-0.5 ${c === 'listed' ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : c === 'missing' ? 'border-red-300 bg-red-50 text-red-800' : c === 'oos' ? 'border-sky-300 bg-sky-50 text-sky-800' : 'border-slate-300 bg-white text-slate-700'}`}>
            {c === 'listed' ? '✓ ' : c === 'missing' ? '✗ ' : c === 'oos' ? 'OOS ' : c === 'not_in' ? '… ' : '+ '}{nm(t)}
            {c !== 'listed' && <button disabled={busy} onClick={() => setTeams(ts => ts.filter(x => x !== t))} className="ml-1 text-slate-400 hover:text-red-700">×</button>}
          </span>
        })}
        <SchoolSearch schools={schools.filter(x => !teams.includes(x.id))} oos={oos.filter(x => !teams.includes(x.id))} busy={busy} placeholder={`+ team (${teams.length} now)`} onPick={id => setTeams(ts => [...ts, id])} />
        {e.teams_set_by && <span className="text-[10px] text-slate-400">set by you</span>}
      </div>
      <div className="flex flex-wrap items-center gap-2 pt-1">
        {dirty && <button disabled={busy || !teams.length} onClick={() => save(true)} className="bg-emerald-700 px-3 py-0.5 font-semibold text-white disabled:opacity-40">Save & Ready</button>}
        {dirty && <button disabled={busy || !teams.length} onClick={() => save(false)} className="border border-slate-500 px-2 py-0.5 disabled:opacity-40">Save, keep in review</button>}
        {dirty && <button disabled={busy} onClick={() => setTeams(e.teams)} className="text-slate-400 underline">undo</button>}
        <span className="ml-auto"><Actions e={e} busy={busy} post={post} /></span>
      </div>
    </div>
  )
}

/** type a few letters: our schools first, then out-of-state profiles */
function SchoolSearch({ schools, oos, busy, placeholder, onPick }: { schools: School[]; oos: School[]; busy: boolean; placeholder: string; onPick: (id: number) => void }) {
  const [q, setQ] = useState('')
  const t = q.trim().toLowerCase()
  const hits = t.length >= 2 ? [...schools.filter(x => x.name.toLowerCase().includes(t)).slice(0, 6).map(x => ({ ...x, oos: false })), ...oos.filter(x => x.name.toLowerCase().includes(t)).slice(0, 4).map(x => ({ ...x, oos: true }))] : []
  return (
    <span className="relative inline-block">
      <input value={q} onChange={ev => setQ(ev.target.value)} disabled={busy} placeholder={placeholder} className="w-52 border border-sky-600 bg-white px-1 py-0.5" />
      {hits.length > 0 && (
        <span className="absolute left-0 top-full z-10 flex w-72 flex-col border border-slate-300 bg-white shadow">
          {hits.map(h => <button key={h.id} onClick={() => { onPick(h.id); setQ('') }} className="px-2 py-0.5 text-left hover:bg-sky-50">{h.name}{h.oos && <span className="ml-1 text-[10px] text-sky-700">out of state</span>}</button>)}
        </span>
      )}
    </span>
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
          <td className="px-3 py-1">{e.title && <b>{e.title} · </b>}{e.name}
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
              <b className="text-slate-900">{e.title ? `${e.title} · ` : ''}{e.name}</b>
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

/** a new out-of-state school for a name only a schedule gives (Kyle 2026-12-06: "we need to create the new oos profile"):
 *  its name (Track's spelling, "Hs" / "High School" dropped, to fix up) and its state → "Name (ST)"; Track's spelling is
 *  saved to it, so every round, the master list and the results find it */
function NewOos({ name, busy, post }: { name: string; busy: boolean; post: (b: Record<string, unknown>, l: string) => Promise<unknown> }) {
  const [open, setOpen] = useState(false)
  const [display, setDisplay] = useState(name.replace(/\s+(hs|h\.s\.|high school|high)$/i, '').trim())
  const [st, setSt] = useState('')
  if (!open) return <button disabled={busy} onClick={() => setOpen(true)} className="border border-sky-300 bg-sky-50 px-1.5 py-0.5 text-sky-800 hover:bg-sky-100">+ new out-of-state school</button>
  return (
    <span className="inline-flex flex-wrap items-center gap-1 border border-sky-300 bg-sky-50 px-1.5 py-0.5">
      <input value={display} onChange={e => setDisplay(e.target.value)} className="w-48 border border-slate-300 bg-white px-1 py-0.5" />
      <select value={st} onChange={e => setSt(e.target.value)} className="border border-slate-300 bg-white px-1 py-0.5"><option value="">state</option>{US_STATES.map(x => <option key={x}>{x}</option>)}</select>
      <span className="text-slate-500">→ {display || '…'}{st ? ` (${st})` : ''}</span>
      <button disabled={busy || !display.trim() || !st} onClick={async () => { await post({ action: 'new_oos', name, displayName: display.trim(), state: st }, 'name'); setOpen(false) }} className="bg-slate-900 px-1.5 py-0.5 font-semibold text-white disabled:opacity-40">create</button>
      <button onClick={() => setOpen(false)} className="text-slate-500 underline">cancel</button>
    </span>
  )
}
