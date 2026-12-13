'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { useSeasons } from '@/components/SeasonsProvider'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useAdminGender } from '@/components/admin/AdminGenderContext'
// parseEventList removed — Add Events now redirects to the unified import tool

// ── Types ─────────────────────────────────────────────────────────────────────

export type HubRow = {
  registry_id:             string
  complete?:               boolean                   // marked complete by hand (its Overview or this list)
  inactive?:               boolean                   // marked inactive for this season (its Overview)
  source_format:           string | null             // 'school_tracking' = no bracket, its results are listed by team
  slate:                   'active' | 'new' | null   // back from last season / first season (src/lib/tournamentSlate.ts)
  name:                    string
  date_start:              string | null
  date_end:                string | null
  event_type:              'tournament' | 'dual_tournament' | 'jamboree'
  schedule:                { status: string; teams: string[] } | null   // its schedule event (src/lib/tournamentSchedule.ts)
  point_value:             number | null
  imported:                boolean
  in_season_tournament_id: string | null
  notes:                   string | null
  has_finals:              boolean | null
  has_3rd_place:           boolean | null
  has_5th_place:           boolean | null
  has_7th_place:           boolean | null
  district_champs:         number | null
  region_top4:             number | null
  state_qualifiers:        number | null
  total_nj_wrestlers:      number | null
  // before it's wrestled: the data line projected from its teams (src/lib/tournamentProjection.ts)
  projection?:             { teams: number; wrestlers: number; district_champs: number; region_top4: number; state_qualifiers: number; state_placers: number } | null
  school_count:            number | null
  bout_count:              number | null
  placement_count:         number | null
  team_score_count:        number | null
  memorial:                { on: boolean; guessed: boolean; honoree: string | null } | null
}

type FilterType   = 'all' | 'tournament' | 'jamboree'
type FilterStatus = 'all' | 'imported' | 'pending'
type FilterSlate  = 'all' | 'active' | 'new' | 'not_set_up'
type NotSetUp     = { id: string; name: string; start_date: string | null; end_date: string | null; is_oos: boolean }

function SlateBadge({ slate, onNew }: { slate: 'active' | 'new' | null; onNew?: () => void }) {
  if (!slate) return null
  if (slate === 'new' && onNew) return (
    <button onClick={onNew} title="Same tournament as one of last season's? Click to merge"
      className="inline-block text-xs font-medium px-1.5 py-0.5 bg-sky-100 text-sky-700 hover:bg-sky-200 underline decoration-dotted">New</button>
  )
  return (
    <span className={`inline-block text-xs font-medium px-1.5 py-0.5 ${slate === 'active' ? 'bg-emerald-100 text-emerald-700' : 'bg-sky-100 text-sky-700'}`}>
      {slate === 'active' ? 'Active' : 'New'}
    </span>
  )
}

/** Merge a New tournament into one of last season's that has no edition this season yet (Kyle 2026-11-16) */
function MergePopup({ row, options, priorSeason, onClose, onMerge }: { row: HubRow; options: NotSetUp[]; priorSeason: string; onClose: () => void; onMerge: (prior: NotSetUp) => Promise<void> }) {
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const list = options.filter(o => o.name.toLowerCase().includes(q.trim().toLowerCase()))
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/30 pt-24" onClick={onClose}>
      <div className="w-full max-w-lg border border-black bg-white p-4 shadow-lg" onClick={e => e.stopPropagation()}>
        <div className="mb-1 flex items-start justify-between gap-3">
          <h3 className="text-sm font-semibold text-slate-900">Merge “{row.name}”</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-800">✕</button>
        </div>
        <p className="mb-3 text-xs text-slate-500">Pick the {priorSeason} tournament it is. It becomes this season&apos;s edition of that tournament (Active), takes its settings, and keeps this season&apos;s name and dates.</p>
        <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder={`Search ${priorSeason} tournaments not set up yet…`}
          className="mb-2 w-full border border-slate-300 px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-black" />
        <ul className="max-h-80 overflow-y-auto border border-slate-200">
          {list.map(o => (
            <li key={o.id}>
              <button disabled={!!busy} onClick={async () => { setBusy(o.id); try { await onMerge(o) } finally { setBusy(null) } }}
                className="flex w-full justify-between gap-3 px-3 py-1 text-left text-sm hover:bg-slate-50 disabled:opacity-40">
                <span className="text-slate-800">{o.name}</span>
                <span className="whitespace-nowrap text-xs text-slate-400">{busy === o.id ? 'Merging…' : fmtDate(o.start_date)}</span>
              </button>
            </li>
          ))}
          {list.length === 0 && <li className="px-3 py-2 text-xs text-slate-400">{options.length ? 'No match.' : `Every ${priorSeason} tournament is already set up.`}</li>}
        </ul>
      </div>
    </div>
  )
}
type SortCol      = 'date_start' | 'name' | 'point_value' | 'region_top4' | 'state_qualifiers' | 'total_nj_wrestlers'

const POINT_OPTIONS = [20, 15, 10, 5, 1] as const
const COL_COUNT = 14

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtDate(iso: string | null): string {
  if (!iso) return '—'
  const [, m, d] = iso.split('-')
  return `${parseInt(m)}/${parseInt(d)}`
}

function monthLabel(ym: string): string {
  const [y, m] = ym.split('-')
  const name = new Date(parseInt(y), parseInt(m) - 1).toLocaleString('default', { month: 'long' })
  return `${name} ${y}`
}

// ── Paste parsers (inline, no dep on TournamentDetailClient) ──────────────────

type SeedRow = { weight_class: number; seed: number; wrestler_name_raw: string; school_name_raw: string }
type ScoreRow = { place: number; school_name: string; score: number; school_id: null }

type ResolvedSeed = SeedRow & {
  school_id:           number | null
  school_display_name: string | null
  school_source:       'alias' | 'name' | 'unmatched'
}

type ResolvedSchool = {
  raw:          string
  school_id:    number | null
  display_name: string | null
  source:       'alias' | 'name' | 'unmatched'
}

function parseSeeds(text: string): SeedRow[] {
  const rows: SeedRow[] = []
  let wc = 0
  for (const raw of text.trim().split('\n')) {
    const line = raw.trim()
    if (!line) continue
    const wcMatch = line.match(/^(\d{2,3})(?:\s*lbs?)?\.?$/)
    if (wcMatch) { wc = parseInt(wcMatch[1]); continue }
    const seedMatch = line.match(/^(\d+)[.\s]+(.+?)(?:[,]\s*(.+))?$/)
    if (seedMatch && wc > 0) {
      rows.push({
        weight_class:      wc,
        seed:              parseInt(seedMatch[1]),
        wrestler_name_raw: seedMatch[2]?.trim() ?? '',
        school_name_raw:   seedMatch[3]?.trim() ?? '',
      })
    }
  }
  return rows
}

function parseScores(text: string): ScoreRow[] {
  const rows: ScoreRow[] = []
  for (const raw of text.trim().split('\n')) {
    const line = raw.trim()
    if (!line) continue
    const m = line.match(/^(\d+)\s+(.+?)\s+([\d.]+)\s*$/)
    if (m) {
      rows.push({ place: parseInt(m[1]), school_name: m[2].trim(), score: parseFloat(m[3]), school_id: null })
    }
  }
  return rows
}

// ── Sub-components ────────────────────────────────────────────────────────────

function TypeBadge({ type }: { type: 'tournament' | 'dual_tournament' | 'jamboree' }) {
  return (
    <span title={type === 'tournament' ? 'Tournament' : type === 'dual_tournament' ? 'Dual tournament' : 'Jamboree'} className={`inline-block text-[10px] font-semibold px-1.5 py-0.5 ${
      type === 'tournament' ? 'bg-indigo-100 text-indigo-700' : type === 'dual_tournament' ? 'bg-amber-100 text-amber-800' : 'bg-teal-100 text-teal-700'
    }`}>
      {type === 'tournament' ? 'T' : type === 'dual_tournament' ? 'DT' : 'J'}
    </span>
  )
}

