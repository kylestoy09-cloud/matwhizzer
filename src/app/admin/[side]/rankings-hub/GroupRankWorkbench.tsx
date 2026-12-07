'use client'
// Preseason county / conference / region rankings (Kyle 2026-12-04): top 7 overall and at each weight, starting from the
// average WRR of every rated wrestler on the rosters there; move up and down, Save. API: /api/admin/group-rank

import { Fragment, useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useAdminGender } from '@/components/admin/AdminGenderContext'
import { RATING_SHORT } from '@/lib/rating'

type Kind = 'county' | 'conference' | 'region' | 'district'
type Post = { district_champs: number; region_placers: number; state_qualifiers: number; state_podium: number }
type Row = { name: string; avg: number; wrestlers: number; schools: number; post: Post | null; top: { wrestler_id: string; name: string; school: string; wrr: number; weight: string | null }[]; avg_rank: number }
type Board = { rows: Row[]; saved: boolean; source: string; missing: number }

const KINDS: { id: Kind; label: string }[] = [{ id: 'county', label: 'Counties' }, { id: 'conference', label: 'Conferences' }, { id: 'region', label: 'Regions' }, { id: 'district', label: 'Districts' }]
const th = 'px-3 py-1 text-left text-[11px] font-semibold uppercase text-slate-500 whitespace-nowrap'
const td = 'px-3 py-1 text-sm whitespace-nowrap'

