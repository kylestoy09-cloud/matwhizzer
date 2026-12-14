'use client'

import { ImportJamboreeClientGirls } from '../../import-jamboree/ImportJamboreeClientGirls'
import { TournamentBracketClient } from '@/app/(site)/tournaments/[id]/bracket/TournamentBracketClient'
import type { WeightBracket } from '@/lib/boutBracket'
import type { BracketLook } from '@/lib/bracketLook'
import { US_STATES } from '@/lib/usStates'
import { useAdminGender } from '@/components/admin/AdminGenderContext'
import { useState, useEffect, useCallback, useRef } from 'react'
import Link from 'next/link'
import { BracketBuilderView } from '@/app/admin/[side]/bracket/BracketBuilderView'
import { SeedPanel, ResultsPanel, TeamRankPanel, TeamScores, ScoreAndPostButton } from './IntakePanels'
import { ResultsListPanel } from './ResultsListPanel'
import { MemorialsClient } from '@/app/admin/[side]/memorials/MemorialsClient'

// ── Types ─────────────────────────────────────────────────────────────────────

type Registry = {
  id: string
  name: string
  date_start: string | null
  date_end: string | null
  event_type: 'tournament' | 'dual_tournament' | 'jamboree'
  point_value: number | null
  imported: boolean
  in_season_tournament_id: string | null
  notes: string | null
  season: string
  gender: 'M' | 'F'
}

type Tournament = {
  id: string
  name: string
  season: string
  season_id: number
  start_date: string | null
  end_date: string | null
  location: string | null
  gender: 'M' | 'F'
  source_format: string | null
  tournament_type: string | null
  is_oos?: boolean | null
  completed_at?: string | null
  inactive_at?: string | null
}

type Participant = {
  id: string
  school_id: number
  added_via: string
  schools: { id: number; display_name: string } | null
}

type Seed = {
  id: string
  weight_class: number
  seed: number
  wrestler_name_raw: string
  school_name_raw: string
  wrestler_id: string | null
  school_id: number | null
}

type Placement = {
  id: string
  weight_class: number
  place: number
  wrestler_name_raw: string
  school_name_raw: string
  school_id: number | null
  wrestler_id: string | null
}

type TeamScore = {
  id: string
  place: number
  school_name: string
  school_id: number | null
  score: number
}

type DetailData = {
  registry: Registry
  tournament: Tournament | null
  participants: Participant[]
  seeds: Seed[]
  placements: Placement[]
  team_scores: TeamScore[]
  bout_count: number
  data_line?: { teams: number; wrestlers: number; district_champs: number; region_top4: number; state_qualifiers: number; state_placers: number | null; projected: boolean } | null
}

type Tab = 'overview' | 'schools' | 'memorial' | 'seed' | 'results' | 'seeds' | 'bracket' | 'scores' | 'winners'

const WEIGHT_CLASSES = [106, 113, 120, 126, 132, 138, 144, 150, 157, 165, 175, 190, 215, 285]

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtDate(iso: string | null) {
  if (!iso) return ''
  const [, m, d] = iso.split('-')
  return `${parseInt(m)}/${parseInt(d)}`
}

function Spinner() {
  return (
    <svg className="animate-spin h-4 w-4 text-slate-400 inline-block" fill="none" viewBox="0 0 24 24">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
    </svg>
  )
}

// ── Overview Tab ──────────────────────────────────────────────────────────────

/** In state / out of state, set by hand (Kyle 2026-12-13). Out of state = rated by hand, not by the scale. */
function OosCheck({ gender, tid, name, on, onChanged }: { gender: 'M' | 'F'; tid: string; name: string; on: boolean; onChanged: () => void }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const set = async (v: boolean) => {
    if (!window.confirm(v ? `Mark ${name} out of state?\n\nIts point value is then set by hand, not by the scale.` : `Mark ${name} in state (New Jersey)?\n\nIts point value can then be set by the scale.`)) return
    setBusy(true); setErr(null)
    try {
      const r = await fetch('/api/admin/tournament-detail', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gender, action: 'set_oos', in_season_tournament_id: tid, on: v }) })
      const d = await r.json().catch(() => ({}))
      if (!r.ok || d.error) setErr(d.error ?? 'Couldn’t save'); else onChanged()
    } finally { setBusy(false) }
  }
  return (
    <div className="border border-slate-200 px-3 py-2">
      <label className="flex items-center gap-2 text-sm font-medium text-slate-800">
        <input type="checkbox" checked={on} disabled={busy} onChange={e => set(e.target.checked)} />
        Out of state
        <span className="text-xs font-normal text-slate-500">{on ? 'listed as out of state · uncheck if it is held in New Jersey' : 'listed as in state (New Jersey)'}</span>
      </label>
      {err && <p className="mt-1 text-xs text-red-600">{err}</p>}
    </div>
  )
}

/** Complete: marked by hand when everything for the tournament is in (Kyle 2026-12-13); the same mark as on the Hub list */
function CompleteButton({ gender, tid, at, onChanged }: { gender: 'M' | 'F'; tid: string; at: string | null; onChanged: () => void }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const set = async (on: boolean) => {
    setBusy(true); setErr(null)
    try {
      const r = await fetch('/api/admin/tournament-detail', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gender, action: 'set_complete', in_season_tournament_id: tid, on }) })
      const d = await r.json().catch(() => ({}))
      if (!r.ok || d.error) setErr(d.error ?? 'Couldn’t save'); else onChanged()
    } finally { setBusy(false) }
  }
  return (
    <div className={`flex flex-wrap items-center gap-3 border px-3 py-2 ${at ? 'border-emerald-600 bg-emerald-50' : 'border-slate-200'}`}>
      {at
        ? <><span className="text-sm font-semibold text-emerald-800">✓ Tournament complete</span><span className="text-xs text-slate-500">marked {new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span><button onClick={() => set(false)} disabled={busy} className="ml-auto text-xs text-slate-500 underline disabled:opacity-40">Mark not complete</button></>
        : <><button onClick={() => set(true)} disabled={busy} className="bg-emerald-700 px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-40">{busy ? 'Saving…' : 'Complete tournament'}</button><span className="text-xs text-slate-500">Press when everything for this tournament is in.</span></>}
      {err && <span className="text-xs text-red-600">{err}</span>}
    </div>
  )
}

function InactiveCheck({ gender, tid, name, season, at, onChanged }: { gender: 'M' | 'F'; tid: string; name: string; season: string; at: string | null; onChanged: () => void }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const set = async (on: boolean) => {
    if (on && !window.confirm(`Mark ${name} inactive for ${season}?\n\nIt comes off the public tournament list and the schedule, and no Seed or Results task is made for it. Its record, teams and settings stay, and unchecking puts it back.`)) return
    setBusy(true); setErr(null)
    try {
      const r = await fetch('/api/admin/tournament-detail', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gender, action: 'set_inactive', in_season_tournament_id: tid, on }) })
      const d = await r.json().catch(() => ({}))
      if (!r.ok || d.error) setErr(d.error ?? 'Couldn’t save'); else onChanged()
    } finally { setBusy(false) }
  }
  return (
    <div className={`border px-3 py-2 ${at ? 'border-slate-700 bg-slate-100' : 'border-slate-200'}`}>
      <label className="flex items-center gap-2 text-sm font-medium text-slate-800">
        <input type="checkbox" checked={!!at} disabled={busy} onChange={e => set(e.target.checked)} />
        Inactive for {season}
        {at && <span className="text-xs font-normal text-slate-500">since {new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} · uncheck to put it back</span>}
      </label>
      {!at && <p className="mt-0.5 text-[11px] text-slate-500">For a tournament that was set up but isn&apos;t being held this season.</p>}
      {err && <p className="mt-1 text-xs text-red-600">{err}</p>}
    </div>
  )
}

/** Results (Kyle 2026-12-13: "make a new tab for Results list so i can load csv on one tab and paste lists in the
 *  other"): the CSV for a tournament with a bracket, the pasted by-team list for one without. A tournament marked
 *  By team on the Hub opens on the list. */
