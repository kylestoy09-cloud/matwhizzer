'use client'

const GENDER = 'M' as const

import { Fragment, useState, useMemo } from 'react'
import Link from 'next/link'
import { RATING_SHORT } from '@/lib/rating'

export type HammerRow = {
  wrestler_id: string
  first_name: string
  last_name: string
  postseason_adjusted: number
  tournament_score: number
  match_score: number
  hammer_score: number
  match_count: number
  last_match_date: string | null
  weight_class: string | null
  conference: string | null
  section: string | null
  classification: string | null
  district: number | null
  region: number | null
  last_calculated_at: string
}

// Kyle's own postseason / tournament points by wrestler (2026-12-05); null = the calculation
export type Overrides = Record<string, { postseason: number | null; tournament: number | null }>

type SortKey = 'hammer_score' | 'postseason_adjusted' | 'tournament_score' | 'match_score' | 'match_count' | 'weight_class' | 'section'

// Section order for sorting (Kyle 2026-11-12: state rankings, then sectional rankings); no section last
const SECTION_ORDER = ['North I', 'North II', 'Central', 'South', 'Non-Public']
const sectionRank = (s: string | null) => { const i = s ? SECTION_ORDER.indexOf(s) : -1; return i === -1 ? 99 : i }
type SortDir = 'asc' | 'desc'

function fmt(n: number) { return n.toFixed(2) }

function SortHeader({ label, sortKey, current, dir, onSort }: {
  label: string; sortKey: SortKey; current: SortKey; dir: SortDir; onSort: (k: SortKey) => void
}) {
  const active = current === sortKey
  return (
    <th className="px-3 py-2 text-right cursor-pointer select-none whitespace-nowrap hover:bg-slate-100" onClick={() => onSort(sortKey)}>
      <span className={active ? 'text-slate-900 font-semibold' : 'text-slate-500'}>
        {label} {active ? (dir === 'desc' ? '↓' : '↑') : ''}
      </span>
    </th>
  )
}

function RecalcButton({}: { }) {
  const [phase,   setPhase]   = useState<'idle' | 'scoring' | 'publishing' | 'done' | 'error'>('idle')
  const [scoring, setScoring] = useState<{ wrestlers_scored?: number; bouts_processed?: number; duration_ms?: number; season?: string } | null>(null)
  const [publish, setPublish] = useState<{ published?: number; conference?: number; district?: number; region?: number; message?: string } | null>(null)
  const [errMsg,  setErrMsg]  = useState<string | null>(null)

  async function run() {
    setPhase('scoring'); setScoring(null); setPublish(null); setErrMsg(null)
    try {
      // Step 1: recalculate hammer scores
      const res  = await fetch('/api/admin/recalculate-hammer-scores', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gender: 'M' }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error ?? 'Unknown error')
      setScoring(json)

      // Step 2: auto-publish conference/district/region rankings
      setPhase('publishing')
      const pRes  = await fetch('/api/admin/rankings/auto-publish', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gender: GENDER }) })
      const pJson = await pRes.json()
      if (!pRes.ok) throw new Error(pJson.error ?? 'Auto-publish failed')
      setPublish(pJson)
      setPhase('done')
    } catch (e: unknown) {
      setErrMsg(e instanceof Error ? e.message : String(e))
      setPhase('error')
    }
  }

  const running = phase === 'scoring' || phase === 'publishing'

  return (
    <div className="flex items-start gap-4">
      <button onClick={run} disabled={running} className={`px-4 py-2 text-xs font-semibold border transition-colors ${running ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-wait' : 'bg-slate-900 text-white border-slate-900 hover:bg-slate-700'}`}>
        {phase === 'scoring'    ? 'Recalculating… (~60–90s)' :
         phase === 'publishing' ? 'Auto-publishing rankings…' :
         'Recalculate Scores'}
      </button>
      {(phase === 'done' || phase === 'error' || scoring) && (
        <div className={`text-xs mt-1 ${phase === 'error' ? 'text-red-600' : 'text-slate-600'}`}>
          {phase === 'error' && <p className="font-semibold">Error: {errMsg}</p>}
          {scoring && (
            <p className={phase === 'done' ? 'font-semibold text-slate-800' : ''}>
              {scoring.wrestlers_scored
                ? <>{scoring.wrestlers_scored.toLocaleString()} wrestlers rated · {scoring.bouts_processed?.toLocaleString()} bouts · {((scoring.duration_ms ?? 0) / 1000).toFixed(1)}s</>
                : <>Ran in {((scoring.duration_ms ?? 0) / 1000).toFixed(1)}s — no {scoring.season} matches yet, so no one has a rating. Ratings begin with the season&apos;s first match.</>}
            </p>
          )}
          {publish && (
            <p className="text-slate-500">
              {publish.published
                ? <>Rankings published: {publish.published} lists ({publish.conference} conf · {publish.district} district · {publish.region} region){phase === 'done' && ' — refresh to see updated scores'}</>
                : 'No rankings to publish yet.'}
            </p>
          )}
        </div>
      )}
    </div>
  )
}

