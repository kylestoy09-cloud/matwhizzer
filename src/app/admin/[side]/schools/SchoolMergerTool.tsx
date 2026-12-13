'use client'
// The Merger tool (Kyle 2026-12-13): two schools whose programs wrestle as one this season. Pick both, say which stays
// active (it carries the program and the results) and which goes inactive, name it, merge. Boys or girls, this season only.
import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'

type School = { id: number; display_name: string }
type Preview = { season: string; active: { id: number; name: string; roster: number }; inactive: { id: number; name: string; roster: number }; move: number; stay: string[]; listed: boolean; already: boolean; seasonName: string | null; error?: string }

function Pick({ schools, value, onPick, not, label }: { schools: School[]; value: School | null; onPick: (s: School | null) => void; not: number | null; label: string }) {
  const [q, setQ] = useState('')
  const t = q.trim().toLowerCase()
  const hits = t.length >= 2 ? schools.filter(s => s.id !== not && s.display_name.toLowerCase().includes(t)).slice(0, 8) : []
  return (
    <div className="relative flex-1 min-w-[220px]">
      <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      {value
        ? <div className="flex items-center justify-between border border-slate-400 bg-white px-2 py-1 text-sm"><span className="font-semibold">{value.display_name}</span><button onClick={() => onPick(null)} className="text-xs text-slate-500 underline">change</button></div>
        : <input value={q} onChange={e => setQ(e.target.value)} placeholder="Type a school name…" className="w-full border border-slate-300 px-2 py-1 text-sm" />}
      {!value && hits.length > 0 && (
        <div className="absolute left-0 right-0 top-full z-10 border border-slate-300 bg-white shadow">
          {hits.map(h => <button key={h.id} onClick={() => { onPick(h); setQ('') }} className="block w-full px-2 py-1 text-left text-sm hover:bg-slate-50">{h.display_name}</button>)}
        </div>
      )}
    </div>
  )
}

export function SchoolMergerTool({ schools }: { schools: School[] }) {
  const side = useParams<{ side: string }>()?.side === 'girls' ? 'girls' : 'boys'
  const gender = side === 'girls' ? 'F' : 'M'
  const [a, setA] = useState<School | null>(null)
  const [b, setB] = useState<School | null>(null)
  const [activeIs, setActiveIs] = useState<'a' | 'b'>('a')
  const [name, setName] = useState('')
  const [named, setNamed] = useState(false)
  const [pv, setPv] = useState<Preview | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const active = activeIs === 'a' ? a : b, inactive = activeIs === 'a' ? b : a

  useEffect(() => { if (a && b && !named) setName(`${active!.display_name}/${inactive!.display_name}`) }, [a, b, activeIs])   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    setPv(null)
    if (!active || !inactive) return
    let off = false
    fetch(`/api/admin/school-merge?gender=${gender}&active=${active.id}&inactive=${inactive.id}`, { cache: 'no-store' }).then(r => r.json()).then(d => { if (!off) { setPv(d); if (d.seasonName && !named) setName(d.seasonName) } }).catch(() => {})
    return () => { off = true }
  }, [active?.id, inactive?.id, gender])   // eslint-disable-line react-hooks/exhaustive-deps

  const merge = async () => {
    if (!active || !inactive || !pv) return
    if (!confirm(`Merge for ${pv.season} (${side})?\n\n${active.display_name} stays active and becomes "${name.trim()}".\n${inactive.display_name} goes inactive this season.${pv.move ? `\n${pv.move} roster wrestler${pv.move === 1 ? '' : 's'} move from ${inactive.display_name} to ${active.display_name}.` : ''}\n\nPast seasons are not changed.`)) return
    setBusy(true); setMsg(null)
    try {
      const d = await (await fetch('/api/admin/school-merge', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gender, activeId: active.id, inactiveId: inactive.id, name }) })).json()
      if (d.error) { setMsg({ ok: false, text: d.error }); return }
      setMsg({ ok: !d.failed?.length, text: `Merged for ${d.season}: ${active.display_name} is "${d.name}"; ${inactive.display_name} is inactive this season. ${d.moved} roster wrestler${d.moved === 1 ? '' : 's'} moved.${d.stayed?.length ? ` Already on ${active.display_name}'s roster, left alone: ${d.stayed.join(', ')}.` : ''}${d.failed?.length ? ` Not moved: ${d.failed.join('; ')}` : ''}` })
      setA(null); setB(null); setName(''); setNamed(false); setPv(null)
    } finally { setBusy(false) }
  }

  return (
    <div className="border border-slate-300 bg-white p-3 space-y-3">
      <div>
        <h2 className="text-sm font-semibold text-slate-800">Merger tool · {side === 'girls' ? 'Girls' : 'Boys'}</h2>
        <p className="text-xs text-slate-500">Two programs wrestling as one this season. Pick both schools, then which one stays active. This season only; past seasons keep their own names.</p>
      </div>
      <div className="flex flex-wrap gap-3">
        <Pick schools={schools} value={a} onPick={setA} not={b?.id ?? null} label="School 1" />
        <Pick schools={schools} value={b} onPick={setB} not={a?.id ?? null} label="School 2" />
      </div>
      {a && b && (
        <div className="space-y-2 text-sm">
          <div className="flex flex-wrap gap-x-6 gap-y-1">
            {([['a', a], ['b', b]] as const).map(([k, s]) => (
              <label key={k} className="flex items-center gap-1.5"><input type="radio" checked={activeIs === k} onChange={() => setActiveIs(k)} /><span><b>{s.display_name}</b> stays active; {(k === 'a' ? b : a).display_name} goes inactive</span></label>
            ))}
          </div>
          <label className="flex flex-wrap items-center gap-2"><span className="text-slate-600">Name this season</span><input value={name} onChange={e => { setName(e.target.value); setNamed(true) }} className="w-72 border border-slate-300 px-2 py-1" /></label>
          {pv?.error ? <p className="text-xs text-red-700">{pv.error}</p> : !pv ? <p className="text-xs text-slate-400">Checking rosters…</p> : (
            <div className="border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs text-slate-700 space-y-0.5">
              <p>{pv.season} rosters: <b>{pv.active.name}</b> {pv.active.roster} · <b>{pv.inactive.name}</b> {pv.inactive.roster}</p>
              <p>{pv.inactive.roster === 0 ? `${pv.inactive.name} has no roster this season, so nobody moves.` : `${pv.move} move from ${pv.inactive.name} to ${pv.active.name}.`}{pv.stay.length ? ` ${pv.stay.length} already on ${pv.active.name}'s roster and stay as they are: ${pv.stay.join(', ')}.` : ''}</p>
              {pv.already && <p className="font-semibold text-amber-800">{pv.inactive.name} is already merged into {pv.active.name} this season. Merging again updates the name and moves any roster wrestlers still on {pv.inactive.name}.</p>}
              {!pv.listed && <p className="font-semibold text-red-700">{pv.active.name} has no {side} program on the list, so it can&apos;t be the active school. Pick the other one.</p>}
            </div>
          )}
          <button onClick={merge} disabled={busy || !pv || !!pv.error || !pv.listed || !name.trim()} className="bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40">{busy ? 'Merging…' : 'Merge for this season'}</button>
        </div>
      )}
      {msg && <p className={`border px-2 py-1 text-xs ${msg.ok ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-red-300 bg-red-50 text-red-800'}`}>{msg.text}</p>}
    </div>
  )
}