/** on the schedule: its teams so far (schedules add them as they're imported) */
function ScheduleCell({ s }: { s: HubRow['schedule'] }) {
  if (!s) return <span className="text-[11px] text-slate-400">not on it</span>
  return <span title={s.teams.join(', ') || 'no teams yet'} className={`text-[11px] ${s.status === 'pushed' ? 'text-emerald-700' : 'text-amber-700'}`}>{s.status === 'pushed' ? 'on' : s.status} · {s.teams.length} team{s.teams.length === 1 ? '' : 's'}</span>
}

function StatusBadge({ imported, linked }: { imported: boolean; linked: boolean }) {
  const isImported = imported || linked
  return (
    <span className={`inline-block text-[10px] font-semibold px-1.5 py-0.5 ${
      isImported ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'
    }`}>
      {isImported ? '✓' : 'Pending'}
    </span>
  )
}

function BracketChips({ row }: { row: HubRow }) {
  if (row.has_finals === null) return <span className="text-slate-300 text-xs">—</span>
  const pv = row.point_value
  const tiers = [
    { label: 'F', has: row.has_finals,    needed: pv !== null },
    { label: '3', has: row.has_3rd_place, needed: pv !== null && pv >= 10 },
    { label: '5', has: row.has_5th_place, needed: pv !== null && pv >= 15 },
    { label: '7', has: row.has_7th_place, needed: pv !== null && pv >= 20 },
  ]
  const visible = pv !== null ? tiers.filter(t => t.needed) : tiers.filter(t => t.has)
  if (visible.length === 0) return <span className="text-slate-300 text-xs">—</span>
  return (
    <div className="flex gap-0.5">
      {visible.map(t => (
        <span key={t.label} className={`text-[10px] font-bold px-1 py-0.5 ${
          t.has ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-600'
        }`}>{t.label}</span>
      ))}
    </div>
  )
}

/** Bracket, or no bracket: the results are listed by team only (Kyle 2026-12-13). Saved as the tournament's
 *  source_format ('full_bracket' / 'school_tracking'), which its public page already reads. */
/** Complete / not, set by hand on the list (Kyle 2026-12-13); the same mark as on the tournament's Overview */
function CompleteToggle({ row, gender, onSaved }: { row: HubRow; gender: 'M' | 'F'; onSaved: (on: boolean) => void }) {
  const [busy, setBusy] = useState(false)
  if (!row.in_season_tournament_id) return null
  const set = async () => {
    if (busy) return
    setBusy(true)
    try {
      const r = await fetch('/api/admin/tournament-detail', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gender, action: 'set_complete', in_season_tournament_id: row.in_season_tournament_id, on: !row.complete }) })
      const d = await r.json().catch(() => ({}))
      if (r.ok && !d.error) onSaved(!row.complete); else alert(d.error ?? 'Couldn’t save')
    } finally { setBusy(false) }
  }
  return <button onClick={set} disabled={busy} title={row.complete ? 'Marked complete: click to undo' : 'Mark this tournament complete'} className={`ml-1.5 border px-1.5 py-0.5 text-[10px] font-semibold disabled:opacity-50 ${row.complete ? 'border-emerald-700 bg-emerald-700 text-white' : 'border-slate-300 bg-white text-slate-500 hover:bg-slate-50'}`}>{row.complete ? '✓ Complete' : 'Complete'}</button>
}

function FormatToggle({ row, gender, onSaved }: { row: HubRow; gender: 'M' | 'F'; onSaved: (f: string) => void }) {
  const [busy, setBusy] = useState(false)
  if (!row.in_season_tournament_id || row.event_type !== 'tournament') return null
  const byTeam = row.source_format === 'school_tracking'
  const set = async (f: 'full_bracket' | 'school_tracking') => {
    if (busy || (f === 'school_tracking') === byTeam) return
    setBusy(true)
    try {
      const r = await fetch('/api/admin/tournament-detail', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gender, registry_id: row.registry_id, in_season_tournament_id: row.in_season_tournament_id, source_format: f }) })
      const d = await r.json().catch(() => ({}))
      if (r.ok && !d.error) onSaved(f)
    } finally { setBusy(false) }
  }
  const b = 'px-1.5 py-0.5 text-[10px] font-semibold transition-colors'
  return (
    <div className={`inline-flex border border-slate-300 ${busy ? 'opacity-50' : ''}`} title="Does this tournament have a bracket, or only results listed by team?">
      <button onClick={() => set('full_bracket')} className={`${b} ${!byTeam ? 'bg-black text-white' : 'bg-white text-slate-500 hover:bg-slate-50'}`}>Bracket</button>
      <button onClick={() => set('school_tracking')} className={`${b} border-l border-slate-300 ${byTeam ? 'bg-amber-500 text-white' : 'bg-white text-slate-500 hover:bg-slate-50'}`}>By team</button>
    </div>
  )
}

type SaveState = 'idle' | 'saving' | 'saved' | 'error'

function PointDropdown({ row, onSaved }: { row: HubRow; onSaved: (id: string, value: number | null) => void }) {
  const { gender } = useAdminGender()
  const [saveState, setSaveState] = useState<SaveState>('idle')

  async function handleChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const value = e.target.value === '' ? null : Number(e.target.value) as 1 | 5 | 10 | 15 | 20
    setSaveState('saving')
    try {
      const res = await fetch('/api/admin/tournament-hub', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gender,
          registry_id:             row.registry_id,
          in_season_tournament_id: row.in_season_tournament_id,
          point_value:             value,
        }),
      })
      if (!res.ok) throw new Error()
      onSaved(row.registry_id, value)
      setSaveState('saved')
      setTimeout(() => setSaveState('idle'), 1500)
    } catch {
      setSaveState('error')
      setTimeout(() => setSaveState('idle'), 2000)
    }
  }

  return (
    <div className="flex items-center gap-1">
      <select
        value={row.point_value ?? ''}
        onChange={handleChange}
        disabled={saveState === 'saving'}
        className="text-xs border border-slate-200 bg-white px-1.5 py-1 text-slate-700 focus:outline-none focus:border-slate-400 disabled:opacity-50 w-[72px]"
      >
        <option value="">—</option>
        {POINT_OPTIONS.map(v => <option key={v} value={v}>{v} pts</option>)}
      </select>
      {saveState === 'saving' && <span className="text-[9px] text-slate-400">…</span>}
      {saveState === 'saved'  && <span className="text-[9px] text-emerald-600">✓</span>}
      {saveState === 'error'  && <span className="text-[9px] text-red-600">!</span>}
    </div>
  )
}

// Memorial (Kyle 2026-11-28): checked = a memorial tournament. "guess" = Claude's first guess, not looked at yet:
// OK keeps it as it is; clicking the box changes it. Saved for every season of the tournament.
function MemorialMark({ row, gender, onSaved }: { row: HubRow; gender: 'M' | 'F'; onSaved: (m: HubRow['memorial']) => void }) {
  const [busy, setBusy] = useState(false)
  if (!row.in_season_tournament_id) return <span className="text-slate-300 text-[11px]">—</span>
  const m = row.memorial
  const save = async (on: boolean) => {
    setBusy(true)
    try {
      const res = await fetch('/api/admin/tournament-hub', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'memorial', in_season_tournament_id: row.in_season_tournament_id, gender, on }) })
      if (res.ok) onSaved({ on, guessed: false, honoree: m?.honoree ?? null })
    } finally { setBusy(false) }
  }
  return (
    <span className="flex items-center gap-1 whitespace-nowrap" title={m?.honoree ?? undefined}>
      <input type="checkbox" disabled={busy} checked={!!m?.on} onChange={e => save(e.target.checked)} />
      {m?.guessed && <><span className="text-[10px] text-amber-700">guess</span><button disabled={busy} onClick={() => save(m.on)} className="text-[10px] text-slate-500 underline">ok</button></>}
    </span>
  )
}

function Num({ n }: { n: number | null }) {
  if (n === null) return <span className="text-slate-300">—</span>
  return <span className={n > 0 ? 'font-semibold text-slate-900' : 'text-slate-400'}>{n}</span>
}

// ── Row Expander Panel ────────────────────────────────────────────────────────

