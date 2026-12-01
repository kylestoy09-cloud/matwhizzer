'use client'

// Split history careers (Kyle 2026-11-29: Jordan Burroughs showed 0 state titles; NJWH printed his 2006 title as
// "Jordon"). Every pair of history profiles at one school with names a letter apart, judged from the two careers
// (src/lib/historySplits.ts). Kyle merges a pair (src/lib/historySplitMerge.ts) or marks it two wrestlers.
import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useAdminGender } from '@/components/admin/AdminGenderContext'
import type { SplitPair, SplitSide, SplitVerdict } from '@/lib/historySplits'

const input = 'border border-slate-300 px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-black'
const GROUPS: { v: SplitVerdict | 'decided'; label: string; help: string }[] = [
  { v: 'same', label: 'Same kid', help: 'Same year, same weight: a region title and a state place (one kid per weight per school), or the same line printed twice.' },
  { v: 'likely', label: 'Likely same', help: "The careers don't overlap and fit one four-season career, the weight goes up or holds, and the names read as one name." },
  { v: 'check', label: 'Check', help: 'Fits one career, but the first names are two different real names (Dan / Don) or the weight drops: could be brothers.' },
  { v: 'two', label: 'Two kids', help: 'Together longer than four seasons, or two different wrestlers in the same year (both placed, or two weights).' },
  { v: 'decided', label: 'Marked two', help: 'Pairs you marked as two wrestlers.' },
]
const place = (n: number) => `${n}${['', 'st', 'nd', 'rd'][n] ?? 'th'}`
const fText = (f: SplitSide['finishes'][number]) => f.level === 'state' ? (f.place === 1 ? 'State champ' : `States ${place(f.place)}`) : `Region ${f.region ?? ''} champ`

function Career({ s, other }: { s: SplitSide; other: SplitSide }) {
  return (
    <div className="min-w-0">
      <div className="flex items-baseline gap-2">
        <Link href={`/wrestler/${s.id}`} target="_blank" className="font-medium text-slate-900 hover:underline">{s.name}</Link>
        <span className="text-[11px] text-slate-400">{s.finishes.length} finish{s.finishes.length === 1 ? '' : 'es'}{s.origin !== 'history' ? ' · has season records' : ''}</span>
      </div>
      <ul className="mt-0.5 text-xs text-slate-600">
        {s.finishes.map(f => (
          <li key={f.id} className={other.years.includes(f.year) ? 'text-slate-900' : ''}>
            <span className="tabular-nums">{f.year - 1}-{String(f.year).slice(2)}</span> · {fText(f)} · {f.weight}
            {f.name !== s.name && <span className="text-slate-400"> (“{f.name}”)</span>}
          </li>
        ))}
      </ul>
    </div>
  )
}

