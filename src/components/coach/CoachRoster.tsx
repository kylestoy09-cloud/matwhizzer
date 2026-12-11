'use client'
// Coach area → Roster (Kyle 2026-12-11: "roster - this is where they can add/edit roster data"). This season's roster by
// weight; change a weight, take someone off, add last season's returning wrestlers in one click, find a wrestler on file,
// or add a kid who's new to us (Mat Whizzer makes the profile, so nobody gets two). /api/coach/roster has the rules.
import { useCallback, useEffect, useState } from 'react'
import { PublicLink } from './CoachContext'

type Line = { id: string; name: string; weight: number | null; grade: string | null; profile: string | null; waiting: boolean }
type Back = { id: string; name: string; grade: string | null }
type Found = { id: string; name: string; school: string | null; school_id: number | null }
const input = 'border border-slate-300 bg-white px-2 py-1 text-sm'

export function CoachRoster({ schoolId, program, side }: { schoolId: number; program: 'M' | 'F'; side: string }) {
  const q = `school=${schoolId}&program=${program}`
  const [season, setSeason] = useState('')
  const [weights, setWeights] = useState<number[]>([])
  const [lines, setLines] = useState<Line[]>([])
  const [back, setBack] = useState<Back[]>([])
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [first, setFirst] = useState(''); const [last, setLast] = useState('')
  const [grade, setGrade] = useState(''); const [weight, setWeight] = useState('')
  const [found, setFound] = useState<Found[] | null>(null)

  const load = useCallback(() => fetch(`/api/coach/roster?${q}`, { cache: 'no-store' }).then(r => r.json()).then(d => {
    if (d.error) { setMsg({ ok: false, text: d.error }); return }
    setSeason(d.season.label); setWeights(d.weights); setLines(d.lines); setBack(d.returning)
  }), [q])
  useEffect(() => { load() }, [load])

  const call = async (method: string, body: object) => {
    const r = await fetch('/api/coach/roster', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ school: schoolId, program, ...body }) })
    const d = await r.json().catch(() => ({}))
    if (!r.ok) { setMsg({ ok: false, text: d.error ?? 'Something went wrong' }); return null }
    setMsg(null); return d
  }
  const added = (d: { waiting?: boolean } | null, who: string) => {
    if (!d) return
    setMsg({ ok: true, text: d.waiting ? `${who} is added. Mat Whizzer checks new and transferring wrestlers before they show on your page, usually within a day.` : `${who} is on your roster.` })
    load()
  }
  // look for the name on file before adding a new kid
  useEffect(() => {
    const short = first.trim().length < 2 || last.trim().length < 2
    const t = setTimeout(() => short ? setFound(null) : fetch(`/api/coach/roster?${q}&q=${encodeURIComponent(`${first} ${last}`)}`, { cache: 'no-store' }).then(r => r.json()).then(d => setFound(d.found ?? [])), short ? 0 : 400)
    return () => clearTimeout(t)
  }, [first, last, q])

  const sorted = [...lines].sort((a, b) => (a.weight ?? 999) - (b.weight ?? 999) || a.name.localeCompare(b.name))
  const wSel = (v: number | null, on: (w: string) => void) => (
    <select value={v ?? ''} onChange={e => on(e.target.value)} className={input}>
      <option value="">—</option>{weights.map(w => <option key={w} value={w}>{w}</option>)}
    </select>
  )

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex items-baseline gap-3">
        <h1 className="text-xl font-bold">Roster</h1><span className="text-sm text-slate-500">{season}</span>
        <PublicLink href={`/${side}/schools/${schoolId}?tab=roster`} className="text-sm text-blue-700 underline">See your public roster</PublicLink>
      </div>
      {msg && <div className={`border px-3 py-2 text-sm ${msg.ok ? 'border-green-200 bg-green-50 text-green-800' : 'border-red-200 bg-red-50 text-red-700'}`}>{msg.text}</div>}

      <section>
        <h2 className="mb-1 font-semibold">This season ({lines.length})</h2>
        {lines.length === 0 ? <p className="text-sm text-slate-400">No one yet. Start with your returning wrestlers below.</p> : (
          <table className="w-full border border-slate-200 bg-white text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500"><tr><th className="px-3 py-1">Weight</th><th className="px-3 py-1">Name</th><th className="px-3 py-1">Grade</th><th className="px-3 py-1" /></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {sorted.map(l => (
                <tr key={l.id}>
                  <td className="px-3 py-1">{wSel(l.weight, async w => { if (await call('PATCH', { id: l.id, weight: w })) load() })}</td>
                  <td className="px-3 py-1">{l.profile ? <PublicLink quiet href={`/${side}/wrestler/${l.profile}`} className="hover:underline">{l.name}</PublicLink> : l.name}
                    {l.waiting && <span className="ml-2 rounded bg-amber-100 px-1.5 text-xs text-amber-800">Mat Whizzer is checking</span>}</td>
                  <td className="px-3 py-1">{l.grade ?? '—'}</td>
                  <td className="px-3 py-1 text-right"><button onClick={async () => { if (confirm(`Take ${l.name} off your roster?`) && await call('DELETE', { id: l.id })) load() }} className="text-xs text-slate-400 hover:text-red-600">Take off</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {back.length > 0 && (
        <section>
          <h2 className="mb-1 font-semibold">Returning from last season ({back.length})</h2>
          <p className="mb-2 text-xs text-slate-500">On your roster last season and not on it yet. Add the ones still with you.</p>
          <div className="flex flex-wrap gap-2">
            {back.map(r => <button key={r.id} onClick={async () => added(await call('POST', { wrestler_id: r.id }), r.name)} className="border border-slate-300 bg-white px-2 py-1 text-sm hover:bg-slate-50">+ {r.name}{r.grade ? `, ${r.grade}` : ''}</button>)}
            <button onClick={async () => { for (const r of back) await call('POST', { wrestler_id: r.id }); setMsg({ ok: true, text: 'Everyone returning is added.' }); load() }} className="bg-black px-3 py-1 text-sm font-semibold text-white">Add all</button>
          </div>
        </section>
      )}

      <section className="space-y-2 border border-slate-200 bg-white p-4">
        <h2 className="font-semibold">Add a wrestler</h2>
        <div className="flex flex-wrap gap-2">
          <input value={first} onChange={e => setFirst(e.target.value)} placeholder="First name" className={input} />
          <input value={last} onChange={e => setLast(e.target.value)} placeholder="Last name" className={input} />
          <select value={grade} onChange={e => setGrade(e.target.value)} className={input}><option value="">Grade</option>{['Fr', 'So', 'Jr', 'Sr'].map(g => <option key={g}>{g}</option>)}</select>
          {wSel(weight ? Number(weight) : null, setWeight)}
        </div>
        {found && found.length > 0 && (
          <div className="text-sm">
            <p className="text-xs text-slate-500">Already on Mat Whizzer? Pick them so they keep their record:</p>
            {found.map(f => (
              <button key={f.id} onClick={async () => { added(await call('POST', { wrestler_id: f.id, weight }), f.name); setFirst(''); setLast(''); setGrade(''); setWeight('') }} className="mr-2 mt-1 border border-slate-300 px-2 py-0.5 hover:bg-slate-50">
                {f.name}{f.school ? ` · ${f.school}` : ''}
              </button>
            ))}
          </div>
        )}
        <button disabled={!first.trim() || !last.trim() || !grade} onClick={async () => { added(await call('POST', { first, last, grade, weight }), `${first} ${last}`); setFirst(''); setLast(''); setGrade(''); setWeight('') }}
          className="bg-black px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-40">{found?.length ? 'None of these: add as new' : 'Add'}</button>
      </section>
    </div>
  )
}