function RowExpander({ row, gender, season, onClose, onTidCreated }: { row: HubRow; gender: 'M' | 'F'; season: string; onClose: () => void; onTidCreated: (tid: string) => void }) {
  const { seasons } = useSeasons()
  const router = useRouter()
  const tid = row.in_season_tournament_id
  const [creating, setCreating] = useState(false)
  const [createMsg, setCreateMsg] = useState<string | null>(null)

  // Bout results
  const [boutText,       setBoutText]       = useState('')

  // Seeds
  const [showSeeds,      setShowSeeds]      = useState(false)
  const [seedText,       setSeedText]       = useState('')
  const [seedParsed,     setSeedParsed]     = useState<SeedRow[] | null>(null)
  const [seedResolved,   setSeedResolved]   = useState<ResolvedSeed[] | null>(null)
  const [seedResolving,  setSeedResolving]  = useState(false)
  const [seedSaving,     setSeedSaving]     = useState(false)
  const [seedMsg,        setSeedMsg]        = useState<string | null>(null)

  // Team scores
  const [showScores,     setShowScores]     = useState(false)
  const [scoreText,      setScoreText]      = useState('')
  const [scoreParsed,    setScoreParsed]    = useState<ScoreRow[] | null>(null)
  const [scoreSaving,    setScoreSaving]    = useState(false)
  const [scoreMsg,       setScoreMsg]       = useState<string | null>(null)

  // School list
  const [showSchools,    setShowSchools]    = useState(false)
  const [schoolText,     setSchoolText]     = useState('')
  const [schoolResolved, setSchoolResolved] = useState<ResolvedSchool[] | null>(null)
  const [schoolResolving,setSchoolResolving]= useState(false)
  const [schoolSaving,   setSchoolSaving]   = useState(false)
  const [schoolMsg,      setSchoolMsg]      = useState<string | null>(null)

  function sendToImportHub() {
    if (!boutText.trim()) return
    sessionStorage.setItem('mw_pending_import', JSON.stringify({
      type: 'tournament',
      text: boutText,
      gender,
      seasonId: seasons.find(x => x.label === season)?.id,
      tournament_id:   tid ?? undefined,
      tournament_name: row.name,
      registry_id:     row.registry_id,
    }))
    router.push('/admin/import-rtf')
  }

  async function createTournamentRecord() {
    setCreating(true); setCreateMsg(null)
    try {
      const res = await fetch('/api/admin/tournament-hub', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_tournament_record',
          registry_id: row.registry_id,
          name: row.name,
          date_start: row.date_start,
          date_end: row.date_end,
          season,
          gender,
        }),
      })
      const d = await res.json()
      if (d.error) throw new Error(d.error)
      setCreateMsg('✓ Tournament record created')
      onTidCreated(d.in_season_tournament_id)
    } catch (e) {
      setCreateMsg(`Error: ${String(e)}`)
    } finally {
      setCreating(false)
    }
  }

  async function resolveSeeds() {
    if (!seedParsed?.length) return
    setSeedResolving(true); setSeedMsg(null)

    const uniqueSchools = [...new Set(seedParsed.map(s => s.school_name_raw).filter(Boolean))]
    const schoolMap = new Map<string, { id: number; display_name: string; source: string } | null>()
    for (const name of uniqueSchools) {
      const res = await fetch(`/api/admin/search-schools?q=${encodeURIComponent(name)}&limit=1`)
      const data = await res.json()
      schoolMap.set(name, data.schools?.[0] ?? null)
    }

    setSeedResolved(seedParsed.map(s => {
      const match = s.school_name_raw ? schoolMap.get(s.school_name_raw) : null
      return {
        ...s,
        school_id:           match?.id ?? null,
        school_display_name: match?.display_name ?? null,
        school_source:       (match?.source ?? 'unmatched') as 'alias' | 'name' | 'unmatched',
      }
    }))
    setSeedResolving(false)
  }

  async function saveSeeds() {
    const toSave = seedResolved ?? seedParsed
    if (!tid || !toSave?.length) return
    setSeedSaving(true); setSeedMsg(null)
    try {
      const seeds = toSave.map(s => ({
        weight_class:      s.weight_class,
        seed:              s.seed,
        wrestler_name_raw: s.wrestler_name_raw,
        school_name_raw:   s.school_name_raw,
        school_id:         (s as Partial<ResolvedSeed>).school_id ?? null,
      }))
      const res = await fetch('/api/admin/tournament-detail', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gender, action: 'save_seeds', in_season_tournament_id: tid, seeds }),
      })
      const d = await res.json()
      if (d.error) throw new Error(d.error)
      setSeedMsg(`✓ Saved ${d.count} seeds`)
      setSeedText(''); setSeedParsed(null); setSeedResolved(null)
    } catch (e) {
      setSeedMsg(`Error: ${String(e)}`)
    } finally {
      setSeedSaving(false)
    }
  }

  async function saveScores() {
    if (!tid || !scoreParsed?.length) return
    setScoreSaving(true); setScoreMsg(null)
    try {
      const res = await fetch('/api/admin/save-team-scores', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tournament_id: tid, scores: scoreParsed }),
      })
      const d = await res.json()
      if (d.error) throw new Error(d.error)
      setScoreMsg(`✓ Saved ${scoreParsed.length} scores`)
      setScoreText(''); setScoreParsed(null)
    } catch (e) {
      setScoreMsg(`Error: ${String(e)}`)
    } finally {
      setScoreSaving(false)
    }
  }

  async function resolveSchools() {
    const names = schoolText.trim().split('\n').map(l => l.trim()).filter(Boolean)
    if (!names.length) return
    setSchoolResolving(true); setSchoolMsg(null)

    const resolved: ResolvedSchool[] = []
    for (const raw of names) {
      const res = await fetch(`/api/admin/search-schools?q=${encodeURIComponent(raw)}&limit=3`)
      const data = await res.json()
      const best = data.schools?.[0] ?? null
      resolved.push({
        raw,
        school_id:    best?.id ?? null,
        display_name: best?.display_name ?? null,
        source:       best ? (best.source as 'alias' | 'name') : 'unmatched',
      })
    }
    setSchoolResolved(resolved)
    setSchoolResolving(false)
  }

  async function confirmSchools() {
    if (!tid || !schoolResolved?.length) return
    setSchoolSaving(true); setSchoolMsg(null)

    const matched = schoolResolved.filter(r => r.school_id !== null)
    let saved = 0
    let aliasesWritten = 0

    for (const r of matched) {
      await fetch('/api/admin/tournament-detail', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gender, action: 'add_participant', in_season_tournament_id: tid, school_id: r.school_id }),
      })
      saved++
      // Write alias when the pasted name differs from display_name and wasn't already an alias match
      if (r.source !== 'alias' && r.raw.toLowerCase() !== (r.display_name ?? '').toLowerCase()) {
        const aliasRes = await fetch('/api/admin/add-school-alias', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ school_id: r.school_id, alias: r.raw, alias_type: 'tournament' }),
        })
        const aliasData = await aliasRes.json()
        if (aliasData.ok && !aliasData.skipped) aliasesWritten++
      }
    }

    const unmatched = schoolResolved.length - matched.length
    setSchoolMsg(
      `✓ Added ${saved} school${saved !== 1 ? 's' : ''}` +
      (aliasesWritten > 0 ? `, ${aliasesWritten} alias${aliasesWritten !== 1 ? 'es' : ''} saved` : '') +
      (unmatched > 0 ? ` · ${unmatched} unmatched skipped` : '')
    )
    setSchoolText(''); setSchoolResolved(null)
    setSchoolSaving(false)
  }

  // Derived for resolved seeds summary
  const uniqueSeedSchoolNames = seedResolved
    ? [...new Set(seedResolved.filter(s => s.school_name_raw).map(s => s.school_name_raw))]
    : []
  const unmatchedSeedSchools = uniqueSeedSchoolNames.filter(
    name => !seedResolved?.find(s => s.school_name_raw === name && s.school_id)
  ).length

  const ta = 'w-full text-xs font-mono border border-slate-300 p-2.5 focus:outline-none focus:ring-1 focus:ring-black resize-y bg-white'

  return (
    <td colSpan={COL_COUNT} className="px-0 py-0 border-t-0">
      <div className="bg-slate-50 border-t border-slate-200 px-6 py-4 space-y-5">

        {/* Bout results */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-700">Bout Results</p>
            <p className="text-[10px] text-slate-400">Paste TrackWrestling / RTF export → sends to Import Hub</p>
          </div>
          <textarea
            className={`${ta} h-28`}
            placeholder={`${row.name} - ${fmtDate(row.date_start)}\n1    School A     215.5\n...`}
            value={boutText}
            onChange={e => setBoutText(e.target.value)}
          />
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={sendToImportHub}
              disabled={!boutText.trim()}
              className="px-3 py-1.5 text-xs font-medium bg-black text-white hover:bg-slate-800 disabled:opacity-40 transition-colors"
            >
              Send to Import Hub →
            </button>
            {!tid && (
              <button
                onClick={createTournamentRecord}
                disabled={creating}
                className="px-3 py-1.5 text-xs font-medium border border-slate-300 text-slate-700 hover:border-black hover:text-black disabled:opacity-40 transition-colors"
              >
                {creating ? 'Creating…' : 'Create tournament record'}
              </button>
            )}
            {createMsg && <span className="text-[11px] text-slate-500">{createMsg}</span>}
          </div>
        </div>

        {/* Optional sections */}
        <div className="space-y-3">
          <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest">Also paste</p>

          {/* Seeds */}
          <div className="space-y-2">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={showSeeds} onChange={e => setShowSeeds(e.target.checked)} className="accent-black" />
              <span className="text-xs font-medium text-slate-700">Seeds</span>
            </label>
            {showSeeds && (
              <div className="space-y-2 pl-5">
                {!tid && <p className="text-[11px] text-amber-600">Tournament must be imported before seeds can be saved.</p>}
                <textarea
                  className={`${ta} h-32`}
                  placeholder={`106\n1 Wrestler Name, School\n2 Wrestler Name, School\n\n113\n1 Wrestler Name, School`}
                  value={seedText}
                  onChange={e => { setSeedText(e.target.value); setSeedParsed(null); setSeedResolved(null); setSeedMsg(null) }}
                />
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    onClick={() => { setSeedParsed(parseSeeds(seedText)); setSeedResolved(null) }}
                    disabled={!seedText.trim()}
                    className="px-3 py-1 text-xs font-medium border border-slate-300 hover:bg-white disabled:opacity-40 transition-colors"
                  >
                    Preview ({parseSeeds(seedText).length} detected)
                  </button>
                  {seedParsed && !seedResolved && (
                    <button
                      onClick={resolveSeeds}
                      disabled={seedResolving}
                      className="px-3 py-1 text-xs font-medium border border-slate-300 hover:bg-white disabled:opacity-40 transition-colors"
                    >
                      {seedResolving ? 'Resolving…' : 'Resolve Schools →'}
                    </button>
                  )}
                  {seedResolved && (
                    <button
                      onClick={saveSeeds}
                      disabled={!tid || seedSaving}
                      className="px-3 py-1 text-xs font-medium bg-black text-white hover:bg-slate-800 disabled:opacity-40 transition-colors"
                    >
                      {seedSaving ? 'Saving…' : `Save ${seedResolved.length} seeds`}
                    </button>
                  )}
                  {seedMsg && <span className={`text-xs ${seedMsg.startsWith('Error') ? 'text-red-600' : 'text-green-700'}`}>{seedMsg}</span>}
                </div>

                {/* Raw preview — parsed but not yet resolved */}
                {seedParsed && !seedResolved && seedParsed.length > 0 && (
                  <div className="overflow-x-auto max-h-40 overflow-y-auto border border-slate-200 bg-white">
                    <table className="min-w-full text-[11px]">
                      <thead className="bg-slate-50 sticky top-0">
                        <tr>
                          <th className="px-2 py-1 text-left text-slate-500 font-medium">Wt</th>
                          <th className="px-2 py-1 text-left text-slate-500 font-medium">#</th>
                          <th className="px-2 py-1 text-left text-slate-500 font-medium">Wrestler</th>
                          <th className="px-2 py-1 text-left text-slate-500 font-medium">School</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {seedParsed.map((s, i) => (
                          <tr key={i}>
                            <td className="px-2 py-1 tabular-nums text-slate-400">{s.weight_class}</td>
                            <td className="px-2 py-1 tabular-nums text-slate-400">#{s.seed}</td>
                            <td className="px-2 py-1 font-medium text-slate-800">{s.wrestler_name_raw}</td>
                            <td className="px-2 py-1 text-slate-500">{s.school_name_raw || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Resolved preview — with school match columns */}
                {seedResolved && seedResolved.length > 0 && (
                  <>
                    {unmatchedSeedSchools > 0 ? (
                      <p className="text-[11px] text-amber-600">
                        {unmatchedSeedSchools} school{unmatchedSeedSchools !== 1 ? 's' : ''} unmatched — will be saved without school ID.
                      </p>
                    ) : (
                      <p className="text-[11px] text-emerald-600">All schools matched ✓</p>
                    )}
                    <div className="overflow-x-auto max-h-48 overflow-y-auto border border-slate-200 bg-white">
                      <table className="min-w-full text-[11px]">
                        <thead className="bg-slate-50 sticky top-0">
                          <tr>
                            <th className="px-2 py-1 text-left text-slate-500 font-medium">Wt</th>
                            <th className="px-2 py-1 text-left text-slate-500 font-medium">#</th>
                            <th className="px-2 py-1 text-left text-slate-500 font-medium">Wrestler</th>
                            <th className="px-2 py-1 text-left text-slate-500 font-medium">School</th>
                            <th className="px-2 py-1 text-left text-slate-500 font-medium">Matched</th>
                            <th className="px-2 py-1 text-left text-slate-500 font-medium w-10">Via</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {seedResolved.map((s, i) => (
                            <tr key={i} className={s.school_name_raw && !s.school_id ? 'bg-amber-50' : ''}>
                              <td className="px-2 py-1 tabular-nums text-slate-400">{s.weight_class}</td>
                              <td className="px-2 py-1 tabular-nums text-slate-400">#{s.seed}</td>
                              <td className="px-2 py-1 font-medium text-slate-800">{s.wrestler_name_raw}</td>
                              <td className="px-2 py-1 text-slate-400 font-mono text-[10px]">{s.school_name_raw || '—'}</td>
                              <td className="px-2 py-1 text-slate-700">
                                {s.school_display_name ?? (s.school_name_raw ? <span className="text-amber-600 italic">no match</span> : '—')}
                              </td>
                              <td className="px-2 py-1">
                                {s.school_source === 'alias'     && <span className="text-[10px] text-emerald-600 font-semibold">alias</span>}
                                {s.school_source === 'name'      && <span className="text-[10px] text-slate-400">name</span>}
                                {s.school_source === 'unmatched' && s.school_name_raw && <span className="text-[10px] text-amber-500">✗</span>}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Team scores */}
          <div className="space-y-2">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={showScores} onChange={e => setShowScores(e.target.checked)} className="accent-black" />
              <span className="text-xs font-medium text-slate-700">Team Scores</span>
            </label>
            {showScores && (
              <div className="space-y-2 pl-5">
                {!tid && <p className="text-[11px] text-amber-600">Tournament must be imported before scores can be saved.</p>}
                <textarea
                  className={`${ta} h-28`}
                  placeholder={`1  Cherry Hill East  215.5\n2  Kingsway  198.0\n3  Southern Regional  185.5`}
                  value={scoreText}
                  onChange={e => { setScoreText(e.target.value); setScoreParsed(null); setScoreMsg(null) }}
                />
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    onClick={() => setScoreParsed(parseScores(scoreText))}
                    disabled={!scoreText.trim()}
                    className="px-3 py-1 text-xs font-medium border border-slate-300 hover:bg-white disabled:opacity-40 transition-colors"
                  >
                    Preview ({parseScores(scoreText).length} detected)
                  </button>
                  {scoreParsed && scoreParsed.length > 0 && (
                    <button
                      onClick={saveScores}
                      disabled={!tid || scoreSaving}
                      className="px-3 py-1 text-xs font-medium bg-black text-white hover:bg-slate-800 disabled:opacity-40 transition-colors"
                    >
                      {scoreSaving ? 'Saving…' : `Save ${scoreParsed.length} scores`}
                    </button>
                  )}
                  {scoreMsg && <span className={`text-xs ${scoreMsg.startsWith('Error') ? 'text-red-600' : 'text-green-700'}`}>{scoreMsg}</span>}
                </div>
                {scoreParsed && scoreParsed.length > 0 && (
                  <div className="overflow-x-auto max-h-36 overflow-y-auto border border-slate-200 bg-white">
                    <table className="min-w-full text-[11px]">
                      <thead className="bg-slate-50 sticky top-0">
                        <tr>
                          <th className="px-2 py-1 text-left text-slate-500 font-medium w-12">Place</th>
                          <th className="px-2 py-1 text-left text-slate-500 font-medium">School</th>
                          <th className="px-2 py-1 text-right text-slate-500 font-medium">Score</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {scoreParsed.map((s, i) => (
                          <tr key={i}>
                            <td className="px-2 py-1 tabular-nums text-slate-400">{s.place}</td>
                            <td className="px-2 py-1 font-medium text-slate-800">{s.school_name}</td>
                            <td className="px-2 py-1 tabular-nums text-right text-slate-600">{s.score}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* School list */}
          <div className="space-y-2">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={showSchools}
                onChange={e => { setShowSchools(e.target.checked); setSchoolResolved(null); setSchoolMsg(null) }}
                className="accent-black"
              />
              <span className="text-xs font-medium text-slate-700">School List</span>
            </label>
            {showSchools && (
              <div className="space-y-2 pl-5">
                {!tid && <p className="text-[11px] text-amber-600">Tournament must be imported before participants can be saved.</p>}
                <textarea
                  className={`${ta} h-28`}
                  placeholder={`Cherry Hill East\nKingsway\nSouthern Regional\nShawnee`}
                  value={schoolText}
                  onChange={e => { setSchoolText(e.target.value); setSchoolResolved(null); setSchoolMsg(null) }}
                />
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    onClick={resolveSchools}
                    disabled={!schoolText.trim() || schoolResolving}
                    className="px-3 py-1 text-xs font-medium border border-slate-300 hover:bg-white disabled:opacity-40 transition-colors"
                  >
                    {schoolResolving ? 'Resolving…' : `Resolve ${schoolText.trim().split('\n').filter(l => l.trim()).length} schools`}
                  </button>
                  {schoolResolved && (
                    <button
                      onClick={confirmSchools}
                      disabled={!tid || schoolSaving || !schoolResolved.some(r => r.school_id)}
                      className="px-3 py-1 text-xs font-medium bg-black text-white hover:bg-slate-800 disabled:opacity-40 transition-colors"
                    >
                      {schoolSaving ? 'Saving…' : `Confirm ${schoolResolved.filter(r => r.school_id).length} matched`}
                    </button>
                  )}
                  {schoolMsg && <span className={`text-xs ${schoolMsg.startsWith('Error') ? 'text-red-600' : 'text-green-700'}`}>{schoolMsg}</span>}
                </div>
                {schoolResolved && (
                  <>
                    {schoolResolved.some(r => !r.school_id) && (
                      <p className="text-[11px] text-amber-600">
                        {schoolResolved.filter(r => !r.school_id).length} unmatched — will be skipped. Fix spelling and re-resolve to include them.
                      </p>
                    )}
                    <div className="overflow-x-auto max-h-48 overflow-y-auto border border-slate-200 bg-white">
                      <table className="min-w-full text-[11px]">
                        <thead className="bg-slate-50 sticky top-0">
                          <tr>
                            <th className="px-2 py-1 text-left text-slate-500 font-medium">Pasted</th>
                            <th className="px-2 py-1 text-left text-slate-500 font-medium">Matched School</th>
                            <th className="px-2 py-1 text-left text-slate-500 font-medium w-12">Via</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {schoolResolved.map((r, i) => (
                            <tr key={i} className={!r.school_id ? 'bg-amber-50' : ''}>
                              <td className="px-2 py-1 font-mono text-slate-600">{r.raw}</td>
                              <td className="px-2 py-1 font-medium text-slate-800">
                                {r.display_name ?? <span className="text-amber-600 italic">not found</span>}
                              </td>
                              <td className="px-2 py-1">
                                {r.source === 'alias'     && <span className="text-[10px] text-emerald-600 font-semibold">alias</span>}
                                {r.source === 'name'      && <span className="text-[10px] text-slate-400">name</span>}
                                {r.source === 'unmatched' && <span className="text-[10px] text-amber-500 font-semibold">✗</span>}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="pt-1">
          <button onClick={onClose} className="text-xs text-slate-400 hover:text-slate-700 transition-colors">
            Collapse ↑
          </button>
        </div>
      </div>
    </td>
  )
}

// ── Main component ────────────────────────────────────────────────────────────

export function TournamentHubClient({ seasonM, seasonF }: { seasonM: string; seasonF: string }) {
  const { gender } = useAdminGender()
  const season = gender === 'M' ? seasonM : seasonF
  const router = useRouter()

  const [rows, setRows]               = useState<HubRow[]>([])
  const [loadError, setLoadError]     = useState<string | null>(null)
  const [loading, setLoading]         = useState(true)
  const fetchIdRef                    = useRef(0)
  const [filterType, setFilterType]   = useState<FilterType>('all')
  const [filterStatus, setFilterStatus] = useState<FilterStatus>('all')
  const [filterMonth, setFilterMonth] = useState('all')
  // past / present / future (Kyle 2026-12-13, boys hub): present = going on today (its start through its end date)
  const [filterWhen, setFilterWhen]   = useState<'all' | 'past' | 'present' | 'future'>('all')
  const [filterDone, setFilterDone]   = useState<'all' | 'complete' | 'incomplete'>('all')   // with Past: complete or not
  const [filterSlate, setFilterSlate] = useState<FilterSlate>('all')
  const [notSetUp, setNotSetUp]       = useState<NotSetUp[]>([])
  const [notReturning, setNotReturning] = useState<NotSetUp[]>([])
  const [rollover, setRollover]       = useState<{ pct: number; rolled: number; notReturning: number; total: number } | null>(null)
  const [showNotReturning, setShowNotReturning] = useState(false)
  const [priorSeason, setPriorSeason] = useState('')
  const [settingUp, setSettingUp]     = useState<string | null>(null)
  const [merging, setMerging]         = useState<HubRow | null>(null)
  const [sort, setSort]               = useState<SortCol>('date_start')
  const [dir, setDir]                 = useState<'asc' | 'desc'>('asc')
  const [expandedId, setExpandedId]   = useState<string | null>(null)

  // Bulk import state
  const [showImport, setShowImport]   = useState(false)
  const [pasteText, setPasteText]     = useState('')

  const loadRows = useCallback(async () => {
    const id = ++fetchIdRef.current
    setLoading(true)
    setLoadError(null)
    try {
      const res = await fetch(`/api/admin/tournament-hub?season=${season}&gender=${gender}`)
      const data = await res.json()
      if (id === fetchIdRef.current) {
        if (!res.ok || data.error) {
          setLoadError(data.error ?? `HTTP ${res.status}`)
          setRows([])
        } else {
          setRows(data.rows ?? [])
          setNotSetUp(data.notSetUp ?? [])
          setNotReturning(data.notReturning ?? [])
          setRollover(data.rollover ?? null)
          setPriorSeason(data.priorSeason ?? '')
        }
        setLoading(false)
      }
    } catch (e: unknown) {
      if (id === fetchIdRef.current) {
        setLoadError(e instanceof Error ? e.message : 'Failed to load')
        setLoading(false)
      }
    }
  }, [season, gender])

  useEffect(() => { loadRows() }, [loadRows])

  const handleSaved = useCallback((registryId: string, value: number | null) => {
    setRows(prev => prev.map(r => r.registry_id === registryId ? { ...r, point_value: value } : r))
  }, [])

  async function handleDelete(registryId: string) {
    if (!confirm('Remove this event from the hub?')) return
    await fetch(`/api/admin/tournament-hub?id=${registryId}`, { method: 'DELETE' })
    setRows(prev => prev.filter(r => r.registry_id !== registryId))
  }

  // last season's tournament → this season's edition (same settings, dates a year on)
  async function setUpPrior(t: NotSetUp) {
    setSettingUp(t.id)
    try {
      const res = await fetch('/api/admin/tournament-hub', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set_up_prior', prior_id: t.id, gender, season }),
      })
      const d = await res.json()
      if (d.error) { alert(d.error); return }
      await loadRows()
    } finally { setSettingUp(null) }
  }

  // last season's tournament isn't coming back (on) — or is after all (off)
  async function markNotReturning(t: NotSetUp, on: boolean) {
    setSettingUp(t.id)
    try {
      const res = await fetch('/api/admin/tournament-hub', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'not_returning', prior_id: t.id, gender, on }),
      })
      const d = await res.json()
      if (d.error) { alert(d.error); return }
      await loadRows()
    } finally { setSettingUp(null) }
  }

  // this season's New tournaments (no history linked yet), by date — what a renamed tournament can be linked to
  const newRows = rows.filter(r => r.slate === 'new' && r.in_season_tournament_id).sort((a, b) => (a.date_start ?? '').localeCompare(b.date_start ?? ''))

  async function mergeInto(row: HubRow, prior: NotSetUp) {
    const res = await fetch('/api/admin/tournament-hub', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'merge_prior', tournament_id: row.in_season_tournament_id, prior_id: prior.id, gender }),
    })
    const d = await res.json()
    if (d.error) { alert(d.error); return }
    setMerging(null)
    await loadRows()
  }

  function toggleSort(col: SortCol) {
    if (sort === col) setDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSort(col); setDir('asc') }
  }

  const months = [...new Set(
    rows.filter(r => r.date_start).map(r => r.date_start!.slice(0, 7))
  )].sort()

  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' })   // YYYY-MM-DD in New Jersey
  const whenOf = (r: HubRow): 'past' | 'present' | 'future' | null => {
    if (!r.date_start) return null
    const end = r.date_end && r.date_end > r.date_start ? r.date_end : r.date_start
    return end < today ? 'past' : r.date_start > today ? 'future' : 'present'
  }
  const filtered = rows.filter(r => {
    if (gender === 'M' && filterWhen !== 'all' && whenOf(r) !== filterWhen) return false
    if (gender === 'M' && filterWhen === 'past' && filterDone !== 'all' && (!!r.complete !== (filterDone === 'complete') || (filterDone === 'incomplete' && r.inactive))) return false
    if (gender === 'F' && filterType !== 'all' && r.event_type !== filterType) return false   // boys have no jamborees
    if (filterStatus === 'imported' && !r.imported && !r.in_season_tournament_id) return false
    if (filterStatus === 'pending'  && (r.imported || r.in_season_tournament_id)) return false
    if (filterMonth !== 'all' && (!r.date_start || !r.date_start.startsWith(filterMonth))) return false
    if (filterSlate === 'not_set_up' || (filterSlate !== 'all' && r.slate !== filterSlate)) return false
    // Active / New leave out a tournament marked inactive for this season; "This season" still lists it (dimmed)
    if (filterSlate !== 'all' && r.inactive) return false
    return true
  })

  const sorted = [...filtered].sort((a, b) => {
    const av = a[sort]
    const bv = b[sort]
    const aN = av === null ? -Infinity : av
    const bN = bv === null ? -Infinity : bv
    const cmp = typeof av === 'number' || av === null
      ? (aN as number) - (bN as number)
      : String(av).localeCompare(String(bv))
    return dir === 'asc' ? cmp : -cmp
  })

  function handleOpenImportTool() {
    if (!pasteText.trim()) return
    sessionStorage.setItem('mw_pending_import', JSON.stringify({ type: 'tournament', text: pasteText, gender }))
    router.push('/admin/import-rtf')
  }

  function ColHd({ col, label }: { col: SortCol; label: string }) {
    const active = sort === col
    return (
      <th
        onClick={() => toggleSort(col)}
        className="px-3 py-2 text-left text-xs font-semibold text-slate-500 uppercase cursor-pointer select-none whitespace-nowrap hover:text-slate-800 transition-colors"
      >
        {label}{active && <span className="ml-1 text-slate-400">{dir === 'asc' ? '▲' : '▼'}</span>}
      </th>
    )
  }

  const prog     = gender === 'F' ? 'Girls' : 'Boys'
  const imported = rows.filter(r => r.imported || !!r.in_season_tournament_id).length
  const pending  = rows.length - imported
  const noPoints = rows.filter(r => r.point_value === null).length

  return (
    <div className="space-y-4 p-4">

      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold text-slate-900">{prog} Tournament Hub</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {rows.length} events · {imported} imported · {pending} pending
            {noPoints > 0 && <span className="text-amber-600"> · {noPoints} without point value</span>}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/admin/import-rtf"
            className="px-3 py-1.5 text-xs font-semibold bg-black text-white hover:bg-slate-800 transition-colors"
          >
            Import text →
          </Link>
          <button
            onClick={() => { setShowImport(v => !v); setPasteText('') }}
            className="px-3 py-1.5 text-xs font-semibold border border-black text-slate-800 hover:bg-slate-50 transition-colors"
          >
            {showImport ? 'Cancel' : '+ Add events'}
          </button>
        </div>
      </div>

      {/* Unified import panel — redirects to import-rtf with text pre-filled */}
      {showImport && (
        <div className="border border-slate-300 bg-slate-50 p-4 space-y-3">
          <h3 className="text-sm font-semibold text-slate-800">Import {prog} Tournament Text</h3>
          <p className="text-xs text-slate-500">
            Paste anything — bracket results, team scores, placements, or a schedule list. The import tool will detect schools, wrestlers, venues, and results automatically.
          </p>
          <textarea
            className="w-full h-48 text-xs font-mono border border-slate-300 p-3 focus:outline-none focus:ring-1 focus:ring-black resize-y"
            placeholder="Paste tournament text here…"
            value={pasteText}
            onChange={e => setPasteText(e.target.value)}
          />
          <div className="flex items-center gap-2">
            <button
              onClick={handleOpenImportTool}
              disabled={!pasteText.trim()}
              className="px-3 py-1.5 text-xs font-semibold bg-black text-white hover:bg-slate-800 disabled:opacity-40 transition-colors"
            >
              Open in Import Tool →
            </button>
            <span className="text-xs text-slate-400">Detects tournaments, schools, wrestlers, venues &amp; scores</span>
          </div>
        </div>
      )}

      {/* Filter bar */}
      <div className="flex flex-wrap items-center gap-2">
        {gender === 'F' && <div className="flex border border-slate-300 overflow-hidden text-xs">
          {(['all', 'tournament', 'jamboree'] as FilterType[]).map((t, i) => (
            <button key={t} onClick={() => setFilterType(t)}
              className={`px-3 py-1.5 font-medium transition-colors ${filterType === t ? 'bg-black text-white' : 'bg-white text-slate-600 hover:bg-slate-50'} ${i > 0 ? 'border-l border-slate-300' : ''}`}>
              {t === 'all' ? 'All types' : t === 'tournament' ? 'Tournaments' : 'Jamborees'}
            </button>
          ))}
        </div>}
        <div className="flex border border-slate-300 overflow-hidden text-xs">
          {(['all', 'pending', 'imported'] as FilterStatus[]).map((t, i) => (
            <button key={t} onClick={() => setFilterStatus(t)}
              className={`px-3 py-1.5 font-medium transition-colors ${filterStatus === t ? 'bg-black text-white' : 'bg-white text-slate-600 hover:bg-slate-50'} ${i > 0 ? 'border-l border-slate-300' : ''}`}>
              {t === 'all' ? 'All' : t === 'pending' ? 'Pending' : 'Imported'}
            </button>
          ))}
        </div>
        <div className="flex border border-slate-300 overflow-hidden text-xs">
          {(['all', 'active', 'new', 'not_set_up'] as FilterSlate[]).map((t, i) => (
            <button key={t} onClick={() => setFilterSlate(t)}
              className={`px-3 py-1.5 font-medium transition-colors ${filterSlate === t ? 'bg-black text-white' : 'bg-white text-slate-600 hover:bg-slate-50'} ${i > 0 ? 'border-l border-slate-300' : ''}`}>
              {t === 'all' ? 'This season' : t === 'active' ? `Active (${rows.filter(r => r.slate === 'active' && !r.inactive).length})` : t === 'new' ? `New (${rows.filter(r => r.slate === 'new' && !r.inactive).length})` : `Not set up (${notSetUp.length})`}
            </button>
          ))}
        </div>
        {gender === 'M' && <div className="flex border border-slate-300 overflow-hidden text-xs">
          {(['all', 'past', 'present', 'future'] as const).map((t, i) => (
            <button key={t} onClick={() => setFilterWhen(t)}
              className={`px-3 py-1.5 font-medium transition-colors ${filterWhen === t ? 'bg-black text-white' : 'bg-white text-slate-600 hover:bg-slate-50'} ${i > 0 ? 'border-l border-slate-300' : ''}`}>
              {t === 'all' ? 'Any time' : `${t === 'past' ? 'Past' : t === 'present' ? 'Today' : 'Future'} (${rows.filter(r => whenOf(r) === t).length})`}
            </button>
          ))}
        </div>}
        {gender === 'M' && filterWhen === 'past' && <div className="flex border border-slate-300 overflow-hidden text-xs">
          {(['all', 'complete', 'incomplete'] as const).map((t, i) => {
            const past = rows.filter(r => whenOf(r) === 'past')
            return (
              <button key={t} onClick={() => setFilterDone(t)}
                className={`px-3 py-1.5 font-medium transition-colors ${filterDone === t ? 'bg-black text-white' : 'bg-white text-slate-600 hover:bg-slate-50'} ${i > 0 ? 'border-l border-slate-300' : ''}`}>
                {t === 'all' ? 'All past' : t === 'complete' ? `Complete (${past.filter(r => r.complete).length})` : `Incomplete (${past.filter(r => !r.complete && !r.inactive).length})`}
              </button>
            )
          })}
        </div>}
        {gender === 'M' && <div className="flex border border-slate-300 overflow-hidden text-xs">
          {([['date_start', 'By date'], ['name', 'A–Z']] as const).map(([c, l], i) => (
            <button key={c} onClick={() => { setSort(c); setDir('asc') }}
              className={`px-3 py-1.5 font-medium transition-colors ${sort === c ? 'bg-black text-white' : 'bg-white text-slate-600 hover:bg-slate-50'} ${i > 0 ? 'border-l border-slate-300' : ''}`}>{l}</button>
          ))}
        </div>}
        <select
          value={filterMonth}
          onChange={e => setFilterMonth(e.target.value)}
          className="text-xs border border-slate-300 px-2 py-1.5 focus:outline-none"
        >
          <option value="all">All months</option>
          {months.map(m => <option key={m} value={m}>{monthLabel(m)}</option>)}
        </select>
        <span className="text-xs text-slate-400 ml-auto">{filtered.length} of {rows.length}</span>
      </div>

      {/* Main table */}
      {loading ? (
        <p className="text-sm text-slate-400 py-8 text-center">Loading…</p>
      ) : loadError ? (
        <div className="py-8 text-center">
          <p className="text-sm text-red-600 font-medium">Failed to load tournaments</p>
          <p className="text-xs text-red-400 mt-1 font-mono">{loadError}</p>
        </div>
      ) : rows.length === 0 ? (
        <div className="py-12 text-center border border-dashed border-slate-300">
          <p className="text-sm text-slate-500 mb-2">No {prog.toLowerCase()} events yet.</p>
          <button onClick={() => setShowImport(true)} className="text-xs text-blue-600 hover:underline">
            Add from tournament list →
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto border border-slate-200">
          <table className="min-w-full text-xs">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <ColHd col="date_start"         label="Date" />
                <ColHd col="name"               label="Name" />
                <th className="px-3 py-2 text-left text-xs font-semibold text-slate-500 uppercase whitespace-nowrap">{season}</th>
                <th className="px-3 py-2 text-left text-xs font-semibold text-slate-500 uppercase whitespace-nowrap">Type</th>
                <th className="px-3 py-2 text-left text-xs font-semibold text-slate-500 uppercase whitespace-nowrap" title="Its event on the schedule and the teams the schedules list so far">Schedule</th>
                <th className="px-3 py-2 text-left text-xs font-semibold text-slate-500 uppercase whitespace-nowrap" title="A memorial tournament: its honoree goes on the About page">Memorial</th>
                <th className="px-3 py-2 text-left text-xs font-semibold text-slate-500 uppercase whitespace-nowrap">Points</th>
                <th className="px-3 py-2 text-left text-xs font-semibold text-slate-500 uppercase whitespace-nowrap">Status</th>
                <th className="px-3 py-2 text-left text-xs font-semibold text-slate-500 uppercase whitespace-nowrap">Bracket</th>
                <th className="px-3 py-2 text-left text-xs font-semibold text-slate-500 uppercase whitespace-nowrap">Data</th>
                <ColHd col="region_top4"        label="Reg.Quals" />
                <ColHd col="state_qualifiers"   label="St.Quals" />
                <ColHd col="total_nj_wrestlers" label="NJ Wr." />
                <th className="px-3 py-2 w-32"></th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((r, i) => {
                const isExpanded = expandedId === r.registry_id
                return (
                  <>
                    <tr
                      key={r.registry_id}
                      className={`group ${i % 2 === 0 ? 'bg-white' : 'bg-slate-50/40'} hover:bg-blue-50/30 transition-colors ${isExpanded ? 'bg-blue-50/40' : ''} ${r.inactive ? 'opacity-50' : ''}`}
                    >
                      <td className="px-3 py-2 tabular-nums text-slate-500 whitespace-nowrap">
                        {fmtDate(r.date_start)}{r.date_end && r.date_end !== r.date_start ? `–${fmtDate(r.date_end)}` : ''}
                      </td>
                      <td className="px-3 py-2 max-w-[220px] truncate">
                        <Link
                          href={`/admin/${gender === 'F' ? 'girls' : 'boys'}/tournament-hub/${r.registry_id}`}
                          className="font-medium text-slate-900 hover:text-blue-700 hover:underline transition-colors"
                        >
                          {r.name}
                        </Link>
                      </td>
                      <td className="px-3 py-2">{r.inactive ? <span className="bg-slate-700 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white" title="Marked inactive for this season on its Overview">Inactive</span> : <SlateBadge slate={r.slate} onNew={r.in_season_tournament_id ? () => setMerging(r) : undefined} />}</td>
                      <td className="px-3 py-2"><TypeBadge type={r.event_type} /></td>
                      <td className="px-3 py-2 whitespace-nowrap"><ScheduleCell s={r.schedule} /></td>
                      <td className="px-3 py-2"><MemorialMark row={r} gender={gender} onSaved={m => setRows(rs => rs.map(x => (x.registry_id === r.registry_id ? { ...x, memorial: m } : x)))} /></td>
                      <td className="px-3 py-2"><PointDropdown row={r} onSaved={handleSaved} /></td>
                      <td className="px-3 py-2">
                        <StatusBadge imported={r.imported} linked={!!r.in_season_tournament_id} />
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex flex-col items-start gap-1">
                          <FormatToggle row={r} gender={gender} onSaved={f => setRows(rs => rs.map(x => (x.registry_id === r.registry_id ? { ...x, source_format: f } : x)))} />
                          <CompleteToggle row={r} gender={gender} onSaved={on => setRows(rs => rs.map(x => (x.registry_id === r.registry_id ? { ...x, complete: on } : x)))} />
                          <BracketChips row={r} />
                        </div>
                      </td>
                      <td className="px-3 py-2 tabular-nums text-slate-500 whitespace-nowrap">
                        {r.projection ? (
                          // not wrestled yet: what its teams bring (Kyle 2026-12-03: "so that i can properly rank new ones")
                          <span className="flex items-center gap-1.5 text-[11px] italic" title="Projected from its teams' rosters and last season's postseason (district champs · region top 4 · state qualifiers · state placers)">
                            <span>{r.projection.teams} <span className="text-slate-400">teams</span></span><span className="text-slate-200">·</span>
                            <span>{r.projection.district_champs} <span className="text-slate-400">DC</span></span><span className="text-slate-200">·</span>
                            <span>{r.projection.state_qualifiers} <span className="text-slate-400">SQ</span></span><span className="text-slate-200">·</span>
                            <span>{r.projection.state_placers} <span className="text-slate-400">SP</span></span>
                          </span>
                        ) : r.in_season_tournament_id ? (
                          <span className="flex items-center gap-1.5 text-[11px]">
                            <span title="Bouts">{r.bout_count ?? '—'} <span className="text-slate-400">bo</span></span>
                            <span className="text-slate-200">·</span>
                            <span title="Placements">{r.placement_count ?? '—'} <span className="text-slate-400">pl</span></span>
                            <span className="text-slate-200">·</span>
                            <span title="Team scores">{r.team_score_count ?? '—'} <span className="text-slate-400">ts</span></span>
                          </span>
                        ) : (
                          <span className="text-slate-300 text-[11px]">—</span>
                        )}
                      </td>
                      <td className={`px-3 py-2 tabular-nums text-right ${r.projection ? 'italic' : ''}`}><Num n={r.region_top4} /></td>
                      <td className={`px-3 py-2 tabular-nums text-right ${r.projection ? 'italic' : ''}`}><Num n={r.state_qualifiers} /></td>
                      <td className={`px-3 py-2 tabular-nums text-right ${r.projection ? 'italic' : ''}`}><Num n={r.total_nj_wrestlers} /></td>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-2">
                          {/* Expand toggle — always visible */}
                          <button
                            onClick={() => setExpandedId(isExpanded ? null : r.registry_id)}
                            className="text-[10px] font-medium text-slate-400 hover:text-slate-800 transition-colors px-1.5 py-0.5 border border-slate-200 hover:border-slate-400"
                            title="Quick paste"
                          >
                            {isExpanded ? '▾ Close' : '▸ Paste'}
                          </button>
                          {/* Hover actions */}
                          <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                            {r.in_season_tournament_id ? (
                              <Link
                                href={`/admin/bracket?mode=in-season&tid=${r.in_season_tournament_id}`}
                                className="text-slate-500 hover:text-slate-900 text-[10px] font-medium whitespace-nowrap"
                              >
                                Bracket
                              </Link>
                            ) : (
                              <span className="text-slate-300 text-[10px] whitespace-nowrap">Bracket</span>
                            )}
                            <button
                              onClick={() => handleDelete(r.registry_id)}
                              className="text-slate-300 hover:text-red-500 text-[10px]"
                            >
                              ✕
                            </button>
                          </div>
                        </div>
                      </td>
                    </tr>
                    {isExpanded && (
                      <tr key={`${r.registry_id}-expand`} className="border-b border-slate-200">
                        <RowExpander
                          row={r}
                          gender={gender}
                          season={season}
                          onClose={() => setExpandedId(null)}
                          onTidCreated={tid => setRows(prev => prev.map(row => row.registry_id === r.registry_id ? { ...row, in_season_tournament_id: tid } : row))}
                        />
                      </tr>
                    )}
                  </>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Last season's tournaments not set up for this season yet */}
      {(filterSlate === 'all' || filterSlate === 'not_set_up') && notSetUp.length > 0 && (
        <section className="pt-4">
          <h3 className="text-sm font-semibold text-slate-800">Not set up for {season} · {notSetUp.length}</h3>
          <p className="mb-2 text-xs text-slate-500">On last season&apos;s ({priorSeason}) schedule but not this season&apos;s yet. Set up copies its settings with the dates a year on (same weekday); edit the dates after if they changed. Not returning takes it off this list. Both count toward the preseason Tournament Rollover %.</p>
          <div className="overflow-x-auto border border-slate-200">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200"><tr>
                <th className="px-3 py-1 text-left text-xs font-semibold text-slate-500 uppercase whitespace-nowrap">{priorSeason} Date</th>
                <th className="px-3 py-1 text-left text-xs font-semibold text-slate-500 uppercase">Name</th>
                <th className="px-3 py-1 text-left text-xs font-semibold text-slate-500 uppercase whitespace-nowrap">Renamed? Link to a new {season} tournament</th>
                <th className="px-3 py-1 w-32"></th>
              </tr></thead>
              <tbody className="divide-y divide-slate-100">
                {notSetUp.map(t => (
                  <tr key={t.id}>
                    <td className="px-3 py-1 tabular-nums text-slate-500 whitespace-nowrap">{fmtDate(t.start_date)}{t.end_date && t.end_date !== t.start_date ? `–${fmtDate(t.end_date)}` : ''}</td>
                    <td className="px-3 py-1 text-slate-800">{t.name}{t.is_oos && <span className="ml-1.5 text-xs text-slate-400">out of state</span>}</td>
                    {/* Kyle 2026-12-04: tournaments get renamed — link last season's to this season's New one (no history
                        yet) and it becomes that tournament's history (merge_prior: prior_id + last season's settings;
                        this season's name and dates stay) */}
                    <td className="px-3 py-1">
                      <select value="" disabled={settingUp === t.id}
                        onChange={ev => {
                          const row = newRows.find(r => r.in_season_tournament_id === ev.target.value)
                          if (row && confirm(`Link ${t.name} (${priorSeason}) as the history of ${row.name} (${fmtDate(row.date_start)})?\n\n${row.name} keeps its name and dates and takes ${t.name}'s settings.`)) mergeInto(row, t)
                        }}
                        className="max-w-[16rem] border border-slate-300 bg-white px-1 py-0.5 text-xs">
                        <option value="">— {newRows.length} new this season —</option>
                        {newRows.map(r => <option key={r.in_season_tournament_id!} value={r.in_season_tournament_id!}>{fmtDate(r.date_start)} · {r.name}{r.event_type === 'dual_tournament' ? ' (duals)' : ''}</option>)}
                      </select>
                    </td>
                    <td className="px-3 py-1 text-right whitespace-nowrap">
                      <button onClick={() => setUpPrior(t)} disabled={settingUp === t.id}
                        className="px-2 py-0.5 text-xs font-medium border border-black hover:bg-slate-100 disabled:opacity-40">
                        {settingUp === t.id ? 'Saving…' : `Set up for ${season}`}
                      </button>
                      <button onClick={() => markNotReturning(t, true)} disabled={settingUp === t.id}
                        className="ml-1.5 px-2 py-0.5 text-xs font-medium border border-slate-300 text-slate-600 hover:bg-slate-100 disabled:opacity-40">
                        Not returning
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Rollover progress, and last season's tournaments marked not returning (undo here) */}
      {rollover && rollover.total > 0 && (filterSlate === 'all' || filterSlate === 'not_set_up') && (
        <div className="pt-2 text-xs text-slate-500">
          Rollover: {rollover.rolled} of {priorSeason}&apos;s {rollover.total} tournaments rolled over, {rollover.notReturning} not returning — <strong className="text-slate-800">{rollover.pct}%</strong>
          {notReturning.length > 0 && (
            <button onClick={() => setShowNotReturning(v => !v)} className="ml-2 underline">{showNotReturning ? 'hide' : 'show'} not returning</button>
          )}
          {showNotReturning && notReturning.length > 0 && (
            <ul className="mt-1 border border-slate-200">
              {notReturning.map(t => (
                <li key={t.id} className="flex justify-between gap-3 px-3 py-1 text-sm">
                  <span className="text-slate-600">{t.name} <span className="text-xs text-slate-400">{fmtDate(t.start_date)}</span></span>
                  <button onClick={() => markNotReturning(t, false)} disabled={settingUp === t.id} className="text-xs text-slate-500 underline disabled:opacity-40">Undo</button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {merging && <MergePopup row={merging} options={notSetUp} priorSeason={priorSeason} onClose={() => setMerging(null)} onMerge={p => mergeInto(merging, p)} />}

      {/* Footer counts */}
      {rows.length > 0 && (
        <div className="flex gap-6 text-xs text-slate-400 pt-1">
          <span>{rows.filter(r => r.event_type === 'tournament').length} tournaments</span>
          {gender === 'F' && <span>{rows.filter(r => r.event_type === 'jamboree').length} jamborees</span>}
          <span>{imported} imported</span>
          <span>{pending} pending</span>
        </div>
      )}
    </div>
  )
}