function ChipBar<T extends string | number>({
  label, options, value, onChange, formatLabel,
}: {
  label: string
  options: T[]
  value: T | null
  onChange: (v: T | null) => void
  formatLabel?: (v: T) => string
}) {
  if (!options.length) return null
  return (
    <div className="flex items-center gap-2 flex-wrap">
      <span className="text-xs text-slate-400 shrink-0 w-20 text-right">{label}</span>
      <div className="flex flex-wrap gap-1">
        <button
          onClick={() => onChange(null)}
          className={`px-2 py-0.5 text-xs border transition-colors ${value === null ? 'bg-slate-900 text-white border-slate-900' : 'border-slate-300 text-slate-600 hover:border-slate-500'}`}
        >All</button>
        {options.map(o => (
          <button
            key={o}
            onClick={() => onChange(value === o ? null : o)}
            className={`px-2 py-0.5 text-xs border transition-colors ${value === o ? 'bg-slate-900 text-white border-slate-900' : 'border-slate-300 text-slate-600 hover:border-slate-500'}`}
          >
            {formatLabel ? formatLabel(o) : String(o)}
          </button>
        ))}
      </div>
    </div>
  )
}

/** edit a wrestler's postseason / tournament points (Kyle 2026-12-05: "let me edit and save new values for those point
 *  totals"); empty = the calculation. Saved values replace the calculated parts from the next Recalculate on. */
