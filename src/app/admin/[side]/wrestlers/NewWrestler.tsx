'use client'
// New wrestler by hand (Kyle 2026-12-10): name, school, class and weight; before making him, what we may already have —
// a profile with that name (open it instead), his line on the school's Track roster (linked), and Middle School /
// Offseason Hub kids with that name (tick to link). /api/admin/new-wrestler does the work.
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import type { ProspectCandidate } from '@/app/admin/[side]/import-rtf/types'

type Setup = { season: { id: number; label: string }; weights: number[]; classes: { year: number; grade: string }[] }
type School = { id: number; display_name: string }
type Checks = {
  onFile: { id: string; name: string; line: string; same: boolean }[]
  track: { id: string; name: string; weight: number | null; grade: string | null; same: boolean }[]
  prospects: ProspectCandidate[]
}
const input = 'w-full border border-slate-300 px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-slate-400'
const label = 'block text-xs font-semibold text-slate-600 mb-1'

export function NewWrestler({ gender, side, onClose }: { gender: 'M' | 'F'; side: string; onClose: () => void }) {
  const router = useRouter()
  const [setup, setSetup] = useState<Setup | null>(null)
  const [first, setFirst] = useState('')
  const [last, setLast] = useState('')
  const [oos, setOos] = useState(false)
  const [schoolQ, setSchoolQ] = useState('')
  const [schools, setSchools] = useState<School[]>([])
  const [school, setSchool] = useState<School | null>(null)
  const [classYear, setClassYear] = useState('')
  const [weight, setWeight] = useState('')
  const [checks, setChecks] = useState<Checks | null>(null)
  const [checking, setChecking] = useState(false)
  const [trackLine, setTrackLine] = useState<string | null>(null)
  const [hub, setHub] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => { fetch(`/api/admin/new-wrestler?gender=${gender}`).then(r => r.json()).then(j => j.error ? setError(j.error) : setSetup(j)).catch(() => setError('Could not load')) }, [gender])

  // the school picker
  useEffect(() => {
    if (school && schoolQ === school.display_name) return
    if (schoolQ.trim().length < 2) { setSchools([]); return }
    const t = setTimeout(() => fetch(`/api/admin/search-schools?q=${encodeURIComponent(schoolQ)}&limit=8${oos ? '&oos=true' : ''}`).then(r => r.json()).then(j => setSchools(j.schools ?? [])).catch(() => setSchools([])), 250)
    return () => clearTimeout(t)
  }, [schoolQ, oos, school])

  // what we may already have, a moment after the name or school changes
  useEffect(() => {
    if (!first.trim() || last.trim().length < 2) { setChecks(null); return }
    let live = true
    setChecking(true)
    const t = setTimeout(() => {
      fetch(`/api/admin/new-wrestler?gender=${gender}&first=${encodeURIComponent(first)}&last=${encodeURIComponent(last)}${school ? `&school_id=${school.id}` : ''}`)
        .then(r => r.json()).then(j => { if (!live) return; setChecks(j.error ? null : j); if (j.error) setError(j.error)
          // his own Track line, when there's exactly one with his name: picked
          const same = (j.track ?? []).filter((l: Checks['track'][number]) => l.same)
          if (same.length === 1) pickLine(same[0]); else setTrackLine(null)
          setHub(new Set()) })
        .catch(() => live && setError('Could not check'))
        .finally(() => live && setChecking(false))
    }, 500)
    return () => { live = false; clearTimeout(t) }
  }, [first, last, school, gender])

  // a Track line brings its weight and grade when ours are blank
  const pickLine = (l: Checks['track'][number] | null) => {
    setTrackLine(l?.id ?? null)
    if (!l || !setup) return
    if (!weight && l.weight && setup.weights.includes(l.weight)) setWeight(String(l.weight))
    const c = setup.classes.find(c => c.grade === l.grade)
    if (!classYear && c) setClassYear(String(c.year))
  }
  const hubKey = (p: ProspectCandidate) => `${p.pool}:${p.prospect_id}`
  const sameOnFile = checks?.onFile.filter(o => o.same) ?? []

  const create = async () => {
    setBusy(true); setError(null)
    try {
      const r = await fetch('/api/admin/new-wrestler', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
        gender, first, last, school_id: school?.id, class_year: Number(classYear), weight: weight || null, track_line: trackLine,
        prospects: [...hub].map(k => { const [pool, id] = k.split(':'); return { pool, prospect_id: Number(id) } }),
      }) })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error ?? 'Failed')
      if (j.problems?.length) alert(`Made, with problems:\n${j.problems.join('\n')}`)
      router.push(`/admin/${side}/wrestlers/${j.id}`)
    } catch (e) { setError((e as Error).message); setBusy(false) }
  }
  const ready = first.trim() && last.trim() && school && classYear && !busy

  if (!setup) return <div className="border border-slate-200 p-4 text-sm text-slate-500">{error ?? 'Loading…'}</div>
  return (
    <div className="border border-slate-300 bg-white p-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold text-slate-900">New wrestler · {side === 'girls' ? 'Girls' : 'Boys'} · {setup.season.label}</h2>
        <button onClick={onClose} className="text-xs text-slate-500 hover:text-slate-800">Cancel</button>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3">
        <div><label className={label}>First name</label><input className={input} value={first} onChange={e => setFirst(e.target.value)} autoFocus /></div>
        <div><label className={label}>Last name</label><input className={input} value={last} onChange={e => setLast(e.target.value)} /></div>
        <div className="relative col-span-2">
          <label className={label}>School <span className="ml-2 font-normal"><label className="inline-flex items-center gap-1"><input type="checkbox" checked={oos} onChange={e => { setOos(e.target.checked); setSchool(null); setSchoolQ('') }} /> out of state / non-NJSIAA</label></span></label>
          <input className={input} value={schoolQ} onChange={e => { setSchoolQ(e.target.value); setSchool(null) }} placeholder="Search schools…" />
          {!school && schools.length > 0 && (
            <div className="absolute left-0 right-0 z-20 mt-0.5 max-h-60 overflow-auto border border-slate-300 bg-white shadow">
              {schools.map(s => <button key={s.id} onClick={() => { setSchool(s); setSchoolQ(s.display_name); setSchools([]) }} className="block w-full px-2 py-1 text-left text-sm hover:bg-blue-50">{s.display_name}</button>)}
            </div>
          )}
        </div>
        <div>
          <label className={label}>Class</label>
          <select className={input} value={classYear} onChange={e => setClassYear(e.target.value)}>
            <option value="">Pick…</option>
            {setup.classes.map(c => <option key={c.year} value={c.year}>Class of {c.year} ({c.grade} this season)</option>)}
          </select>
        </div>
        <div>
          <label className={label}>Weight</label>
          <select className={input} value={weight} onChange={e => setWeight(e.target.value)}>
            <option value="">Not sure yet</option>
            {setup.weights.map(w => <option key={w} value={w}>{w}</option>)}
          </select>
        </div>
      </div>

      {/* what we may already have */}
      {(checking || checks) && (
        <div className="mt-4 space-y-3 border-t border-slate-200 pt-3 text-sm">
          {checking && <p className="text-xs text-slate-400">Checking what we already have…</p>}
          {checks && (
            <>
              <div>
                <p className={label}>Already on file?</p>
                {checks.onFile.length ? (
                  <ul className="space-y-0.5">
                    {checks.onFile.map(o => (
                      <li key={o.id} className={o.same ? 'font-semibold text-amber-800' : 'text-slate-600'}>
                        <Link href={`/admin/${side}/wrestlers/${o.id}`} target="_blank" className="underline">{o.name}</Link> <span className="text-xs font-normal text-slate-500">{o.line}</span>
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-xs text-slate-500">No one with that name.</p>}
                {sameOnFile.length > 0 && <p className="mt-1 text-xs text-amber-800">Someone with this exact name is on file. If it&apos;s him, open his profile (Transfers moves him to a new team) instead of making a second one.</p>}
              </div>

              {school && (
                <div>
                  <p className={label}>{school.display_name}&apos;s Track roster this season</p>
                  {checks.track.length ? (
                    <div className="space-y-0.5">
                      {checks.track.map(l => (
                        <label key={l.id} className="flex items-center gap-2"><input type="radio" checked={trackLine === l.id} onChange={() => pickLine(l)} /> {l.name} <span className="text-xs text-slate-500">{[l.weight, l.grade].filter(Boolean).join(' · ')}</span></label>
                      ))}
                      <label className="flex items-center gap-2 text-slate-500"><input type="radio" checked={trackLine === null} onChange={() => pickLine(null)} /> None of these — add him to the roster</label>
                    </div>
                  ) : <p className="text-xs text-slate-500">Not on their Track roster with that name: he&apos;ll be added to the roster.</p>}
                </div>
              )}

              <div>
                <p className={label}>Off-season and middle school records</p>
                {checks.prospects.length ? checks.prospects.map(p => (
                  <label key={hubKey(p)} className="flex items-start gap-2 py-0.5">
                    <input type="checkbox" className="mt-1" checked={hub.has(hubKey(p))} onChange={e => { const n = new Set(hub); if (e.target.checked) n.add(hubKey(p)); else n.delete(hubKey(p)); setHub(n) }} />
                    <span>
                      <b>{p.primary_name}</b> <span className="text-xs text-slate-500">{p.pool === 'X' ? 'Middle School Hub' : 'Offseason Hub'}{p.score < 100 ? ' · close name' : ''}</span>
                      <span className="block text-xs text-slate-500">{p.finishes.slice(0, 4).map(f => `${f.label} ${f.tournament_name} ${f.season} (${f.weight})`).join(' · ') || 'no finishes'}</span>
                    </span>
                  </label>
                )) : <p className="text-xs text-slate-500">No unlinked hub kids with that name.</p>}
              </div>
            </>
          )}
        </div>
      )}

      {error && <p className="mt-3 border border-red-200 bg-red-50 px-2 py-1 text-sm text-red-700">{error}</p>}
      <div className="mt-4 flex items-center gap-3">
        <button disabled={!ready} onClick={create} className="border border-slate-900 bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white disabled:border-slate-300 disabled:bg-slate-200 disabled:text-slate-400">{busy ? 'Making…' : 'Make the profile'}</button>
        {!ready && !busy && <span className="text-xs text-slate-400">Name, school and class are needed; weight can wait.</span>}
      </div>
    </div>
  )
}