export function GroupRankWorkbench() {
  const { gender } = useAdminGender()
  const side = gender === 'F' ? 'girls' : 'boys'
  const [kind, setKind] = useState<Kind>('county')
  const [weight, setWeight] = useState(0)
  const [weights, setWeights] = useState<number[]>([])
  const [saved, setSaved] = useState<string[]>([])
  const [top, setTop] = useState(7)
  const [missingTable, setMissingTable] = useState(false)
  const [board, setBoard] = useState<Board | null>(null)
  const [order, setOrder] = useState<Row[]>([])
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [open, setOpen] = useState<string | null>(null)

  const loadSaved = useCallback(async () => {
    const d = await (await fetch(`/api/admin/group-rank?gender=${gender}`)).json()
    if (d.error) { setMsg({ ok: false, text: d.error }); return }
    setSaved(d.saved); setWeights(d.weights); setTop(d.top); setMissingTable(d.tableMissing)
  }, [gender])
  useEffect(() => { loadSaved() }, [loadSaved])

  const loadBoard = useCallback(async () => {
    setBusy(true); setOpen(null)
    try {
      const d = await (await fetch(`/api/admin/group-rank?gender=${gender}&kind=${kind}&weight=${weight}`)).json()
      if (d.error) { setMsg({ ok: false, text: d.error }); return }
      setBoard(d); setOrder(d.rows); setDirty(false)
    } finally { setBusy(false) }
  }, [gender, kind, weight])
  useEffect(() => { loadBoard() }, [loadBoard])

  const move = (i: number, to: number) => {
    if (to < 0 || to >= order.length) return
    setOrder(o => { const n = [...o]; const [r] = n.splice(i, 1); n.splice(to, 0, r); return n })
    setDirty(true)
  }
  const label = (w: number) => (w === 0 ? 'Overall' : String(w))
  // girls: no conferences (Kyle 2026-12-07)
  const kinds = gender === 'F' ? KINDS.filter(k => k.id !== 'conference') : KINDS
  const kindLabel = KINDS.find(k => k.id === kind)!.label

  async function save() {
    setBusy(true)
    try {
      const d = await (await fetch('/api/admin/group-rank', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gender, kind, weight, order: order.slice(0, top).map(r => r.name) }) })).json()
      if (d.error) { setMsg({ ok: false, text: d.error }); return }
      setDirty(false); setMsg({ ok: true, text: `${kindLabel} · ${label(weight)} saved (${d.saved}).` })
      await Promise.all([loadSaved(), loadBoard()])
    } finally { setBusy(false) }
  }

  // county and conference lists carry all four postseason counts; region lists State podium, district lists State qualifiers and podium (Kyle 2026-12-05)
  const full = kind === 'county' || kind === 'conference'
  const isSaved = (k: Kind, w: number) => saved.includes(`${k}|${w}`)

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-500">Preseason only. Each starts from the average {RATING_SHORT} of every rated wrestler on the rosters there (overall, or at the weight); a conference at a weight uses its top 6 there (fewer than 6 count the empty spots as 0); {gender === 'F' ? <>counties, overall and at each weight, use each one&apos;s top N, N = the average county size there, always rounded up (fewer than N count the empty spots as 0).</> : <>counties and conferences overall use each one&apos;s top N, N = the smallest one&apos;s number of rated wrestlers; counties at a weight use their top 25 (fewer than 25 count the empty spots as 0).</>} Move up and down, then Save; the top {top} are kept. District champs, region placers, State qualifiers and State podium count the wrestlers&apos; finishes last season.</p>
      {missingTable && <p className="border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">Run docs/migrations/20261205_preseason_group_rankings.sql to save lists.</p>}
      {msg && <div className={`border px-3 py-2 text-sm ${msg.ok ? 'border-green-200 bg-green-50 text-green-800' : 'border-red-200 bg-red-50 text-red-800'}`}>{msg.text} <button onClick={() => setMsg(null)} className="ml-2 text-xs underline">dismiss</button></div>}

      <div className="flex flex-wrap gap-1.5">
        {kinds.map(k => {
          const n = [0, ...weights].filter(w => isSaved(k.id, w)).length
          return <button key={k.id} onClick={() => setKind(k.id)} className={`border px-2.5 py-1 text-xs font-medium ${k.id === kind ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 text-slate-600 hover:bg-slate-50'}`}>{k.label} <span className="opacity-60">{n}/{weights.length + 1}</span></button>
        })}
      </div>
      <div className="flex flex-wrap gap-1">
        {[0, ...weights].map(w => (
          <button key={w} onClick={() => setWeight(w)}
            className={`border px-2.5 py-0.5 text-xs font-medium tabular-nums ${w === weight ? 'border-slate-900 bg-slate-900 text-white' : isSaved(kind, w) ? 'border-emerald-400 bg-emerald-50 text-emerald-800' : 'border-slate-300 text-slate-600 hover:bg-slate-50'}`}>
            {label(w)}{isSaved(kind, w) ? ' ✓' : ''}
          </button>
        ))}
      </div>

      {board && (
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-semibold text-slate-800">{kindLabel} · {label(weight)}</h2>
          <span className="text-xs text-slate-400">{order.length} {kindLabel.toLowerCase()} · order from: {board.source}{dirty ? ' (unsaved changes)' : ''}</span>
          {board.missing > 0 && <span className="text-xs text-amber-700">{board.missing} schools with rated wrestlers have no {kind} on file and are left out</span>}
          {/* Kyle 2026-12-05: put the list in average-WRR order (then Save to keep it) */}
          <button onClick={() => { setOrder(o => [...o].sort((a, b) => b.avg - a.avg)); setDirty(true) }} disabled={busy} className="ml-auto border border-slate-400 px-3 py-1 text-xs font-medium hover:bg-slate-50 disabled:opacity-40">Sort by Avg {RATING_SHORT}</button>
          <button onClick={save} disabled={busy || (!dirty && board.saved)} className="bg-slate-900 px-3 py-1 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-40">Save {kindLabel} · {label(weight)}</button>
        </div>
      )}

      {busy && !board ? <p className="text-sm text-slate-400">Loading…</p> : board && (
        <div className="overflow-x-auto border border-slate-200">
          <table className="min-w-full">
            <thead className="border-b border-slate-200 bg-slate-50"><tr>
              <th className={th}></th><th className={th}>Rank</th><th className={th}>{kindLabel.slice(0, -1).replace(/ie$/, 'y')}</th>
              <th className={th}>Avg {RATING_SHORT}</th><th className={th}>Avg #</th><th className={th}>Wrestlers</th><th className={th}>Schools</th>
              {full && <><th className={th} title="last season">Dist Champs</th><th className={th} title="last season, 1st–6th">Region Placers</th></>}
              {(full || kind === 'district') && <th className={th} title="last season">State Qualifiers</th>}
              <th className={th} title="last season, 1st–8th">State Podium</th>
              <th className={th}></th>
            </tr></thead>
            <tbody>
              {order.map((r, i) => (
                <Fragment key={r.name}>
                  {i === top && <tr><td colSpan={full ? 12 : kind === 'district' ? 10 : 9} className="border-t-2 border-slate-900 bg-slate-50 px-3 py-0.5 text-[11px] font-semibold uppercase text-slate-500">Not ranked</td></tr>}
                  <tr className={`border-t border-slate-100 ${i < top ? '' : 'text-slate-500'}`}>
                    <td className={`${td} text-slate-400`}>
                      <button onClick={() => move(i, i - 1)} className="px-1 hover:text-slate-900" title="Up">▲</button>
                      <button onClick={() => move(i, i + 1)} className="px-1 hover:text-slate-900" title="Down">▼</button>
                      <input type="number" min={1} max={order.length} placeholder="#" title="Move to"
                        onKeyDown={e => { if (e.key === 'Enter') { const n = Number((e.target as HTMLInputElement).value); if (n >= 1) move(i, n - 1); (e.target as HTMLInputElement).value = '' } }}
                        className="ml-1 w-10 border border-slate-200 px-1 text-xs" />
                    </td>
                    <td className={`${td} font-bold tabular-nums`}>{i < top ? i + 1 : ''}</td>
                    <td className={`${td} font-medium`}>{r.name}</td>
                    <td className={`${td} tabular-nums font-semibold`}>{r.avg.toFixed(2)}</td>
                    <td className={`${td} tabular-nums`}>{r.avg_rank}</td>
                    <td className={`${td} tabular-nums`}>{r.wrestlers}</td>
                    <td className={`${td} tabular-nums`}>{r.schools}</td>
                    {full && <>
                      <td className={`${td} tabular-nums`}>{r.post?.district_champs ?? ''}</td>
                      <td className={`${td} tabular-nums`}>{r.post?.region_placers ?? ''}</td>
                    </>}
                    {(full || kind === 'district') && <td className={`${td} tabular-nums`}>{r.post?.state_qualifiers ?? ''}</td>}
                    <td className={`${td} tabular-nums`}>{r.post?.state_podium ?? ''}</td>
                    <td className={td}><button onClick={() => setOpen(open === r.name ? null : r.name)} className="text-xs text-slate-500 underline">{open === r.name ? 'hide' : 'top 10 ▾'}</button></td>
                  </tr>
                  {open === r.name && (
                    <tr><td colSpan={full ? 12 : kind === 'district' ? 10 : 9} className="bg-slate-50 px-4 py-2">
                      <table className="text-xs"><tbody>
                        {r.top.map((w, j) => (
                          <tr key={w.wrestler_id}><td className="px-2 py-0.5 tabular-nums text-slate-400">{j + 1}</td>
                            <td className="px-2 py-0.5"><Link href={`/admin/${side}/wrestlers/${w.wrestler_id}`} className="hover:underline">{w.name}</Link></td>
                            <td className="px-2 py-0.5 text-slate-500">{w.school}</td>
                            <td className="px-2 py-0.5 tabular-nums text-slate-500">{w.weight ?? ''}</td>
                            <td className="px-2 py-0.5 tabular-nums font-semibold">{w.wrr.toFixed(1)}</td></tr>
                        ))}
                      </tbody></table>
                    </td></tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