function OverrideEditor({ r, current, onSaved, onClose }: { r: HammerRow; current?: { postseason: number | null; tournament: number | null }; onSaved: (v: { postseason: number | null; tournament: number | null } | null) => void; onClose: () => void }) {
  const [ps, setPs] = useState(current?.postseason != null ? String(current.postseason) : '')
  const [tour, setTour] = useState(current?.tournament != null ? String(current.tournament) : '')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  async function save(clear = false) {
    setBusy(true); setMsg(null)
    try {
      const body = { gender: GENDER, wrestler_id: r.wrestler_id, postseason: clear || ps === '' ? null : Number(ps), tournament: clear || tour === '' ? null : Number(tour) }
      const d = await (await fetch('/api/admin/hammer-scores/override', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json()
      if (d.error) { setMsg(d.error); return }
      onSaved(body.postseason == null && body.tournament == null ? null : { postseason: body.postseason, tournament: body.tournament })
      setMsg(clear ? 'Cleared — the calculation is back from the next Recalculate.' : 'Saved — it takes effect at the next Recalculate.')
      if (clear) { setPs(''); setTour('') }
    } finally { setBusy(false) }
  }
  return (
    <div className="flex flex-wrap items-center gap-3 text-xs">
      <span className="font-semibold text-slate-700">{r.first_name} {r.last_name}: your points</span>
      <label className="flex items-center gap-1">Postseason <input type="number" min={0} max={50} step="0.5" value={ps} placeholder={fmt(r.postseason_adjusted)} onChange={e => setPs(e.target.value)} className="w-20 border border-slate-300 px-1 py-0.5 text-right" /> <span className="text-slate-400">0–50</span></label>
      <label className="flex items-center gap-1">Tournament <input type="number" min={0} max={20} step="0.5" value={tour} placeholder={fmt(r.tournament_score)} onChange={e => setTour(e.target.value)} className="w-20 border border-slate-300 px-1 py-0.5 text-right" /> <span className="text-slate-400">0–20</span></label>
      <button onClick={() => save()} disabled={busy} className="bg-slate-900 px-3 py-1 font-semibold text-white disabled:opacity-40">Save</button>
      {current && <button onClick={() => save(true)} disabled={busy} className="border border-slate-300 px-3 py-1 font-semibold text-slate-700 disabled:opacity-40">Clear (use the calculation)</button>}
      <button onClick={onClose} className="text-slate-500 underline">close</button>
      <span className="text-slate-500">Leave a box empty to keep the calculation for that part.</span>
      {msg && <span className="font-semibold text-slate-800">{msg}</span>}
    </div>
  )
}

export function HammerScoresClientBoys({ rows, calculatedAt, overrides = {}, setOverrides, overridesReady = true }: { rows: HammerRow[]; calculatedAt: string | null; overrides?: Overrides; setOverrides?: (f: (o: Overrides) => Overrides) => void; overridesReady?: boolean }) {
  const [editing, setEditing] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [weightFilter, setWeightFilter]         = useState<string | null>(null)
  const [sectionFilter, setSectionFilter]       = useState<string | null>(null)
  const [classFilter, setClassFilter]           = useState<string | null>(null)
  const [regionFilter, setRegionFilter]         = useState<number | null>(null)
  const [districtFilter, setDistrictFilter]     = useState<number | null>(null)
  const [conferenceFilter, setConferenceFilter] = useState<string | null>(null)
  const [sortKey, setSortKey] = useState<SortKey>('weight_class')
  const [sortDir, setSortDir] = useState<SortDir>('asc')

  function handleSort(k: SortKey) {
    if (sortKey === k) setSortDir(d => d === 'desc' ? 'asc' : 'desc')
    else { setSortKey(k); setSortDir(k === 'weight_class' || k === 'section' ? 'asc' : 'desc') }
  }

  // Derive sorted unique option lists from all rows (not filtered, so options never disappear)
  const weightClasses = useMemo(() => {
    const s = new Set<string>()
    for (const r of rows) if (r.weight_class) s.add(r.weight_class)
    return [...s].sort((a, b) => Number(a) - Number(b))
  }, [rows])

  const sections = useMemo(() => {
    const s = new Set<string>()
    for (const r of rows) if (r.section) s.add(r.section)
    const ORDER = ['North I', 'North II', 'Central', 'South', 'Non-Public']
    return [...s].sort((a, b) => {
      const ai = ORDER.indexOf(a); const bi = ORDER.indexOf(b)
      return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi)
    })
  }, [rows])

  const classifications = useMemo(() => {
    const s = new Set<string>()
    for (const r of rows) if (r.classification) s.add(r.classification)
    const ORDER = ['1','2','3','4','5','A','B']
    return [...s].sort((a, b) => {
      const ai = ORDER.indexOf(a); const bi = ORDER.indexOf(b)
      return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi)
    })
  }, [rows])

  const regions = useMemo(() => {
    const s = new Set<number>()
    for (const r of rows) if (r.region != null) s.add(r.region)
    return [...s].sort((a, b) => a - b)
  }, [rows])

  const districts = useMemo(() => {
    const s = new Set<number>()
    for (const r of rows) if (r.district != null) s.add(r.district)
    return [...s].sort((a, b) => a - b)
  }, [rows])

  const conferences = useMemo(() => {
    const s = new Set<string>()
    for (const r of rows) if (r.conference) s.add(r.conference)
    return [...s].sort()
  }, [rows])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return rows.filter(r =>
      (!weightFilter    || r.weight_class    === weightFilter) &&
      (!sectionFilter   || r.section         === sectionFilter) &&
      (!classFilter     || r.classification  === classFilter) &&
      (!regionFilter    || r.region          === regionFilter) &&
      (!districtFilter  || r.district        === districtFilter) &&
      (!conferenceFilter || r.conference     === conferenceFilter) &&
      (!q || `${r.first_name} ${r.last_name}`.toLowerCase().includes(q))
    )
  }, [rows, query, weightFilter, sectionFilter, classFilter, regionFilter, districtFilter, conferenceFilter])

  const sorted = useMemo(() => {
    return [...filtered].sort((a, b) => {
      if (sortKey === 'weight_class') {
        const diff = Number(a.weight_class ?? 9999) - Number(b.weight_class ?? 9999)
        return sortDir === 'desc' ? -diff : diff
      }
      if (sortKey === 'section') {
        // By section, then by rating within it: each section's list reads as its own ranking
        const diff = sectionRank(a.section) - sectionRank(b.section)
        return (sortDir === 'desc' ? -diff : diff) || b.hammer_score - a.hammer_score
      }
      const diff = (a[sortKey] as number) - (b[sortKey] as number)
      return sortDir === 'desc' ? -diff : diff
    })
  }, [filtered, sortKey, sortDir])

  // # restarts in each section when sorted by section (a sectional ranking); otherwise it's the place in the list
  const rankOf = useMemo(() => {
    const out: number[] = []
    let n = 0
    sorted.forEach((r, i) => { n = sortKey === 'section' && i > 0 && sorted[i - 1].section !== r.section ? 1 : n + 1; out.push(n) })
    return out
  }, [sorted, sortKey])

  const activeFilterCount = [weightFilter, sectionFilter, classFilter, regionFilter, districtFilter, conferenceFilter].filter(Boolean).length

  return (
    <div>
      {/* Filter panel */}
      <div className="border border-slate-200 rounded p-3 mb-4 space-y-2 bg-slate-50">
        <ChipBar label="Weight" options={weightClasses} value={weightFilter} onChange={setWeightFilter} />
        <ChipBar label="Section" options={sections} value={sectionFilter} onChange={setSectionFilter} />
        <ChipBar label="Group" options={classifications} value={classFilter} onChange={setClassFilter} />
        {regions.length > 0 && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-400 shrink-0 w-20 text-right">Region</span>
            <select
              value={regionFilter ?? ''}
              onChange={e => setRegionFilter(e.target.value ? Number(e.target.value) : null)}
              className="text-xs border border-slate-300 px-2 py-0.5 bg-white text-slate-700 max-w-xs"
            >
              <option value="">All</option>
              {regions.map(r => <option key={r} value={r}>Region {r}</option>)}
            </select>
          </div>
        )}

        {districts.length > 0 && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-400 shrink-0 w-20 text-right">District</span>
            <select
              value={districtFilter ?? ''}
              onChange={e => setDistrictFilter(e.target.value ? Number(e.target.value) : null)}
              className="text-xs border border-slate-300 px-2 py-0.5 bg-white text-slate-700 max-w-xs"
            >
              <option value="">All</option>
              {districts.map(d => <option key={d} value={d}>District {d}</option>)}
            </select>
          </div>
        )}

        {conferences.length > 0 && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-400 shrink-0 w-20 text-right">Conference</span>
            <select
              value={conferenceFilter ?? ''}
              onChange={e => setConferenceFilter(e.target.value || null)}
              className="text-xs border border-slate-300 px-2 py-0.5 bg-white text-slate-700 max-w-xs"
            >
              <option value="">All</option>
              {conferences.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
        )}

        {activeFilterCount > 0 && (
          <div className="pt-1">
            <button
              onClick={() => { setWeightFilter(null); setSectionFilter(null); setClassFilter(null); setRegionFilter(null); setDistrictFilter(null); setConferenceFilter(null) }}
              className="text-xs text-slate-500 hover:text-slate-800 underline"
            >
              Clear all filters ({activeFilterCount} active)
            </button>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between mb-4 gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <input
            type="text"
            placeholder="Search wrestler…"
            value={query}
            onChange={e => setQuery(e.target.value)}
            className="border border-slate-300 px-3 py-1.5 text-sm w-56"
          />
          <span className="text-xs text-slate-400">{sorted.length.toLocaleString()} of {rows.length.toLocaleString()}</span>
        </div>
        <RecalcButton />
      </div>

      {calculatedAt && (
        <p className="text-xs text-slate-400 mb-3">Last calculated: {new Date(calculatedAt).toLocaleString()}</p>
      )}
      {!overridesReady && <p className="mb-3 border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">Run docs/migrations/20261205_wrestler_rating_overrides.sql to save your own postseason / tournament points.</p>}
      <p className="text-xs text-slate-500 mb-3">✎ on a row sets your own postseason or tournament points for him; <span className="font-semibold text-amber-700">amber</span> = your points (they replace the calculation from the next Recalculate on).</p>

      <div className="overflow-x-auto border border-slate-200">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 border-b border-slate-200">
            <tr>
              <th className="px-3 py-2 text-left text-slate-500 font-medium">#</th>
              <th className="px-3 py-2 text-left text-slate-500 font-medium">Wrestler</th>
              <SortHeader label="Section" sortKey="section"           current={sortKey} dir={sortDir} onSort={handleSort} />
              <SortHeader label="Wt"     sortKey="weight_class"       current={sortKey} dir={sortDir} onSort={handleSort} />
              <SortHeader label={RATING_SHORT} sortKey="hammer_score"       current={sortKey} dir={sortDir} onSort={handleSort} />
              <SortHeader label="PS"     sortKey="postseason_adjusted" current={sortKey} dir={sortDir} onSort={handleSort} />
              <SortHeader label="Tour"   sortKey="tournament_score"    current={sortKey} dir={sortDir} onSort={handleSort} />
              <SortHeader label="Match"  sortKey="match_score"         current={sortKey} dir={sortDir} onSort={handleSort} />
              <SortHeader label="Matches" sortKey="match_count"        current={sortKey} dir={sortDir} onSort={handleSort} />
              <th className="px-3 py-2 text-right text-slate-500 font-medium">Last Match</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {sorted.map((r, i) => (
              <Fragment key={r.wrestler_id}>
              <tr className="border-b border-slate-100 hover:bg-slate-50">
                <td className="px-3 py-1.5 text-slate-400">{rankOf[i]}</td>
                <td className="px-3 py-1.5">
                  <Link href={`/wrestler/${r.wrestler_id}`} className="font-medium text-slate-900 hover:underline">
                    {r.last_name}, {r.first_name}
                  </Link>
                </td>
                <td className="px-3 py-1.5 text-right text-slate-500 whitespace-nowrap">{r.section ?? '—'}</td>
                <td className="px-3 py-1.5 text-right text-slate-500">{r.weight_class ?? '—'}</td>
                <td className="px-3 py-1.5 text-right font-semibold text-slate-900">{fmt(r.hammer_score)}</td>
                <td className={`px-3 py-1.5 text-right ${overrides[r.wrestler_id]?.postseason != null ? 'font-semibold text-amber-700' : 'text-slate-600'}`} title={overrides[r.wrestler_id]?.postseason != null ? `Your points: ${overrides[r.wrestler_id]!.postseason}` : undefined}>{fmt(r.postseason_adjusted)}</td>
                <td className={`px-3 py-1.5 text-right ${overrides[r.wrestler_id]?.tournament != null ? 'font-semibold text-amber-700' : 'text-slate-600'}`} title={overrides[r.wrestler_id]?.tournament != null ? `Your points: ${overrides[r.wrestler_id]!.tournament}` : undefined}>{fmt(r.tournament_score)}</td>
                <td className="px-3 py-1.5 text-right text-slate-600">{fmt(r.match_score)}</td>
                <td className="px-3 py-1.5 text-right text-slate-400">{r.match_count}</td>
                <td className="px-3 py-1.5 text-right text-slate-400">{r.last_match_date ?? '—'}</td>
                <td className="px-3 py-1.5 text-right"><button onClick={() => setEditing(editing === r.wrestler_id ? null : r.wrestler_id)} className="text-slate-400 hover:text-slate-900" title="Set your own postseason / tournament points">✎</button></td>
              </tr>
              {editing === r.wrestler_id && (
                <tr className="border-b border-slate-200 bg-amber-50/40"><td colSpan={11} className="px-3 py-2">
                  <OverrideEditor r={r} current={overrides[r.wrestler_id]} onClose={() => setEditing(null)}
                    onSaved={v => setOverrides?.(o => { const n = { ...o }; if (v) n[r.wrestler_id] = v; else delete n[r.wrestler_id]; return n })} />
                </td></tr>
              )}
              </Fragment>
            ))}
          </tbody>
        </table>
        {sorted.length === 0 && <p className="text-center text-sm text-slate-400 py-8">No results</p>}
      </div>
    </div>
  )
}
