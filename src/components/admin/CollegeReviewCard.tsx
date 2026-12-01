'use client'
// One college entrant who might be ours (Kyle 2026-11-17): name, college, year / level / weight / place / seed, a
// Google search, "Not ours", each candidate with "This is him", and a search for someone else. The same card on the
// College page's Review tab and in Microcheck (src/lib/ncaa/review.ts).
import Link from 'next/link'
import { useState } from 'react'
import { reviewGoogleUrl, type ReviewRow } from '@/lib/ncaa/reviewShared'

/** For an entrant printed with no college ("?"): pick his college (Kyle 2026-11-30). Covers the same name's other
 *  years printed the same way. */
export function SetCollege({ id, gender, onSaved }: { id: number; gender: 'M' | 'F'; onSaved: (msg: string) => void }) {
  const [list, setList] = useState<{ id: number; name: string }[] | null>(null)
  const [pick, setPick] = useState('')
  const [busy, setBusy] = useState(false)
  async function open() { if (!list) setList((await (await fetch(`/api/admin/college?gender=${gender}&view=colleges`)).json()).colleges ?? []) }
  async function save() {
    if (!pick) return
    setBusy(true)
    try {
      const d = await (await fetch('/api/admin/college', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gender, id, action: 'set_college', college_id: Number(pick) }) })).json()
      onSaved(d.error ? `Not saved: ${d.error}` : `College set${d.also ? ` (and ${d.also} other year${d.also > 1 ? 's' : ''})` : ''}.`)
    } finally { setBusy(false) }
  }
  return (
    <span className="inline-flex items-center gap-1">
      <select value={pick} onFocus={open} onMouseDown={open} onChange={e => setPick(e.target.value)} className="border border-amber-300 bg-amber-50 px-1 py-0.5 text-xs">
        <option value="">College? pick it…</option>
        {(list ?? []).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
      {pick && <button disabled={busy} onClick={save} className="bg-slate-900 px-2 py-0.5 text-xs font-semibold text-white disabled:opacity-40">Set</button>}
    </span>
  )
}

