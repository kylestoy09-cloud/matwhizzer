'use client'
// Class rankings (Kyle 2026-12-06): by grade, for the State and each section, P4P and each weight, top 7. Starts from
// WRR; move wrestlers up and down, Save. A freshman row shows his best 2026 result. API: /api/admin/class-rank

import { Fragment, useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useAdminGender } from '@/components/admin/AdminGenderContext'
import { RATING_SHORT } from '@/lib/rating'

type Row = { wrestler_id: string; name: string; school: string | null; weight: string | null; wrr: number; wrr_rank: number; best_2026?: string | null }
type Board = { rows: Row[]; saved: boolean; source: string }
const GRADES: [string, string][] = [['Fr', 'Freshmen'], ['So', 'Sophomores'], ['Jr', 'Juniors'], ['Sr', 'Seniors']]
const th = 'px-3 py-1 text-left text-[11px] font-semibold uppercase text-slate-500 whitespace-nowrap'
const td = 'px-3 py-1 text-sm whitespace-nowrap'
const wl = (w: number) => (w === 0 ? 'P4P' : String(w))

export function ClassRankWorkbench() {
  const { gender } = useAdminGender()
  const side = gender === 'F' ? 'girls' : 'boys'
  const [grade, setGrade] = useState('Fr')
  const [scope, setScope] = useState('State')
  const [weight, setWeight] = useState(0)
  const [meta, setMeta] = useState<{ saved: string[]; sections: string[]; weights: number[]; top: number; tableMissing: boolean } | null>(null)
  const [board, setBoard] = useState<Board | null>(null)
  const [order, setOrder] = useState<Row[]>([])
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const loadMeta = useCallback(async () => {
    const d = await (await fetch(`/api/admin/class-rank?gender=${gender}`)).json()
    if (d.error) { setMsg({ ok: false, text: d.error }); return }
    setMeta(d)
  }, [gender])
  useEffect(() => { loadMeta() }, [loadMeta])

  const loadBoard = useCallback(async () => {
    setBusy(true)
    try {
      const d = await (await fetch(`/api/admin/class-rank?gender=${gender}&grade=${grade}&scope=${encodeURIComponent(scope)}&weight=${weight}`)).json()
      if (d.error) { setMsg({ ok: false, text: d.error }); return }
      setBoard(d); setOrder(d.rows); setDirty(false)
    } finally { setBusy(false) }
  }, [gender, grade, scope, weight])
  useEffect(() => { loadBoard() }, [loadBoard])

  const top = meta?.top ?? 7
  const move = (i: number, to: number) => {
    if (to < 0 || to >= order.length) return
    setOrder(o => { const n = [...o]; const [r] = n.splice(i, 1); n.splice(to, 0, r); return n })
    setDirty(true)
  }
  const gradeName = GRADES.find(g => g[0] === grade)![1]
  async function save() {
    setBusy(true)
    try {
      const d = await (await fetch('/api/admin/class-rank', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gender, grade, scope, weight, order: order.slice(0, top).map(r => r.wrestler_id) }) })).json()
      if (d.error) { setMsg({ ok: false, text: d.error }); return }
      setDirty(false); setMsg({ ok: true, text: `${gradeName} · ${scope} · ${wl(weight)} saved (${d.saved}).` })
      await Promise.all([loadMeta(), loadBoard()])
    } finally { setBusy(false) }
  }
  // save every unsaved list of the grade in WRR order (Kyle 2026-12-06: "give me a submit all button")
  async function saveAll() {
    if (!confirm(`Save every ${gradeName.toLowerCase()} list you haven't saved, in ${RATING_SHORT} order? Lists you've already saved stay as they are.`)) return
    if (dirty) await save()
    setBusy(true)
    try {
      const d = await (await fetch('/api/admin/class-rank', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gender, grade, all: true }) })).json()
      if (d.error) { setMsg({ ok: false, text: d.error }); return }
      setMsg({ ok: true, text: `${gradeName}: saved ${d.saved} lists in ${RATING_SHORT} order${d.already ? ` (${d.already} were already saved)` : ''} — all ${d.total} done.` })
      await Promise.all([loadMeta(), loadBoard()])
    } finally { setBusy(false) }
  }
  // every grade at once (Kyle 2026-12-07: "these rankings needs a submit all button")
  async function saveAllGrades() {
    if (!confirm(`Save every class list you haven't saved — all four grades — in ${RATING_SHORT} order? Lists you've already saved stay as they are.`)) return
    if (dirty) await save()
    setBusy(true)
    try {
      let n = 0
      for (const [gr] of GRADES) {
        const d = await (await fetch('/api/admin/class-rank', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gender, grade: gr, all: true }) })).json()
        if (d.error) { setMsg({ ok: false, text: `${gr}: ${d.error}` }); return }
        n += d.saved ?? 0
      }
      setMsg({ ok: true, text: `Saved ${n} lists across all four grades in ${RATING_SHORT} order.` })
      await Promise.all([loadMeta(), loadBoard()])
    } finally { setBusy(false) }
  }
  const isSaved = (gr: string, sc: string, w: number) => !!meta?.saved.includes(`${gr}|${sc}|${w}`)
  const total = (meta?.sections.length ?? 0) * (meta?.weights.length ?? 0)
  const savedFor = (gr: string) => (meta?.saved ?? []).filter(k => k.startsWith(`${gr}|`)).length

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-500">Preseason class rankings: each grade for the State and each section, pound-for-pound and each weight, top {top}. Each starts in {RATING_SHORT} order; move wrestlers up and down, then Save.</p>
      {meta?.tableMissing && <p className="border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">Run docs/migrations/20261206_class_ranking_lists.sql to save lists.</p>}
      {msg && <div className={`border px-3 py-2 text-sm ${msg.ok ? 'border-green-200 bg-green-50 text-green-800' : 'border-red-200 bg-red-50 text-red-800'}`}>{msg.text} <button onClick={() => setMsg(null)} className="ml-2 text-xs underline">dismiss</button></div>}

      <div className="flex flex-wrap gap-1.5">
        {GRADES.map(([k, l]) => <button key={k} onClick={() => setGrade(k)} className={`border px-2.5 py-1 text-xs font-medium ${k === grade ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 text-slate-600 hover:bg-slate-50'}`}>{l} <span className="opacity-60">{savedFor(k)}/{total}</span></button>)}
        <button onClick={saveAll} disabled={busy || !meta || meta.tableMissing || savedFor(grade) === total} className="ml-auto border border-slate-400 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-30">{busy ? 'Working…' : `Save all ${gradeName}`}</button>
        <button onClick={saveAllGrades} disabled={busy || !meta || meta.tableMissing || GRADES.every(([k]) => savedFor(k) === total)} className="border border-slate-900 bg-slate-900 px-3 py-1 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-30">{busy ? 'Working…' : 'Save all grades'}</button>
      </div>
      {/* scope × weight grid: ✓ = saved */}
      <div className="overflow-x-auto">
        <table className="text-xs"><tbody>
          {(meta?.sections ?? []).map(sc => (
            <tr key={sc}>
              <td className="pr-2 font-semibold text-slate-600 whitespace-nowrap">{sc}</td>
              {(meta?.weights ?? []).map(w => (
                <td key={w} className="p-0.5">
                  <button onClick={() => { setScope(sc); setWeight(w) }}
                    className={`w-11 border py-0.5 tabular-nums ${sc === scope && w === weight ? 'border-slate-900 bg-slate-900 text-white' : isSaved(grade, sc, w) ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
                    {wl(w)}{isSaved(grade, sc, w) ? '✓' : ''}
                  </button>
                </td>
              ))}
            </tr>
          ))}
        </tbody></table>
      </div>

      {board && (
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-semibold text-slate-800">{gradeName} · {scope} · {wl(weight)}</h2>
          <span className="text-xs text-slate-400">order from: {board.source}{dirty ? ' (unsaved changes)' : ''}</span>
          <button onClick={() => { setOrder(o => [...o].sort((a, b) => b.wrr - a.wrr)); setDirty(true) }} disabled={busy} className="ml-auto border border-slate-400 px-3 py-1 text-xs font-medium hover:bg-slate-50 disabled:opacity-40">Sort by {RATING_SHORT}</button>
          <button onClick={save} disabled={busy || (!dirty && board.saved)} className="bg-slate-900 px-3 py-1 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-40">Save</button>
        </div>
      )}

      {busy && !board ? <p className="text-sm text-slate-400">Loading…</p> : board && (
        <div className="overflow-x-auto border border-slate-200">
          <table className="min-w-full">
            <thead className="border-b border-slate-200 bg-slate-50"><tr>
              <th className={th}></th><th className={th}>Rank</th><th className={th}>Wrestler</th><th className={th}>School</th><th className={th}>Wt</th>
              <th className={th}>{RATING_SHORT}</th><th className={th}>{RATING_SHORT} #</th>{grade === 'Fr' && <th className={th}>Best result in 2026</th>}
            </tr></thead>
            <tbody>
              {order.map((r, i) => (
                <Fragment key={r.wrestler_id}>
                  {i === top && <tr><td colSpan={8} className="border-t-2 border-slate-900 bg-slate-50 px-3 py-0.5 text-[11px] font-semibold uppercase text-slate-500">Not ranked</td></tr>}
                  <tr className={`border-t border-slate-100 ${i < top ? '' : 'text-slate-500'}`}>
                    <td className={`${td} text-slate-400`}>
                      <button onClick={() => move(i, i - 1)} className="px-1 hover:text-slate-900" title="Up">▲</button>
                      <button onClick={() => move(i, i + 1)} className="px-1 hover:text-slate-900" title="Down">▼</button>
                      <input type="number" min={1} max={order.length} placeholder="#" title="Move to"
                        onKeyDown={e => { if (e.key === 'Enter') { const n = Number((e.target as HTMLInputElement).value); if (n >= 1) move(i, n - 1); (e.target as HTMLInputElement).value = '' } }}
                        className="ml-1 w-10 border border-slate-200 px-1 text-xs" />
                    </td>
                    <td className={`${td} font-bold tabular-nums`}>{i < top ? i + 1 : ''}</td>
                    <td className={td}><Link href={`/admin/${side}/wrestlers/${r.wrestler_id}`} className="font-medium text-slate-900 hover:underline">{r.name}</Link></td>
                    <td className={`${td} text-slate-600`}>{r.school ?? '—'}</td>
                    <td className={`${td} tabular-nums text-slate-500`}>{r.weight ?? ''}</td>
                    <td className={`${td} tabular-nums`}>{r.wrr.toFixed(1)}</td>
                    <td className={`${td} tabular-nums`}>{r.wrr_rank}</td>
                    {grade === 'Fr' && <td className={`${td} text-slate-600`}>{r.best_2026 ?? '—'}</td>}
                  </tr>
                </Fragment>
              ))}
            </tbody>
          </table>
          {!order.length && <p className="px-3 py-4 text-sm text-slate-400">No rated {gradeName.toLowerCase()} here.</p>}
        </div>
      )}
    </div>
  )
}