export function HistorySplitsClient() {
  const { gender: g, side, loaded } = useAdminGender()
  const gender = g === 'F' ? 'F' : 'M'
  const [data, setData] = useState<{ pairs: SplitPair[]; ready: boolean } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<SplitVerdict | 'decided'>('same')
  const [names, setNames] = useState<Record<string, { first_name: string; last_name: string }>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<Record<string, string>>({})
  const [done, setDone] = useState<Set<string>>(new Set())

  const load = useCallback(() => {
    if (!loaded) return
    setData(null); setError(null)
    fetch(`/api/admin/history-splits?gender=${gender}`).then(r => r.json()).then(d => (d.error ? setError(d.error) : setData(d))).catch(() => setError('Could not load the list'))
  }, [gender, loaded])
  useEffect(() => { load() }, [load])

  const live = useMemo(() => (data?.pairs ?? []).filter(p => !done.has(p.key)), [data, done])
  // a profile merged away drops every other pair it was in until the list reloads
  const gone = useMemo(() => new Set((data?.pairs ?? []).filter(p => done.has(p.key) && msg[p.key]?.startsWith('Merged')).map(p => p.b.id)), [data, done, msg])
  const shown = live.filter(p => (tab === 'decided' ? p.decided === 'two' : !p.decided && p.verdict === tab) && !gone.has(p.a.id) && !gone.has(p.b.id))
  const count = (v: SplitVerdict | 'decided') => live.filter(p => (v === 'decided' ? p.decided === 'two' : !p.decided && p.verdict === v)).length

  async function act(p: SplitPair, action: 'merge' | 'two' | 'reopen') {
    // the counts, then Kyle's OK before a profile is deleted (CLAUDE.md "Deleting Data"; review 2026-11-30)
    if (action === 'merge' && !window.confirm(`Merge ${p.b.name} into ${p.a.name}?\n\nMoves ${p.b.finishes.length} finish${p.b.finishes.length === 1 ? '' : 'es'} (and any college / world results) onto ${p.a.name}, then deletes the other profile. A backup is kept; it stops if that profile has anything else.`)) return
    setBusy(p.key)
    const r = await fetch('/api/admin/history-splits', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gender, key: p.key, keep: p.a.id, drop: p.b.id, action, name: names[p.key] ?? p.name }) }).then(r => r.json()).catch(() => ({ ok: false, error: 'Network error' }))
    setBusy(null)
    if (!r.ok) { setMsg(m => ({ ...m, [p.key]: r.error + (r.refs ? ` (${r.refs.map((x: { table: string; n: number }) => `${x.table} ${x.n}`).join(', ')})` : '') })); return }
    if (action === 'merge') { setMsg(m => ({ ...m, [p.key]: 'Merged' })); setDone(d => new Set(d).add(p.key)) }
    else setData(d => d && { ...d, pairs: d.pairs.map(x => x.key === p.key ? { ...x, decided: action === 'two' ? 'two' : null } : x) })
  }

  return (
    <div className="max-w-6xl mx-auto px-6 py-8">
      <h1 className="text-xl font-semibold text-slate-900">Split history careers</h1>
      <p className="text-sm text-slate-600 mt-1 max-w-3xl">
        One wrestler on two profiles because NJ Wrestling History spelled his name two ways (Jordan / Jordon Burroughs). Each pair is two profiles at the same school with names a letter apart, sorted by what the two careers say.
        Merging moves the second profile&apos;s finishes onto the first and deletes the second; it stops if the second has anything besides history finishes or college results.
      </p>
      {data && !data.ready && <p className="mt-3 border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">Run <code>docs/migrations/20261129_history_split_review.sql</code> in the Supabase SQL editor first. Until then nothing can be saved.</p>}
      {side === 'girls' && <p className="text-sm text-slate-500 mt-3">Girls history has no profiles made from it, so this list is for the boys side.</p>}
      {error && <p className="text-sm text-red-600 mt-4">{error}</p>}
      {!data && !error && <p className="text-sm text-slate-400 mt-4">Loading…</p>}
      {data && (
        <>
          <div className="flex flex-wrap gap-1 mt-4 border-b border-slate-200">
            {GROUPS.map(x => (
              <button key={x.v} onClick={() => setTab(x.v)} className={`px-3 py-1.5 text-sm -mb-px border-b-2 ${tab === x.v ? 'border-black text-slate-900 font-medium' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>
                {x.label} <span className="text-slate-400">{count(x.v)}</span>
              </button>
            ))}
          </div>
          <p className="text-xs text-slate-500 mt-2">{GROUPS.find(x => x.v === tab)!.help} Seasons both profiles have are in black.</p>
          {!shown.length && <p className="text-sm text-slate-400 mt-4">Nothing here.</p>}
          <div className="mt-3 divide-y divide-slate-200 border-y border-slate-200">
            {shown.map(p => {
              const nm = names[p.key] ?? p.name
              return (
                <div key={p.key} className="py-2.5 grid grid-cols-[1fr_1fr_16rem] gap-4 items-start">
                  <div className="col-span-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{p.school}</div>
                    <div className="grid grid-cols-2 gap-4 mt-1"><Career s={p.a} other={p.b} /><Career s={p.b} other={p.a} /></div>
                    <p className="text-xs text-slate-500 mt-1.5">{p.why}</p>
                  </div>
                  <div className="text-sm">
                    {tab === 'decided' ? (
                      <button disabled={busy === p.key} onClick={() => act(p, 'reopen')} className="border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50">Reopen</button>
                    ) : (
                      <>
                        <div className="text-[11px] text-slate-500">Name after a merge</div>
                        <div className="flex gap-1 mt-0.5">
                          <input className={`${input} w-24`} value={nm.first_name} onChange={e => setNames(n => ({ ...n, [p.key]: { ...nm, first_name: e.target.value } }))} />
                          <input className={`${input} w-28`} value={nm.last_name} onChange={e => setNames(n => ({ ...n, [p.key]: { ...nm, last_name: e.target.value } }))} />
                        </div>
                        <div className="flex gap-1 mt-1.5">
                          <button disabled={!data.ready || busy === p.key} onClick={() => act(p, 'merge')} className="bg-black text-white px-2.5 py-1 text-xs disabled:opacity-40">{busy === p.key ? 'Working…' : 'Merge'}</button>
                          <button disabled={!data.ready || busy === p.key} onClick={() => act(p, 'two')} className="border border-slate-300 px-2.5 py-1 text-xs hover:bg-slate-50 disabled:opacity-40">Two wrestlers</button>
                        </div>
                      </>
                    )}
                    {msg[p.key] && <p className={`text-xs mt-1 ${msg[p.key] === 'Merged' ? 'text-emerald-700' : 'text-red-600'}`}>{msg[p.key]}</p>}
                  </div>
                </div>
              )
            })}
          </div>
          {done.size > 0 && <p className="text-sm text-emerald-700 mt-3">{done.size} merged. <button onClick={() => { setDone(new Set()); setMsg({}); load() }} className="underline">Reload the list</button></p>}
        </>
      )}
    </div>
  )
}