const ord = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n % 100 >= 11 && n % 100 <= 13 ? 0 : n % 10] ?? 'th'}`

export function CollegeReviewCard({ row: r, gender, onAct, busy, onCollegeSet, onMerge }: { row: ReviewRow; gender: 'M' | 'F'; onAct: (action: 'accept' | 'not_ours', wrestlerId?: string) => void; busy?: boolean; onCollegeSet?: (msg: string) => void; onMerge?: (keep: string, drops: string[], name: { first_name: string; last_name: string }) => void }) {
  const [both, setBoth] = useState<string[]>([])
  const [keep, setKeep] = useState('')
  const [nm, setNm] = useState({ first_name: '', last_name: '' })
  const side = gender === 'F' ? 'girls' : 'boys'
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<{ id: string; display_name: string }[]>([])
  async function find(v: string) {
    setQ(v)
    if (v.trim().length < 3) { setHits([]); return }
    const d = await (await fetch(`/api/admin/search-wrestlers?gender=${gender}&q=${encodeURIComponent(v.trim())}`)).json()
    setHits(d.wrestlers ?? [])
  }
  const c = r.college
  return (
    <div className={`border border-slate-200 bg-white p-3 text-left ${busy ? 'opacity-50 pointer-events-none' : ''}`}>
      <div className="mb-1.5 flex flex-wrap items-center gap-2 text-sm">
        <span className="font-semibold text-slate-900">{r.name}</span>
        {c ? <span className="inline-block px-1.5 py-0.5 text-[11px] font-semibold" style={{ background: c.primary_color ?? '#334155', color: c.secondary_color ?? '#fff' }}>{c.name}</span>
          : onCollegeSet ? <SetCollege id={r.id} gender={gender} onSaved={onCollegeSet} /> : <span className="text-xs text-slate-500">{r.college_raw}</span>}
        <span className="text-slate-500">{(r.years?.length ? r.years : [r]).map(y => `${y.year} ${y.level} · ${y.weight}${y.place ? ` · ${ord(y.place)}` : ''}${y.seed ? ` · seed ${y.seed}` : ''}`).join('  |  ')}</span>
        <a href={reviewGoogleUrl(r)} target="_blank" rel="noopener noreferrer" className="text-xs text-sky-700 underline">Google him ↗</a>
        <button onClick={() => onAct('not_ours')} className="ml-auto border border-slate-300 px-2 py-0.5 text-xs text-slate-600 hover:bg-slate-50">Not ours</button>
      </div>
      <ul className="space-y-1">
        {r.candidates.map(cd => (
          <li key={cd.wrestler_id} className="flex flex-wrap items-center gap-2 text-sm">
            <button onClick={() => onAct('accept', cd.wrestler_id)} className="bg-emerald-700 px-2 py-0.5 text-xs font-semibold text-white hover:bg-emerald-800">This is him</button>
            <Link href={`/admin/${side}/wrestlers/${cd.wrestler_id}`} target="_blank" className="font-medium text-slate-800 hover:underline">{cd.name}</Link>
            <span className="text-slate-500">{cd.schools || '—'} · {cd.hs} · {cd.gap}</span>
            <span className="text-xs text-amber-700">{cd.why}</span>
          </li>
        ))}
      </ul>
      {/* one wrestler on two NJSIAA profiles (Kyle 2026-11-30: Sam / Samuel Kotch, Joey / Joseph Manginelli): tick both,
          pick the one to keep and the name; they merge and this entrant goes to him */}
      {onMerge && r.candidates.length > 1 && (
        <div className="mt-2 border-t border-slate-100 pt-1.5 text-xs">
          <div className="font-semibold text-slate-600">Same wrestler on two profiles? Tick each one that is him:</div>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
            {r.candidates.map(cd => (
              <label key={cd.wrestler_id} className="inline-flex items-center gap-1">
                <input type="checkbox" checked={both.includes(cd.wrestler_id)} onChange={e => {
                  const next = e.target.checked ? [...both, cd.wrestler_id] : both.filter(x => x !== cd.wrestler_id)
                  setBoth(next)
                  if (!next.includes(keep)) { setKeep(next[next.length - 1] ?? ''); const k = r.candidates.find(x => x.wrestler_id === next[next.length - 1]); const p = (k?.name ?? '').split(' '); setNm({ first_name: p.slice(0, -1).join(' '), last_name: p.slice(-1)[0] ?? '' }) }
                }} />
                {cd.name} <span className="text-slate-400">({cd.schools || '—'})</span>
              </label>
            ))}
          </div>
          {both.length > 1 && (
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <span className="text-slate-500">Keep</span>
              <select value={keep} onChange={e => setKeep(e.target.value)} className="border border-slate-300 px-1 py-0.5">
                {both.map(id => <option key={id} value={id}>{r.candidates.find(x => x.wrestler_id === id)?.name} ({r.candidates.find(x => x.wrestler_id === id)?.schools})</option>)}
              </select>
              <span className="text-slate-500">named</span>
              <input value={nm.first_name} onChange={e => setNm({ ...nm, first_name: e.target.value })} className="w-24 border border-slate-300 px-1 py-0.5" />
              <input value={nm.last_name} onChange={e => setNm({ ...nm, last_name: e.target.value })} className="w-28 border border-slate-300 px-1 py-0.5" />
              <button onClick={() => onMerge(keep, both.filter(x => x !== keep), nm)} className="bg-emerald-700 px-2 py-0.5 font-semibold text-white hover:bg-emerald-800">Merge them, and this is him</button>
            </div>
          )}
        </div>
      )}
      <div className="mt-1.5 flex flex-wrap items-center gap-2">
        <input value={q} onChange={e => find(e.target.value)} placeholder="Someone else? Search our wrestlers…" className="w-64 border border-slate-200 px-2 py-0.5 text-xs" />
        {hits.slice(0, 6).map(h => (
          <button key={h.id} onClick={() => onAct('accept', h.id)} className="border border-slate-300 px-2 py-0.5 text-xs hover:bg-slate-50">{h.display_name}</button>
        ))}
      </div>
      <p className="mt-1.5 text-[11px] text-slate-400">One card per wrestler at this college{r.years?.length > 1 ? ` (${r.years.length} NCAA years)` : ''}: a decision covers every year.</p>
    </div>
  )
}