function ResultsTabs({ gender, tid, name, date, registryId, byTeam, onSaved }: { gender: 'M' | 'F'; tid: string; name: string; date: string | null; registryId: string; byTeam: boolean; onSaved: () => void }) {
  const [sub, setSub] = useState<'csv' | 'list'>(byTeam ? 'list' : 'csv')
  return (
    <div className="space-y-4">
      <div className="flex border-b border-slate-300 text-sm">
        {([['csv', 'Results CSV (bracket)'], ['list', 'Results list (by team)']] as const).map(([k, l]) => (
          <button key={k} onClick={() => setSub(k)} className={`-mb-px border-b-2 px-4 py-1.5 ${sub === k ? 'border-black font-semibold' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>{l}</button>
        ))}
        {byTeam && <span className="ml-auto self-center text-xs text-amber-700">Marked By team on the Hub: no bracket</span>}
      </div>
      {sub === 'csv' ? <ResultsPanel gender={gender} tid={tid} onSaved={onSaved} /> : (
        <>
          <ResultsListPanel gender={gender} tid={tid} name={name} date={date} registryId={registryId} onSaved={onSaved} />
          <TeamScores gender={gender} tid={tid} />
        </>
      )}
    </div>
  )
}

/** the saved director under the tournament's name, with a link to email them (Kyle 2026-12-13: "once a director is
 *  saved - list that under the tournament name and provide a link to email") */
function DirectorLine({ gender, tid }: { gender: 'M' | 'F'; tid: string | null }) {
  const [c, setC] = useState<{ director_name: string | null; director_email: string | null } | null>(null)
  useEffect(() => {
    if (!tid) return
    const load = () => fetch(`/api/admin/tournament-contacts?gender=${gender}&tid=${tid}`, { cache: 'no-store' }).then(r => r.json()).then(d => setC(d.contact ?? null)).catch(() => {})
    load()
    window.addEventListener('tournament-director-saved', load)
    return () => window.removeEventListener('tournament-director-saved', load)
  }, [gender, tid])
  if (!c || (!c.director_name && !c.director_email)) return null
  return (
    <p className="text-xs text-slate-700 mt-1">
      <span className="font-semibold">Director:</span> {c.director_name ?? <i className="text-slate-400">no name</i>}
      {c.director_email && <> · <a href={`mailto:${c.director_email}`} className="text-sky-700 underline">{c.director_email}</a></>}
    </p>
  )
}

/** the tournament's director (Kyle 2026-12-13): name and email, kept in tournament_contacts (admin only) and listed on
 *  School Contacts → Tournament contacts, where every director is emailed */
function DirectorFields({ gender, tid }: { gender: 'M' | 'F'; tid: string | null }) {
  const [name, setName] = useState(''), [email, setEmail] = useState('')
  const [was, setWas] = useState({ name: '', email: '' })
  const [emailedAt, setEmailedAt] = useState<string | null>(null)
  const [needs, setNeeds] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!tid) return
    fetch(`/api/admin/tournament-contacts?gender=${gender}&tid=${tid}`, { cache: 'no-store' }).then(r => r.json()).then(d => {
      const n = d.contact?.director_name ?? '', e = d.contact?.director_email ?? ''
      setName(n); setEmail(e); setWas({ name: n, email: e }); setEmailedAt(d.contact?.emailed_at ?? null); setNeeds(!!d.needsMigration)
    }).catch(() => {})
  }, [gender, tid])
  const save = async () => {
    setBusy(true); setMsg(null)
    try {
      const r = await fetch('/api/admin/tournament-contacts', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gender, tid, name, email }) })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) { setMsg(d.error ?? 'Couldn’t save'); return }
      const n = d.contact?.director_name ?? '', e = d.contact?.director_email ?? ''
      if (e !== was.email) setEmailedAt(null)
      setName(n); setEmail(e); setWas({ name: n, email: e }); setMsg('Saved')
      window.dispatchEvent(new Event('tournament-director-saved'))
    } finally { setBusy(false) }
  }
  // Typed but not saved used to vanish: the Overview's own "Save changes" (and the checks under it) reload the page's
  // data, which cleared these boxes, and only "Save director" saved them (Kyle 2026-12-13: "tournament director info
  // keeps disappearing"). Now it saves itself when you leave a box, and "Save changes" saves it first too.
  const dirty = !!tid && !needs && (name.trim() !== was.name || email.trim().toLowerCase() !== was.email)
  const okEmail = !email.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
  const saveIfDirty = async () => { if (dirty && okEmail && !busy) await save() }
  useEffect(() => {
    (window as unknown as { __saveDirector?: () => Promise<void> }).__saveDirector = saveIfDirty
    return () => { delete (window as unknown as { __saveDirector?: () => Promise<void> }).__saveDirector }
  })
  const field = 'block text-sm w-full border border-slate-300 px-3 py-2 focus:outline-none focus:ring-1 focus:ring-black disabled:bg-slate-50'
  const off = !tid || needs
  return (
    <div className="border border-slate-200 p-3 space-y-3">
      <div className="flex items-baseline gap-2">
        <span className="text-xs font-bold uppercase tracking-wide text-slate-700">Tournament director</span>
        <a href="/admin/school-contacts?tab=tournaments" target="_blank" rel="noreferrer" className="text-[11px] text-sky-700 underline">all tournament contacts</a>
        {emailedAt && <span className="ml-auto text-[11px] text-green-700">emailed {new Date(emailedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>}
      </div>
      {needs && <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 px-2 py-1">Run docs/migrations/20261213_tournament_contacts.sql in the Supabase SQL editor to turn this on.</p>}
      {!tid && <p className="text-[11px] text-slate-400">Available after creating a tournament record</p>}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Name</label>
          <input className={field} value={name} onChange={e => setName(e.target.value)} onBlur={() => { if (email.trim()) saveIfDirty() }} disabled={off} placeholder="e.g. Pat Smith" />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Email</label>
          <input type="email" className={field} value={email} onChange={e => setEmail(e.target.value)} onBlur={() => saveIfDirty()} disabled={off} placeholder="name@school.org"
            onKeyDown={e => { if (e.key === 'Enter') save() }} />
        </div>
      </div>
      <div className="flex items-center gap-3">
        <button onClick={save} disabled={off || busy || (name.trim() === was.name && email.trim().toLowerCase() === was.email)} className="px-3 py-1.5 text-xs font-medium bg-black text-white hover:bg-slate-800 disabled:opacity-40">{busy ? 'Saving…' : 'Save director'}</button>
        {msg && <span className={`text-xs ${msg === 'Saved' ? 'text-green-700' : 'text-red-600'}`}>{msg}</span>}
        {dirty && !busy && <span className="text-xs font-semibold text-amber-700">{okEmail ? 'Not saved yet' : 'That email address isn’t complete'}</span>}
      </div>
    </div>
  )
}

function OverviewTab({ data, onRefresh }: { data: DetailData; onRefresh: () => void }) {
  const { gender } = useAdminGender()
  const reg = data.registry
  const tour = data.tournament

  const [name, setName]             = useState(reg.name)
  const [dateStart, setDateStart]   = useState(reg.date_start ?? '')
  const [dateEnd, setDateEnd]       = useState(reg.date_end ?? '')
  const [location, setLocation]     = useState(tour?.location ?? '')
  const [pointValue, setPointValue] = useState<string>(reg.point_value?.toString() ?? '')
  const [eventType, setEventType]   = useState<'tournament' | 'dual_tournament' | 'jamboree'>(reg.event_type)
  const [notes, setNotes]           = useState(reg.notes ?? '')
  const [saving, setSaving]         = useState(false)
  const [saved, setSaved]           = useState(false)
  const [error, setError]           = useState<string | null>(null)
  const [creating, setCreating]     = useState(false)
  const [linkId, setLinkId]         = useState('')
  const [linking, setLinking]       = useState(false)

  async function handleCreate() {
    setCreating(true); setError(null)
    try {
      const res = await fetch('/api/admin/tournament-detail', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gender, action: 'create_and_link', registry_id: reg.id }),
      })
      const d = await res.json()
      if (d.error) throw new Error(d.error)
      onRefresh()
    } catch (e) {
      setError(String(e))
    } finally {
      setCreating(false)
    }
  }

  async function handleLinkExisting() {
    if (!linkId.trim()) return
    setLinking(true); setError(null)
    try {
      const res = await fetch('/api/admin/tournament-detail', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gender, action: 'link_existing', registry_id: reg.id, existing_tournament_id: linkId.trim() }),
      })
      const d = await res.json()
      if (d.error) throw new Error(d.error)
      onRefresh()
    } catch (e) {
      setError(String(e))
    } finally {
      setLinking(false)
    }
  }

  async function handleSave() {
    setSaving(true); setError(null)
    try {
      // the director boxes at the bottom are saved by this button too (they used to be cleared by its reload)
      await (window as unknown as { __saveDirector?: () => Promise<void> }).__saveDirector?.()
      const res = await fetch('/api/admin/tournament-detail', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gender,
          registry_id: reg.id,
          in_season_tournament_id: reg.in_season_tournament_id,
          name,
          date_start: dateStart || null,
          date_end: dateEnd || null,
          location: location || null,
          start_date: dateStart || null,
          end_date: dateEnd || null,
          point_value: pointValue ? Number(pointValue) : null,
          event_type: eventType,
          notes: notes || null,
        }),
      })
      const d = await res.json()
      if (d.error) throw new Error(d.error)
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
      onRefresh()
    } catch (e) {
      setError(String(e))
    } finally {
      setSaving(false)
    }
  }

  const field = 'block text-sm w-full border border-slate-300 px-3 py-2 focus:outline-none focus:ring-1 focus:ring-black'

  return (
    <div className="space-y-6 max-w-lg">

      {/* Link banner — shown when no tournament record exists yet */}
      {!tour && (
        <div className="border border-amber-200 bg-amber-50 p-4 space-y-3">
          <p className="text-sm font-medium text-amber-800">No tournament record linked</p>
          <p className="text-xs text-amber-700">Creating a record enables bracket building, school management, seeds, and location.</p>
          <button
            onClick={handleCreate}
            disabled={creating}
            className="px-4 py-2 text-sm font-medium bg-black text-white hover:bg-slate-800 disabled:opacity-40 transition-colors"
          >
            {creating ? 'Creating…' : 'Create tournament record'}
          </button>
          <div className="pt-1 space-y-1">
            <p className="text-[11px] text-amber-600 font-medium">Or link to an existing tournament record:</p>
            <div className="flex gap-2">
              <input
                value={linkId}
                onChange={e => setLinkId(e.target.value)}
                placeholder="Paste existing tournament UUID…"
                className="flex-1 text-xs border border-amber-300 bg-white px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-black font-mono"
              />
              <button
                onClick={handleLinkExisting}
                disabled={!linkId.trim() || linking}
                className="px-3 py-1.5 text-xs font-medium border border-slate-300 hover:bg-white disabled:opacity-40 transition-colors"
              >
                {linking ? 'Linking…' : 'Link'}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="space-y-4">
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Name</label>
          <input className={field} value={name} onChange={e => setName(e.target.value)} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Start Date</label>
            <input type="date" className={field} value={dateStart} onChange={e => setDateStart(e.target.value)} />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">End Date</label>
            <input type="date" className={field} value={dateEnd} onChange={e => setDateEnd(e.target.value)} />
          </div>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Location</label>
          <input
            className={field}
            value={location}
            onChange={e => setLocation(e.target.value)}
            placeholder="e.g. Cherry Hill East HS"
            disabled={!tour}
            title={!tour ? 'Create a tournament record first' : undefined}
          />
          {!tour && <p className="text-[10px] text-slate-400 mt-0.5">Available after creating a tournament record</p>}
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Point Value</label>
          <select className={field} value={pointValue} onChange={e => setPointValue(e.target.value)}>
            <option value="">— none —</option>
            {[1, 5, 10, 15, 20].map(v => <option key={v} value={v}>{v} pts</option>)}
          </select>
        </div>
        {/* the data line (Kyle 2026-12-03): what the point value is judged on */}
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Data {data.data_line?.projected && <span className="font-normal text-slate-400">· projected from its teams (not wrestled yet)</span>}</label>
          {data.data_line ? (
            <div className={`flex flex-wrap gap-x-3 gap-y-1 border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs ${data.data_line.projected ? 'italic' : ''}`}>
              <span><b>{data.data_line.teams}</b> teams</span>
              <span><b>{data.data_line.wrestlers}</b> NJ wrestlers</span>
              <span><b>{data.data_line.district_champs}</b> district champs</span>
              <span><b>{data.data_line.region_top4}</b> region top 4</span>
              <span><b>{data.data_line.state_qualifiers}</b> state qualifiers</span>
              {data.data_line.state_placers != null && <span><b>{data.data_line.state_placers}</b> state placers</span>}
            </div>
          ) : <p className="text-xs text-slate-400">No data yet (add its teams).</p>}
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Event Type</label>
          <select className={field} value={eventType} onChange={e => setEventType(e.target.value as 'tournament' | 'dual_tournament' | 'jamboree')}>
            <option value="tournament">Tournament</option>
            <option value="dual_tournament">Dual tournament</option>
            {gender === 'F' && <option value="jamboree">Jamboree</option>}{/* boys have no jamborees */}
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Notes</label>
          <textarea className={`${field} h-20 resize-y`} value={notes} onChange={e => setNotes(e.target.value)} />
        </div>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="flex items-center gap-3">
        <button
          onClick={handleSave}
          disabled={saving}
          className="px-4 py-2 bg-black text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-40 transition-colors flex items-center gap-2"
        >
          {saving ? <><Spinner /> Saving…</> : 'Save changes'}
        </button>
        {saved && <span className="text-sm text-green-600">Saved</span>}
      </div>

      {/* Read-only info */}
      <div className="border-t border-slate-200 pt-4 space-y-2 text-xs text-slate-500">
        <p><span className="font-semibold">Season:</span> {reg.season}</p>
        <p><span className="font-semibold">Gender:</span> {reg.gender === 'M' ? 'Boys' : 'Girls'}</p>
        {tour && <p><span className="font-semibold">Format:</span> {tour.source_format ?? '—'}</p>}
        {tour && <p><span className="font-semibold">Type:</span> {tour.tournament_type ?? '—'}</p>}
        {reg.in_season_tournament_id && (
          <p><span className="font-semibold">Tournament ID:</span> <code className="bg-slate-100 px-1">{reg.in_season_tournament_id}</code></p>
        )}
      </div>

      {tour && reg.in_season_tournament_id && <CompleteButton gender={gender} tid={reg.in_season_tournament_id} at={tour.completed_at ?? null} onChanged={onRefresh} />}

      {tour && reg.in_season_tournament_id && <OosCheck gender={gender} tid={reg.in_season_tournament_id} name={reg.name} on={!!tour.is_oos || tour.tournament_type === 'outside' || (!!(reg as { state?: string | null }).state && (reg as { state?: string | null }).state !== 'NJ')} onChanged={onRefresh} />}

      {/* inactive for this season (Kyle 2026-12-13): a check with a confirm; the record stays and can be put back */}
      {tour && reg.in_season_tournament_id && <InactiveCheck gender={gender} tid={reg.in_season_tournament_id} name={reg.name} season={reg.season} at={tour.inactive_at ?? null} onChanged={onRefresh} />}

      {/* add / edit the director, at the bottom (Kyle 2026-12-13); once saved it shows under the tournament's name */}
      <DirectorFields gender={gender} tid={reg.in_season_tournament_id ?? null} />
    </div>
  )
}

// ── Schools Tab ───────────────────────────────────────────────────────────────

type PasteRow = {
  raw: string                      // the school as pasted
  code: string | null              // its bracket code (Flo's Teams page)
  state: string | null             // its state as pasted
  pick: number | 'new' | null      // a school on file, a new out-of-state school, or left off
  sure: boolean
  newName: string                  // the new school's name (without the state tag), editable
  newState: string
  options: { id: number; name: string }[]
}

/** one pasted line → the school name on it: numbering, a second column and a trailing ", NJ" are dropped */
function teamNameOf(line: string): string {
  const cell = line.split('\t').map(c => c.trim()).find(c => /[A-Za-z]{2}/.test(c)) ?? ''
  return cell.replace(/^\s*\d+\s*[.)\-:]?\s+/, '').replace(/,\s*NJ\s*$/i, '').replace(/\s+/g, ' ').trim()
}

/** the pasted team list: Flo's Teams page (a code line, then "School, NJ (12)") gives name + state + bracket code and
 *  the rest of the page is ignored; anything else is read as one school per line */
function readTeamPaste(text: string): { name: string; code: string | null; state: string | null }[] {
  const lines = text.replace(/[`’]/g, "'").split('\n').map(l => l.trim())
  const flo = lines.map((l, i) => ({ m: /^(.+?)\s*,\s*([A-Z]{2})\s*\(\d+\)$/.exec(l), i })).filter(x => x.m)
  const out: { name: string; code: string | null; state: string | null }[] = []
  if (flo.length) {
    for (const { m, i } of flo) {
      let j = i - 1
      while (j >= 0 && !lines[j]) j--
      const code = j >= 0 && /^[A-Za-z0-9&.\-]{1,8}$/.test(lines[j]) ? lines[j] : null
      out.push({ name: m![1].replace(/\s+/g, ' ').trim(), code, state: m![2] })
    }
  } else for (const l of lines) { const name = teamNameOf(l); if (name) out.push({ name, code: null, state: null }) }
  // Flo lists a school twice when it has two codes (BRAR / BrAr): both lines are kept, for both codes
  return out.filter((t, i) => out.findIndex(x => x.name === t.name && x.code === t.code && x.state === t.state) === i)
}

/** out-of-state schools are on file without "HS" / "High School" ("Barnesville (OH)") */
const plainName = (n: string) => n.replace(/\s+(high\s+school|h\.?\s?s\.?)\s*$/i, '').trim() || n
const stateOfSchool = (displayName: string) => /[(\s,]([A-Z]{2})\)$/.exec(displayName)?.[1] ?? null

/** Paste the tournament's team list (full names) before the bracket: each line is matched to a school, checked, then
 *  added. A school from another state that isn't on file is made as a new out-of-state school (Kyle 2026-12-12). */
function PasteTeams({ tid, gender, onTeam, onAdded }: { tid: string; gender: 'M' | 'F'; onTeam: Set<number>; onAdded: () => void }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [rows, setRows] = useState<PasteRow[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg]   = useState<string | null>(null)
  const edit = (i: number, patch: Partial<PasteRow>) => setRows(rs => rs!.map((x, j) => (j === i ? { ...x, ...patch } : x)))

  async function match() {
    const teams = readTeamPaste(text)
    if (!teams.length) return
    // a school from another state is looked up the way it is on file: "Name (ST)"
    const ask = (t: { name: string; state: string | null }) => (t.state && t.state !== 'NJ' ? `${plainName(t.name)} (${t.state})` : t.name)
    setBusy(true); setMsg(null)
    try {
      const d = await (await fetch('/api/admin/match-schools', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ names: [...new Set(teams.map(ask))], gender }) })).json()
      if (d.error) throw new Error(d.error)
      type M = { rawName: string; schoolId: number | null; displayName: string | null; confidence: string; alternates: { schoolId: number; displayName: string }[] }
      const res = (d.results ?? []) as M[]
      setRows(teams.map(t => {
        const m = res.find(x => x.rawName === ask(t))
        const away = !!t.state && t.state !== 'NJ'
        // a team from another state only matches a school on file in that same state, never an NJ school of the same name
        const fits = (name: string) => !away || stateOfSchool(name) === t.state
        const sure = !!m && m.schoolId != null && !!m.displayName && ['exact', 'high', 'oos'].includes(m.confidence) && fits(m.displayName)
        const options = [...(m?.schoolId != null && m.displayName ? [{ id: m.schoolId, name: m.displayName }] : []), ...(m?.alternates ?? []).map(a => ({ id: a.schoolId, name: a.displayName }))]
          .filter((o, i, all) => all.findIndex(x => x.id === o.id) === i).filter(o => fits(o.name))
        return { raw: t.name, code: t.code, state: t.state, pick: sure ? m!.schoolId : away ? 'new' as const : null, sure, newName: plainName(t.name), newState: t.state ?? '', options }
      }))
    } catch (e) { setMsg(`Error: ${String(e)}`) } finally { setBusy(false) }
  }

  const all = rows ?? []
  const onFile = all.filter(r => typeof r.pick === 'number')
  const fresh = all.filter(r => r.pick === 'new')
  const freshOpen = fresh.filter(r => !r.newState || r.newName.trim().length < 2)

  async function add() {
    if (!onFile.length && !fresh.length) return
    setBusy(true); setMsg(null)
    try {
      const d = await (await fetch('/api/admin/tournament-detail', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
        gender, action: 'add_participants', in_season_tournament_id: tid,
        school_ids: [...new Set(onFile.map(r => r.pick as number))],
        codes: onFile.filter(r => r.code).map(r => ({ code: r.code, school_id: r.pick })),
        new_oos: fresh.map(r => ({ name: r.newName.trim(), state: r.newState, printed: r.raw, code: r.code })),
      }) })).json()
      if (d.error) throw new Error(d.error)
      const left = all.filter(r => r.pick == null)
      setMsg(`Added ${d.added} school${d.added === 1 ? '' : 's'}${d.created ? ` (${d.created} new out-of-state school${d.created === 1 ? '' : 's'} made)` : ''}${d.already ? ` · ${d.already} already on the list` : ''}${d.codes ? ` · ${d.codes} bracket codes kept for this tournament (${d.codesSaved} new)` : ''}${d.codesTaken?.length ? ` · ${d.codesTaken.length} code${d.codesTaken.length === 1 ? '' : 's'} used by two teams here, to pick on the Seed step: ${d.codesTaken.join(', ')}` : ''}${d.codesOff ? ' · the bracket codes were NOT kept: run docs/migrations/20261212_tournament_codes.sql, then paste again' : ''}${left.length ? ` · ${left.length} left off (below)` : ''}`)
      setRows(left.length ? left : null); if (!left.length) setText('')
      onAdded()
    } catch (e) { setMsg(`Error: ${String(e)}`) } finally { setBusy(false) }
  }

  if (!open) return <button onClick={() => setOpen(true)} className="px-3 py-1.5 text-xs font-medium border border-slate-300 hover:bg-slate-50 transition-colors">Paste a team list</button>
  return (
    <div className="border border-slate-300 p-3 space-y-2 max-w-4xl">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-slate-800">Paste a team list</p>
        <button onClick={() => { setOpen(false); setRows(null); setMsg(null) }} className="text-xs text-slate-500 underline">Close</button>
      </div>
      <p className="text-xs text-slate-600">Copy the whole Teams page from FloWrestling and paste it here: the schools, their states and their bracket codes are read, the rest of the page is ignored. The codes are used for this tournament only and forgotten when it ends. A plain list (one school per line) works too. A long list can go in a page at a time. Do this before the bracket, so its codes match on their own.</p>
      <textarea value={text} onChange={e => { setText(e.target.value); setRows(null) }} rows={6} placeholder={'CACA\nCamden Catholic, NJ (15)\n\nDELS\nDelsea, NJ (18)\n…'} className="w-full border border-slate-300 px-2 py-1.5 text-sm" />
      {!rows && <button onClick={match} disabled={busy || !text.trim()} className="px-3 py-1.5 text-xs font-medium bg-black text-white disabled:opacity-40">{busy ? 'Matching…' : 'Match schools'}</button>}
      {rows && (
        <>
          <p className="text-xs text-slate-600">{all.length} lines: <b>{onFile.length}</b> on file · <b className="text-sky-800">{fresh.length}</b> new out-of-state schools to make · <b className="text-amber-800">{all.length - onFile.length - fresh.length}</b> to pick or leave off</p>
          <table className="w-full text-sm border border-slate-200">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="text-left px-3 py-1 text-xs font-semibold text-slate-500 uppercase">Code</th>
                <th className="text-left px-3 py-1 text-xs font-semibold text-slate-500 uppercase">Pasted</th>
                <th className="text-left px-3 py-1 text-xs font-semibold text-slate-500 uppercase">School</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r, i) => (
                <tr key={i} className={r.pick == null ? 'bg-amber-50' : r.pick === 'new' ? 'bg-sky-50' : ''}>
                  <td className="px-3 py-1 font-mono text-xs">{r.code ?? ''}</td>
                  <td className="px-3 py-1">{r.raw}{r.state ? <span className="text-slate-400">, {r.state}</span> : null}</td>
                  <td className="px-3 py-1">
                    <select value={r.pick ?? ''} onChange={e => edit(i, { pick: e.target.value === 'new' ? 'new' : e.target.value ? Number(e.target.value) : null })} className="border border-slate-300 px-1 py-0.5 text-sm max-w-full">
                      <option value="">— leave off —</option>
                      {r.options.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
                      <option value="new">+ New out-of-state school…</option>
                    </select>
                    {r.pick === 'new' && (
                      <span className="ml-2 inline-flex items-center gap-1">
                        <input value={r.newName} onChange={e => edit(i, { newName: e.target.value })} className="w-52 border border-slate-300 px-1 py-0.5 text-sm" />
                        <select value={r.newState} onChange={e => edit(i, { newState: e.target.value })} className="border border-slate-300 px-1 py-0.5 text-sm">
                          <option value="">State…</option>
                          {US_STATES.map(st => <option key={st} value={st}>{st}</option>)}
                        </select>
                      </span>
                    )}
                    {r.pick === 'new' && r.options.length > 0 && <div className="mt-0.5 text-xs text-amber-800">Close name on file: {r.options.slice(0, 3).map(o => o.name).join(' · ')}. If it&apos;s the same school, pick it from the list.</div>}
                    {typeof r.pick === 'number' && onTeam.has(r.pick) && <span className="ml-2 text-xs text-slate-400">already on the list</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-xs text-slate-500">Blue rows aren&apos;t on file: each is made as a new out-of-state school with the name and state shown (fix a misspelling here first). If one of them is on file under another name, pick it from its list instead.</p>
          <button onClick={add} disabled={busy || (!onFile.length && !fresh.length) || freshOpen.length > 0} className="px-3 py-1.5 text-xs font-medium bg-black text-white disabled:opacity-40">{busy ? 'Adding…' : `Add ${onFile.length + fresh.length} school${onFile.length + fresh.length === 1 ? '' : 's'}${fresh.length ? ` (${fresh.length} new)` : ''}`}</button>
          {freshOpen.length > 0 && <span className="ml-2 text-xs text-amber-700">Give every new school a name and a state first.</span>}
        </>
      )}
      {msg && <p className={`text-xs ${msg.startsWith('Error') ? 'text-red-600' : 'text-green-700'}`}>{msg}</p>}
    </div>
  )
}

function SchoolsTab({ data, onRefresh }: { data: DetailData; onRefresh: () => void }) {
  const { gender } = useAdminGender()
  const tid = data.registry.in_season_tournament_id
  const [search, setSearch]           = useState('')
  const [searchResults, setSearchRes] = useState<{ id: number; display_name: string }[]>([])
  const [searching, setSearching]     = useState(false)
  const [removing, setRemoving]       = useState<number | null>(null)
  const [syncing, setSyncing]         = useState(false)
  const [syncMsg, setSyncMsg]         = useState<string | null>(null)

  async function syncFromBouts() {
    if (!tid) return
    setSyncing(true); setSyncMsg(null)
    try {
      const res = await fetch('/api/admin/tournament-detail', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gender, action: 'sync_participants_from_bouts', in_season_tournament_id: tid }),
      })
      const d = await res.json()
      if (d.error) throw new Error(d.error)
      setSyncMsg(`Synced ${d.synced} schools from bouts`)
      onRefresh()
    } catch (e) {
      setSyncMsg(`Error: ${String(e)}`)
    } finally {
      setSyncing(false)
    }
  }

  useEffect(() => {
    if (search.length < 2) { setSearchRes([]); return }
    const t = setTimeout(async () => {
      setSearching(true)
      // NJSIAA schools first, then the out-of-state schools on file ("Name (ST)")
      const [d, o] = await Promise.all(['', '&oos=true'].map(x => fetch(`/api/admin/search-schools?q=${encodeURIComponent(search)}${x}`).then(r => r.json()).catch(() => ({}))))
      setSearchRes([...(d.schools ?? []), ...(o.schools ?? [])])
      setSearching(false)
    }, 300)
    return () => clearTimeout(t)
  }, [search])

  async function addSchool(schoolId: number) {
    if (!tid) return
    await fetch('/api/admin/tournament-detail', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gender, action: 'add_participant', in_season_tournament_id: tid, school_id: schoolId }),
    })
    setSearch(''); setSearchRes([])
    onRefresh()
  }

  // a school outside NJSIAA that isn't on file: made with its state, then added
  const [oosOpen, setOosOpen] = useState(false)
  const [oosState, setOosState] = useState('')
  const [oosMsg, setOosMsg] = useState<string | null>(null)
  async function addOos() {
    if (!tid || !oosState || search.trim().length < 2) return
    setSearching(true); setOosMsg(null)
    try {
      const d = await (await fetch('/api/admin/tournament-detail', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gender, action: 'add_oos_participant', in_season_tournament_id: tid, name: search.trim(), state: oosState }),
      })).json()
      if (d.error) throw new Error(d.error)
      setOosMsg(`Added ${d.school.display_name}`)
      setSearch(''); setSearchRes([]); setOosOpen(false); setOosState('')
      onRefresh()
    } catch (e) { setOosMsg(`Error: ${e instanceof Error ? e.message : String(e)}`) } finally { setSearching(false) }
  }

  async function removeSchool(schoolId: number) {
    if (!tid) return
    setRemoving(schoolId)
    await fetch('/api/admin/tournament-detail', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gender, action: 'remove_participant', in_season_tournament_id: tid, school_id: schoolId }),
    })
    setRemoving(null)
    onRefresh()
  }

  if (!tid) {
    return (
      <div className="py-8 text-center space-y-3">
        <p className="text-sm text-slate-500">No tournament record linked yet.</p>
        <p className="text-xs text-slate-400">Go to the <strong>Overview</strong> tab and click <em>Create tournament record</em> to enable school management.</p>
      </div>
    )
  }

  const { participants } = data

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <p className="text-sm text-slate-600">{participants.length} school{participants.length !== 1 ? 's' : ''} participating</p>
        {data.bout_count > 0 && (
          <div className="flex items-center gap-2">
            <button
              onClick={syncFromBouts}
              disabled={syncing}
              className="px-3 py-1.5 text-xs font-medium border border-slate-300 hover:bg-slate-50 disabled:opacity-40 transition-colors"
            >
              {syncing ? 'Syncing…' : 'Sync from bouts'}
            </button>
            {syncMsg && <span className={`text-xs ${syncMsg.startsWith('Error') ? 'text-red-600' : 'text-green-700'}`}>{syncMsg}</span>}
          </div>
        )}
      </div>

      <PasteTeams tid={tid} gender={gender} onTeam={new Set(participants.map(p => p.school_id))} onAdded={onRefresh} />

      {/* Search to add */}
      <div className="relative max-w-sm">
        <input
          className="w-full text-sm border border-slate-300 px-3 py-2 focus:outline-none focus:ring-1 focus:ring-black"
          placeholder="Search schools to add…"
          value={search}
          onChange={e => { setSearch(e.target.value); setOosOpen(false); setOosMsg(null) }}
        />
        {searching && <span className="absolute right-3 top-2.5"><Spinner /></span>}
        {oosMsg && <p className={`mt-1 text-xs ${oosMsg.startsWith('Error') ? 'text-red-600' : 'text-green-700'}`}>{oosMsg}</p>}
        {search.trim().length >= 2 && (
          <div className="absolute z-10 w-full bg-white border border-slate-300 shadow-lg max-h-64 overflow-y-auto">
            {searchResults.map(s => (
              <button
                key={s.id}
                onClick={() => addSchool(s.id)}
                className="w-full text-left px-3 py-2 text-sm hover:bg-blue-50 transition-colors"
              >
                {s.display_name}
              </button>
            ))}
            {!oosOpen ? (
              <button onClick={() => setOosOpen(true)} className="w-full text-left px-3 py-2 text-sm border-t border-slate-200 text-slate-600 hover:bg-amber-50 transition-colors">
                + Add &ldquo;{search.trim()}&rdquo; as a new out-of-state school
              </button>
            ) : (
              <div className="border-t border-slate-200 bg-amber-50 px-3 py-2 space-y-1.5">
                <p className="text-xs text-slate-700">New out-of-state school <b>{search.trim()}</b>. Check the list above first so it isn&apos;t made twice. A New Jersey school outside the NJSIAA (a prep school) takes NJ.</p>
                <div className="flex items-center gap-2">
                  <select value={oosState} onChange={e => setOosState(e.target.value)} className="border border-slate-300 px-1 py-1 text-sm">
                    <option value="">State…</option>
                    {US_STATES.map(st => <option key={st} value={st}>{st}</option>)}
                  </select>
                  <button onClick={addOos} disabled={!oosState || searching} className="px-3 py-1 text-xs font-medium bg-black text-white disabled:opacity-40">Add{oosState ? ` ${search.trim()} (${oosState})` : ''}</button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Participant list */}
      {participants.length === 0 ? (
        <p className="text-sm text-slate-400">No schools added yet. Search above to add.</p>
      ) : (
        <div className="border border-slate-200 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="text-left px-4 py-2 text-xs font-semibold text-slate-500 uppercase">School</th>
                <th className="text-left px-4 py-2 text-xs font-semibold text-slate-500 uppercase">Added Via</th>
                <th className="w-10"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {participants.map(p => (
                <tr key={p.school_id} className="hover:bg-slate-50 transition-colors">
                  <td className="px-4 py-2">{p.schools?.display_name ?? `School #${p.school_id}`}</td>
                  <td className="px-4 py-2 text-slate-400 text-xs">{p.added_via}</td>
                  <td className="px-4 py-2">
                    <button
                      onClick={() => removeSchool(p.school_id)}
                      disabled={removing === p.school_id}
                      className="text-slate-300 hover:text-red-500 text-xs transition-colors disabled:opacity-40"
                    >
                      ✕
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

// ── Seeds Tab ─────────────────────────────────────────────────────────────────

function SeedsTab({ data, onRefresh }: { data: DetailData; onRefresh: () => void }) {
  const { gender } = useAdminGender()
  const tid = data.registry.in_season_tournament_id
  const [pasteText, setPasteText] = useState('')
  const [parsed, setParsed]       = useState<Array<{ weight_class: number; seed: number; wrestler_name_raw: string; school_name_raw: string }> | null>(null)
  const [saving, setSaving]       = useState(false)
  const [msg, setMsg]             = useState<string | null>(null)

  function parseSeedText(text: string) {
    const lines = text.trim().split('\n')
    const rows: Array<{ weight_class: number; seed: number; wrestler_name_raw: string; school_name_raw: string }> = []
    let currentWeight = 0

    for (const raw of lines) {
      const line = raw.trim()
      if (!line) continue

      // Weight class header: "106", "106 lbs", "106 pounds"
      const weightMatch = line.match(/^(\d{2,3})(?:\s*(?:lbs?|pounds?))?\.?$/)
      if (weightMatch) {
        currentWeight = parseInt(weightMatch[1])
        continue
      }

      // Seed line: "1 Wrestler Name, School" or "1. Wrestler Name (School)"
      const seedMatch = line.match(/^(\d+)[.\s]+(.+?)(?:[,(]\s*(.+?)[\s,)]*)?$/)
      if (seedMatch && currentWeight > 0) {
        const seed = parseInt(seedMatch[1])
        const name = seedMatch[2]?.trim() ?? ''
        const school = seedMatch[3]?.trim() ?? ''
        if (name) rows.push({ weight_class: currentWeight, seed, wrestler_name_raw: name, school_name_raw: school })
      }
    }
    return rows
  }

  function handlePreview() {
    const rows = parseSeedText(pasteText)
    setParsed(rows)
    setMsg(rows.length > 0 ? null : 'No seeds detected. Check format.')
  }

  async function handleSave() {
    if (!parsed || !tid) return
    setSaving(true); setMsg(null)
    try {
      const res = await fetch('/api/admin/tournament-detail', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gender, action: 'save_seeds', in_season_tournament_id: tid, seeds: parsed }),
      })
      const d = await res.json()
      if (d.error) throw new Error(d.error)
      setMsg(`✓ Saved ${d.count} seeds`)
      setPasteText(''); setParsed(null)
      onRefresh()
    } catch (e) {
      setMsg(`Error: ${String(e)}`)
    } finally {
      setSaving(false)
    }
  }

  if (!tid) {
    return (
      <div className="py-8 text-center text-sm text-slate-500">
        Import tournament bracket data first before adding seeds.
      </div>
    )
  }

  // Group existing seeds by weight class
  const byWeight = data.seeds.reduce<Record<number, Seed[]>>((acc, s) => {
    if (!acc[s.weight_class]) acc[s.weight_class] = []
    acc[s.weight_class].push(s)
    return acc
  }, {})

  const weightClasses = Object.keys(byWeight).map(Number).sort((a, b) => a - b)

  return (
    <div className="space-y-6">
      {/* Existing seeds */}
      {weightClasses.length > 0 && (
        <div className="space-y-3">
          {weightClasses.map(wc => (
            <div key={wc} className="border border-slate-200">
              <div className="bg-slate-50 border-b border-slate-200 px-3 py-1.5">
                <span className="text-xs font-bold text-slate-700">{wc} lbs</span>
              </div>
              <table className="w-full text-xs">
                <tbody className="divide-y divide-slate-100">
                  {byWeight[wc].sort((a, b) => a.seed - b.seed).map(s => (
                    <tr key={s.id} className="px-3 py-1.5">
                      <td className="px-3 py-1.5 tabular-nums text-slate-400 w-8">#{s.seed}</td>
                      <td className="px-3 py-1.5 font-medium text-slate-800">{s.wrestler_name_raw}</td>
                      <td className="px-3 py-1.5 text-slate-500">{s.school_name_raw || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      )}

      {/* Import seeds */}
      <div className="border border-slate-200 p-4 space-y-3">
        <h3 className="text-sm font-semibold text-slate-800">Import Seeds from Text</h3>
        <p className="text-xs text-slate-500">
          Paste seeds in the format below. Weight class headers followed by numbered seed lines.
        </p>
        <pre className="text-[10px] bg-slate-50 border border-slate-200 p-2 text-slate-600">
{`106
1 Wrestler Name, School Name
2 Wrestler Name, School Name

113
1 Wrestler Name, School Name`}
        </pre>
        <textarea
          className="w-full h-48 text-xs font-mono border border-slate-300 p-3 focus:outline-none focus:ring-1 focus:ring-black resize-y"
          placeholder="Paste seeds here…"
          value={pasteText}
          onChange={e => { setPasteText(e.target.value); setParsed(null) }}
        />
        <div className="flex items-center gap-3">
          <button
            onClick={handlePreview}
            disabled={!pasteText.trim()}
            className="px-3 py-1.5 text-xs font-medium border border-black hover:bg-slate-50 disabled:opacity-40 transition-colors"
          >
            Preview
          </button>
          {parsed && parsed.length > 0 && (
            <button
              onClick={handleSave}
              disabled={saving}
              className="px-3 py-1.5 text-xs font-medium bg-black text-white hover:bg-slate-800 disabled:opacity-40 transition-colors"
            >
              {saving ? 'Saving…' : `Save ${parsed.length} seeds (replaces existing)`}
            </button>
          )}
          {msg && <span className={`text-xs ${msg.startsWith('Error') ? 'text-red-600' : 'text-green-700'}`}>{msg}</span>}
        </div>

        {parsed && parsed.length > 0 && (
          <div className="overflow-x-auto max-h-64 overflow-y-auto">
            <table className="w-full text-xs border border-slate-200">
              <thead className="bg-slate-50 sticky top-0">
                <tr>
                  <th className="text-left px-2 py-1 font-medium text-slate-500">Wt</th>
                  <th className="text-left px-2 py-1 font-medium text-slate-500">Seed</th>
                  <th className="text-left px-2 py-1 font-medium text-slate-500">Wrestler</th>
                  <th className="text-left px-2 py-1 font-medium text-slate-500">School</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {parsed.map((s, i) => (
                  <tr key={i}>
                    <td className="px-2 py-1 tabular-nums">{s.weight_class}</td>
                    <td className="px-2 py-1 tabular-nums text-slate-400">#{s.seed}</td>
                    <td className="px-2 py-1">{s.wrestler_name_raw}</td>
                    <td className="px-2 py-1 text-slate-500">{s.school_name_raw || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

// ── Bracket Tab ───────────────────────────────────────────────────────────────

function BracketTab({ data, onRefresh }: { data: DetailData; onRefresh: () => void }) {
  const tid = data.registry.in_season_tournament_id

  if (!tid) {
    return (
      <div className="p-6 border border-dashed border-slate-300 text-center space-y-3">
        <p className="text-sm text-slate-600">No tournament record linked yet.</p>
        <p className="text-xs text-slate-400">
          Go to the <strong>Overview</strong> tab and click <em>Create tournament record</em> first.
        </p>
      </div>
    )
  }

  return <BracketTabBody tid={tid} bouts={data.bout_count ?? 0} gender={data.registry.gender === 'F' ? 'F' : 'M'} onChanged={onRefresh} />
}

/** The Bracket tab shows the bracket the site shows: built from the saved seeds and the results file, nothing made up
 *  (Kyle 2026-12-13: the old manual builder here made a 32-man template with a "Round 2" for a 16-man bracket whenever a
 *  weight had more than 8 seeds; it never read the draw or the CSV). The old builder stays behind a link, for a
 *  tournament entered by hand. */
type PendingResults = { bouts: number; file: string | null; by: string | null; at: string; weights: number[]; brackets: Record<number, WeightBracket>; live: number }
function BracketTabBody({ tid, bouts, gender, onChanged }: { tid: string; bouts: number; gender: 'M' | 'F'; onChanged: () => void }) {
  const [old, setOld] = useState(false)
  // results held from the Results step: drawn here, live only after Confirm (Kyle 2026-12-13: "hold back everything
  // until i confirm the bracket")
  const [pend, setPend] = useState<{ pending: PendingResults | null; ready: boolean; look?: BracketLook } | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const loadPending = useCallback(() => { fetch(`/api/admin/tournament-intake?gender=${gender}&tid=${tid}&pending=1`).then(r => r.json()).then(setPend).catch(() => setPend({ pending: null, ready: true })) }, [gender, tid])
  useEffect(() => { loadPending() }, [loadPending])
  const act = async (action: 'confirm_results' | 'discard_results') => {
    const p = pend?.pending; if (!p) return
    if (action === 'confirm_results' && !window.confirm(`Put these ${p.bouts} bouts on the site?${p.live ? `\n\nThis tournament already has ${p.live} bouts live: they are replaced by these (the old ones are kept in the activity log).` : ''}`)) return
    if (action === 'discard_results' && !window.confirm(`Throw away the ${p.bouts} held bouts? Nothing on the site changes.`)) return
    setBusy(true); setMsg(null)
    try {
      const d = await (await fetch('/api/admin/tournament-intake', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ gender, tid, action }) })).json()
      if (d.error) setMsg(d.error)
      else { setMsg(action === 'confirm_results' ? `Live: ${d.bouts} bouts · ${d.placements} placements${d.profilesMade ? ` · ${d.profilesMade} new profiles` : ''}.` : 'Discarded. Nothing on the site changed.'); loadPending(); onChanged() }
    } finally { setBusy(false) }
  }
  const p = pend?.pending
  if (p && !old) return (
    <div className="space-y-3">
      <div className="border border-amber-400 bg-amber-50 px-3 py-2 text-sm">
        <p className="font-semibold text-amber-900">Not live yet: {p.bouts} bouts{p.file ? ` from ${p.file}` : ''} are waiting for you to confirm</p>
        <p className="mt-0.5 text-xs text-slate-700">Held {new Date(p.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}. Check each weight below: this is the bracket as it will show. Nothing from this file is on the site, on profiles or in records until you confirm.{p.live ? ` The tournament has ${p.live} bouts live now; confirming replaces them.` : ''}</p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button disabled={busy} onClick={() => act('confirm_results')} className="bg-emerald-700 px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-40">{busy ? 'Working…' : 'Confirm: put it live'}</button>
          <button disabled={busy} onClick={() => act('discard_results')} className="border border-slate-400 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 disabled:opacity-40">Discard</button>
          {msg && <span className="text-xs text-red-700">{msg}</span>}
        </div>
      </div>
      <div className="border border-slate-200 bg-white p-4">
        <TournamentBracketClient tournamentName="Held results" weights={p.weights} brackets={p.brackets} look={pend?.look} />
      </div>
    </div>
  )
  return (
    <div className="space-y-2">
      {msg && <p className="border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs text-emerald-900">{msg}</p>}
      {pend && !pend.ready && <p className="border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs text-amber-900">Holding results until you confirm needs docs/migrations/20261213_tournament_results_pending.sql run in the Supabase SQL editor. Until then the Results step saves nothing.</p>}
      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
        {old
          ? <span>Old manual builder: it makes its own template from the seed count and does not read the bracket PDF or the results CSV. Nothing here shows on the site.</span>
          : <span>This is the bracket as the site shows it: the seeds from the bracket PDF and every bout from the results file, in the rounds the file gives.</span>}
        {!old && <a href={`/tournaments/${tid}/bracket`} target="_blank" rel="noreferrer" className="underline text-sky-700">Open on the site</a>}
        <button onClick={() => setOld(o => !o)} className="ml-auto underline text-slate-500">{old ? 'Back to the bracket' : 'Old manual builder'}</button>
      </div>
      {old ? (
        <div className="border border-slate-200 overflow-hidden" style={{ height: 'calc(100vh - 300px)', minHeight: 520 }}>
          <BracketBuilderView tid={tid} />
        </div>
      ) : bouts > 0 ? (
        <iframe key={tid} src={`/tournaments/${tid}/bracket`} title="Bracket" className="w-full border border-slate-200" style={{ height: 'calc(100vh - 300px)', minHeight: 620 }} />
      ) : (
        <div className="border border-dashed border-slate-300 p-6 text-center text-sm text-slate-600">No results are in yet. Load the bracket PDF on <b>Seed</b>, then the results CSV on <b>Results</b>: the bracket is built from those two and shows here.</div>
      )}
    </div>
  )
}

// ── Scores Tab ────────────────────────────────────────────────────────────────

function ScoresTab({ data, onRefresh }: { data: DetailData; onRefresh: () => void }) {
  const { gender } = useAdminGender()
  const tid = data.registry.in_season_tournament_id
  const isJamboree = data.registry.event_type === 'jamboree'
  const [pasteText, setPasteText] = useState('')
  const [parsed, setParsed]       = useState<Array<{ place: number; school_name: string; score: number }> | null>(null)
  const [saving, setSaving]       = useState(false)
  const [msg, setMsg]             = useState<string | null>(null)
  const [computing, setComputing] = useState(false)
  const [computeMsg, setComputeMsg] = useState<string | null>(null)

  async function handleCompute() {
    if (!tid) return
    setComputing(true); setComputeMsg(null)
    try {
      const res = await fetch('/api/admin/compute-jamboree-scores', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gender, tournament_id: tid }),
      })
      const d = await res.json()
      if (d.error) throw new Error(d.error)
      setComputeMsg(`✓ Computed scores for ${d.inserted} schools`)
      onRefresh()
    } catch (e) {
      setComputeMsg(`Error: ${String(e)}`)
    } finally {
      setComputing(false)
    }
  }

  function parseScoreText(text: string) {
    const lines = text.trim().split('\n')
    const rows: Array<{ place: number; school_name: string; score: number }> = []

    // Try single-line format first: "1 School Name 215.5" or "1. School Name 215.5"
    for (const raw of lines) {
      const line = raw.trim()
      if (!line) continue
      const m = line.match(/^(\d+)[.\s]+(.+?)\s+([\d.]+)\s*$/)
      if (m) rows.push({ place: parseInt(m[1]), school_name: m[2].trim(), score: parseFloat(m[3]) })
    }
    if (rows.length > 0) return rows

    // Multi-line triplet format: place / school / score on separate lines
    const cleaned = lines.map(l => l.trim())
    let i = 0
    while (i < cleaned.length) {
      while (i < cleaned.length && !cleaned[i]) i++
      if (i >= cleaned.length) break
      const placeLine = cleaned[i]
      if (!/^\d{1,2}$/.test(placeLine)) { i++; continue }
      let j = i + 1
      while (j < cleaned.length && !cleaned[j]) j++
      if (j >= cleaned.length || /^\d/.test(cleaned[j])) { i++; continue }
      const schoolLine = cleaned[j]
      let k = j + 1
      while (k < cleaned.length && !cleaned[k]) k++
      if (k >= cleaned.length || !/^\d+(\.\d+)?$/.test(cleaned[k])) { i++; continue }
      rows.push({ place: parseInt(placeLine), school_name: schoolLine.trim(), score: parseFloat(cleaned[k]) })
      i = k + 1
    }
    return rows
  }

  function handlePreview() {
    const rows = parseScoreText(pasteText)
    setParsed(rows)
    setMsg(rows.length > 0 ? null : 'No scores detected. Format: place, school, score')
  }

  async function handleSave() {
    if (!parsed || !tid) return
    setSaving(true); setMsg(null)
    try {
      const res = await fetch('/api/admin/save-team-scores', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tournament_id: tid,
          scores: parsed.map(s => ({ ...s, school_id: null })),
        }),
      })
      const d = await res.json()
      if (d.error) throw new Error(d.error)
      setMsg(`✓ Saved ${d.inserted} team scores${d.unmatched ? `: ${d.unmatched} not matched to a team (pick each one on the Results tab, Team scores box)` : ", every one matched to its team"}`)
      setPasteText(''); setParsed(null)
      onRefresh()
    } catch (e) {
      setMsg(`Error: ${String(e)}`)
    } finally {
      setSaving(false)
    }
  }

  if (!tid) {
    return (
      <div className="py-8 text-center text-sm text-slate-500">
        Import tournament data first to track team scores.
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Existing scores */}
      {data.team_scores.length > 0 && (() => {
        // Jamborees show all schools; tournaments show only NJ-matched schools
        const displayScores = isJamboree
          ? data.team_scores
          : data.team_scores.filter(s => s.school_id !== null)
        if (displayScores.length === 0) return null
        return (
          <div className="border border-slate-200 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="text-left px-4 py-2 text-xs font-semibold text-slate-500 uppercase w-12">Place</th>
                  <th className="text-left px-4 py-2 text-xs font-semibold text-slate-500 uppercase">School</th>
                  <th className="text-right px-4 py-2 text-xs font-semibold text-slate-500 uppercase">Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {displayScores.map(s => (
                  <tr key={s.id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-4 py-2 tabular-nums text-slate-500">{s.place}</td>
                    <td className="px-4 py-2 font-medium text-slate-800">
                      {s.school_name}
                      {isJamboree && s.school_id === null && (
                        <span className="ml-1.5 text-xs text-slate-400">(OOS)</span>
                      )}
                    </td>
                    <td className="px-4 py-2 tabular-nums text-right font-semibold text-slate-900">{s.score}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      })()}

      {/* no standings posted: our own scoring of the saved bouts, posted in one click (Kyle 2026-12-13) */}
      {!isJamboree && tid && data.bout_count > 0 && (data.team_scores.length === 0 || data.team_scores.every(s => Number(s.score) === 0) || data.team_scores.every(s => (s as { source?: string }).source === 'calculated')) && (
        <div className="border border-slate-200 p-4 space-y-2">
          <h3 className="text-sm font-semibold text-slate-800">No standings posted?</h3>
          <p className="text-xs text-slate-500">Scores the tournament from its saved bouts (advancement, bonus and placement points) and posts it, marked as calculated. Pasting the official standings later replaces it.</p>
          <ScoreAndPostButton gender={gender} tid={tid} onDone={onRefresh} />
        </div>
      )}

      {/* Jamboree: compute scores from bouts */}
      {isJamboree && data.bout_count > 0 && (
        <div className="border border-slate-200 p-4 space-y-3">
          <h3 className="text-sm font-semibold text-slate-800">Compute Scores from Bouts</h3>
          <p className="text-xs text-slate-500">
            Automatically tallies team points from imported bouts — Fall/For = 6, TF = 5, MD = 4, Dec = 3.
            {data.team_scores.length > 0 && ' Replaces existing scores.'}
          </p>
          <div className="flex items-center gap-3">
            <button
              onClick={handleCompute}
              disabled={computing}
              className="px-3 py-1.5 text-xs font-medium bg-black text-white hover:bg-slate-800 disabled:opacity-40 transition-colors"
            >
              {computing ? 'Computing…' : data.team_scores.length > 0 ? 'Recompute Scores' : 'Compute Scores'}
            </button>
            {computeMsg && (
              <span className={`text-xs ${computeMsg.startsWith('Error') ? 'text-red-600' : 'text-green-700'}`}>
                {computeMsg}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Import scores */}
      <div className="border border-slate-200 p-4 space-y-3">
        <h3 className="text-sm font-semibold text-slate-800">
          {data.team_scores.length > 0 ? 'Replace Scores from Text' : 'Import Scores from Text'}
        </h3>
        <p className="text-xs text-slate-500">One line per team: <code className="bg-slate-100 px-1">place  School Name  score</code></p>
        <textarea
          className="w-full h-40 text-xs font-mono border border-slate-300 p-3 focus:outline-none focus:ring-1 focus:ring-black resize-y"
          placeholder={`1  Cherry Hill East  215.5\n2  Kingsway  198.0\n3  Southern Regional  185.5`}
          value={pasteText}
          onChange={e => { setPasteText(e.target.value); setParsed(null) }}
        />
        <div className="flex items-center gap-3">
          <button
            onClick={handlePreview}
            disabled={!pasteText.trim()}
            className="px-3 py-1.5 text-xs font-medium border border-black hover:bg-slate-50 disabled:opacity-40 transition-colors"
          >
            Preview
          </button>
          {parsed && parsed.length > 0 && (
            <button
              onClick={handleSave}
              disabled={saving}
              className="px-3 py-1.5 text-xs font-medium bg-black text-white hover:bg-slate-800 disabled:opacity-40 transition-colors"
            >
              {saving ? 'Saving…' : `Save ${parsed.length} scores${data.team_scores.length > 0 ? ' (replaces existing)' : ''}`}
            </button>
          )}
          {msg && <span className={`text-xs ${msg.startsWith('Error') ? 'text-red-600' : 'text-green-700'}`}>{msg}</span>}
        </div>

        {parsed && parsed.length > 0 && (
          <table className="w-full text-xs border border-slate-200">
            <thead className="bg-slate-50">
              <tr>
                <th className="text-left px-2 py-1 font-medium text-slate-500 w-12">Place</th>
                <th className="text-left px-2 py-1 font-medium text-slate-500">School</th>
                <th className="text-right px-2 py-1 font-medium text-slate-500">Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {parsed.map((s, i) => (
                <tr key={i}>
                  <td className="px-2 py-1 tabular-nums text-slate-500">{s.place}</td>
                  <td className="px-2 py-1">{s.school_name}</td>
                  <td className="px-2 py-1 tabular-nums text-right font-semibold">{s.score}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}

// ── Winners Tab ───────────────────────────────────────────────────────────────

function WinnersTab({ data, onRefresh }: { data: DetailData; onRefresh: () => void }) {
  const { gender } = useAdminGender()
  const tid = data.registry.in_season_tournament_id
  const [pasteText, setPasteText] = useState('')
  const [parsed, setParsed]       = useState<Array<{ weight_class: number; place: number; wrestler_name_raw: string; school_name_raw: string }> | null>(null)
  const [saving, setSaving]       = useState(false)
  const [msg, setMsg]             = useState<string | null>(null)

  function parsePlacementText(text: string) {
    const lines = text.trim().split('\n')
    const rows: Array<{ weight_class: number; place: number; wrestler_name_raw: string; school_name_raw: string }> = []
    let currentWeight = 0

    for (const raw of lines) {
      const line = raw.trim()
      if (!line) continue

      const weightMatch = line.match(/^(\d{2,3})(?:\s*(?:lbs?|pounds?))?\.?$/)
      if (weightMatch) {
        currentWeight = parseInt(weightMatch[1])
        continue
      }

      // Place line: "1st Wrestler Name (School)" or "1 Wrestler Name, School"
      const placeMatch = line.match(/^(\d+)(?:st|nd|rd|th)?[.\s]+(.+?)(?:[,(]\s*(.+?)[\s,)]*)?$/)
      if (placeMatch && currentWeight > 0) {
        const place = parseInt(placeMatch[1])
        const name = placeMatch[2]?.trim() ?? ''
        const school = placeMatch[3]?.trim() ?? ''
        if (name && place >= 1 && place <= 8) {
          rows.push({ weight_class: currentWeight, place, wrestler_name_raw: name, school_name_raw: school })
        }
      }
    }
    return rows
  }

  function handlePreview() {
    const rows = parsePlacementText(pasteText)
    setParsed(rows)
    setMsg(rows.length > 0 ? null : 'No placements detected.')
  }

  async function handleSave() {
    if (!parsed || !tid) return
    setSaving(true); setMsg(null)
    try {
      const rows = parsed.map(p => ({ ...p, school_id: null, wrestler_id: null }))
      const res = await fetch('/api/admin/tournament-detail', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gender, action: 'save_placements', in_season_tournament_id: tid, placements: rows }),
      })
      const d = await res.json()
      if (d.error) throw new Error(d.error)
      setMsg(`✓ Saved ${d.count} placements`)
      setPasteText(''); setParsed(null)
      onRefresh()
    } catch (e) {
      setMsg(`Error: ${String(e)}`)
    } finally {
      setSaving(false)
    }
  }

  if (!tid) {
    return (
      <div className="py-8 text-center text-sm text-slate-500">
        Import tournament data first before recording place winners.
      </div>
    )
  }

  // Group by weight class — NJ schools only (school_id IS NOT NULL)
  const njPlacements = data.placements.filter(p => p.school_id !== null)
  const byWeight = njPlacements.reduce<Record<number, Placement[]>>((acc, p) => {
    if (!acc[p.weight_class]) acc[p.weight_class] = []
    acc[p.weight_class].push(p)
    return acc
  }, {})

  const weightClasses = Object.keys(byWeight).map(Number).sort((a, b) => a - b)
  const allWeights = [...new Set([...weightClasses, ...WEIGHT_CLASSES])].sort((a, b) => a - b)

  return (
    <div className="space-y-6">
      {/* Existing placements */}
      {weightClasses.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {weightClasses.map(wc => (
            <div key={wc} className="border border-slate-200">
              <div className="bg-slate-50 border-b border-slate-200 px-3 py-1.5">
                <span className="text-xs font-bold text-slate-700">{wc} lbs</span>
              </div>
              <div className="divide-y divide-slate-100">
                {byWeight[wc].sort((a, b) => a.place - b.place).map(p => (
                  <div key={p.id} className="px-3 py-1.5 flex items-center gap-2 text-xs">
                    <span className="tabular-nums text-slate-400 w-5">{p.place}</span>
                    <span className="font-medium text-slate-800">{p.wrestler_name_raw}</span>
                    <span className="text-slate-400 truncate">{p.school_name_raw}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Import placements */}
      <div className="border border-slate-200 p-4 space-y-3">
        <h3 className="text-sm font-semibold text-slate-800">
          {weightClasses.length > 0 ? 'Replace Placements from Text' : 'Import Placements from Text'}
        </h3>
        <p className="text-xs text-slate-500">Weight class headers, then place lines:</p>
        <pre className="text-[10px] bg-slate-50 border border-slate-200 p-2 text-slate-600">
{`106
1st Wrestler Name (School Name)
2nd Wrestler Name (School Name)
3rd Wrestler Name (School Name)

113
1 Wrestler Name, School Name`}
        </pre>
        <textarea
          className="w-full h-48 text-xs font-mono border border-slate-300 p-3 focus:outline-none focus:ring-1 focus:ring-black resize-y"
          placeholder="Paste placements here…"
          value={pasteText}
          onChange={e => { setPasteText(e.target.value); setParsed(null) }}
        />
        <div className="flex items-center gap-3">
          <button
            onClick={handlePreview}
            disabled={!pasteText.trim()}
            className="px-3 py-1.5 text-xs font-medium border border-black hover:bg-slate-50 disabled:opacity-40 transition-colors"
          >
            Preview
          </button>
          {parsed && parsed.length > 0 && (
            <button
              onClick={handleSave}
              disabled={saving}
              className="px-3 py-1.5 text-xs font-medium bg-black text-white hover:bg-slate-800 disabled:opacity-40 transition-colors"
            >
              {saving ? 'Saving…' : `Save ${parsed.length} placements${weightClasses.length > 0 ? ' (replaces existing)' : ''}`}
            </button>
          )}
          {msg && <span className={`text-xs ${msg.startsWith('Error') ? 'text-red-600' : 'text-green-700'}`}>{msg}</span>}
        </div>

        {parsed && parsed.length > 0 && (
          <div className="overflow-x-auto max-h-48 overflow-y-auto">
            <table className="w-full text-xs border border-slate-200">
              <thead className="bg-slate-50 sticky top-0">
                <tr>
                  <th className="text-left px-2 py-1 font-medium text-slate-500">Wt</th>
                  <th className="text-left px-2 py-1 font-medium text-slate-500">Place</th>
                  <th className="text-left px-2 py-1 font-medium text-slate-500">Wrestler</th>
                  <th className="text-left px-2 py-1 font-medium text-slate-500">School</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {parsed.map((p, i) => (
                  <tr key={i}>
                    <td className="px-2 py-1 tabular-nums">{p.weight_class}</td>
                    <td className="px-2 py-1 tabular-nums text-slate-400">{p.place}</td>
                    <td className="px-2 py-1">{p.wrestler_name_raw}</td>
                    <td className="px-2 py-1 text-slate-500">{p.school_name_raw || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

// ── Main Component ────────────────────────────────────────────────────────────

export function TournamentDetailClient({ registryId }: { registryId: string }) {
  const { gender, side } = useAdminGender()
  const [data, setData]     = useState<DetailData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError]   = useState<string | null>(null)
  // ?tab=seed / results opens that step (the Seed Tournaments / Tournament Results tasks link here)
  const [tab, setTab]       = useState<Tab>(() => {
    const q = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('tab') : null
    return q === 'seeds' ? 'seed' : (['overview', 'schools', 'memorial', 'seed', 'results', 'seeds', 'bracket', 'scores', 'winners'] as const).find(t => t === q) ?? 'overview'
  })
  // a jamboree opens on its results import unless a tab was asked for
  const openedOnce = useRef(false)
  const askedTab = typeof window !== 'undefined' && !!new URLSearchParams(window.location.search).get('tab')

  const load = useCallback(async () => {
    setLoading(true); setError(null)
    try {
      const res = await fetch(`/api/admin/tournament-detail?id=${registryId}&gender=${gender}`)
      const d = await res.json()
      if (d.error) throw new Error(d.error)
      setData(d)
      if (!openedOnce.current && !askedTab && d?.registry?.event_type === 'jamboree') setTab('results')
      openedOnce.current = true
    } catch (e) {
      setError(String(e))
    } finally {
      setLoading(false)
    }
  }, [registryId, gender])

  useEffect(() => { load() }, [load])

  if (loading) return <div className="py-16 text-center text-sm text-slate-400">Loading…</div>
  if (error)   return <div className="py-8 text-sm text-red-600">{error}</div>
  if (!data)   return null

  const reg = data.registry
  const tid = reg.in_season_tournament_id

  const TABS: { id: Tab; label: string; count?: number }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'schools',  label: 'Schools',  count: data.participants.length },
    { id: 'memorial', label: 'Memorial' },
    // the in-season steps (Kyle 2026-12-03): the bracket PDF before, the results CSV after
    { id: 'seed',     label: reg.event_type === 'dual_tournament' ? 'Seed (rank the teams)' : 'Seed (bracket PDF)' },
    { id: 'results',  label: reg.event_type === 'jamboree' ? 'Results (jamboree import)' : 'Results (CSV) + team scores' },
    { id: 'seeds',    label: 'Seeds list', count: data.seeds.length },
    { id: 'bracket',  label: 'Bracket' },
    { id: 'scores',   label: 'Scores',   count: data.team_scores.filter(s => s.school_id !== null).length || data.team_scores.length },
    { id: 'winners',  label: 'Winners',  count: data.placements.filter(p => p.school_id !== null).length || data.placements.length },
  ]

  return (
    <div className="space-y-0">
      {/* Back nav + header */}
      <div className="mb-4">
        <Link href={`/admin/${side}/tournament-hub`} className="text-xs text-slate-400 hover:text-slate-700 transition-colors">
          ← Tournament Hub
        </Link>
      </div>

      <div className="flex items-start justify-between gap-4 mb-6">
        <div>
          <h1 className="text-lg font-bold text-slate-900">{reg.name}{data.tournament?.inactive_at && <span className="ml-2 align-middle bg-slate-700 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">Inactive this season</span>}</h1>
          <DirectorLine gender={reg.gender === 'F' ? 'F' : 'M'} tid={reg.in_season_tournament_id ?? null} />
          <p className="text-xs text-slate-500 mt-0.5">
            {reg.date_start ? fmtDate(reg.date_start) : '—'}
            {reg.date_end && reg.date_end !== reg.date_start ? ` – ${fmtDate(reg.date_end)}` : ''}
            {data.tournament?.location ? ` · ${data.tournament.location}` : ''}
            {' · '}
            {reg.gender === 'M' ? 'Boys' : 'Girls'}
            {' · '}
            {reg.season}
            {reg.point_value ? ` · ${reg.point_value} pts` : ''}
            {tid ? ' · Imported' : ' · Not yet imported'}
          </p>
        </div>
        {tid && (
          <div className="flex gap-2 shrink-0">
            <Link
              href={`/admin/bout-audit?tid=${tid}`}
              className="px-3 py-1.5 text-xs font-medium border border-slate-300 hover:bg-slate-50 transition-colors text-slate-700"
            >
              Bout Audit
            </Link>
            <Link
              href={`/tournaments/${tid}/bracket`}
              target="_blank"
              className="px-3 py-1.5 text-xs font-medium border border-slate-300 hover:bg-slate-50 transition-colors text-slate-700"
            >
              Public Bracket ↗
            </Link>
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="border-b border-slate-200 mb-6">
        <nav className="flex gap-0 -mb-px overflow-x-auto">
          {TABS.map(t => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`px-4 py-2.5 text-sm font-medium border-b-2 whitespace-nowrap transition-colors ${
                tab === t.id
                  ? 'border-black text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300'
              }`}
            >
              {t.label}
              {t.count !== undefined && t.count > 0 && (
                <span className={`ml-1.5 text-[10px] px-1.5 py-0.5 rounded-full ${
                  tab === t.id ? 'bg-slate-200 text-slate-700' : 'bg-slate-100 text-slate-500'
                }`}>
                  {t.count}
                </span>
              )}
            </button>
          ))}
        </nav>
      </div>

      {/* Tab content */}
      <div>
        {tab === 'overview' && <OverviewTab data={data} onRefresh={load} />}
        {tab === 'schools'  && <SchoolsTab  data={data} onRefresh={load} />}
        {tab === 'memorial' && (tid ? <MemorialsClient gender={gender} tid={tid} /> : <p className="text-sm text-slate-500">Create the tournament record first (Overview).</p>)}
        {/* a jamboree has no bracket and no tournament record: its results go in through the jamboree import, here
            (Kyle 2026-12-13: Lady Mustang Melee "won't let anything import") */}
        {reg.event_type === 'jamboree' && tab === 'seed' && <p className="text-sm text-slate-600">A jamboree has no bracket to seed. Its results go in on the <button onClick={() => setTab('results')} className="font-semibold underline">Results</button> tab.</p>}
        {reg.event_type === 'jamboree' && tab === 'results' && (
          <div className="space-y-3">
            <p className="text-sm text-slate-600">Paste the jamboree&apos;s bout lines, or choose its FloWrestling results CSV. Each pair of schools becomes a pairing, and every bout goes on the wrestlers&apos; match lists.</p>
            <ImportJamboreeClientGirls name={reg.name} date={reg.date_start ? `${reg.date_start.slice(5, 7)}/${reg.date_start.slice(8, 10)}/${reg.date_start.slice(0, 4)}` : ''} />
          </div>
        )}
        {reg.event_type !== 'jamboree' && tab === 'seed'     && (tid ? (reg.event_type === 'dual_tournament' ? <TeamRankPanel gender={gender} tid={tid} onSaved={load} /> : <SeedPanel gender={gender} tid={tid} onSaved={load} />) : <p className="text-sm text-slate-500">Create the tournament record first (Overview).</p>)}
        {reg.event_type !== 'jamboree' && tab === 'results'  && (tid ? <ResultsTabs gender={gender} tid={tid} name={reg.name} date={reg.date_start ?? null} registryId={reg.id} byTeam={data.tournament?.source_format === 'school_tracking'} onSaved={load} /> : <p className="text-sm text-slate-500">Create the tournament record first (Overview).</p>)}
        {tab === 'seeds'    && <SeedsTab    data={data} onRefresh={load} />}
        {tab === 'bracket'  && <BracketTab  data={data} onRefresh={load} />}
        {tab === 'scores'   && <ScoresTab   data={data} onRefresh={load} />}
        {tab === 'winners'  && <WinnersTab  data={data} onRefresh={load} />}
      </div>
    </div>
  )
}
