'use client'
// The tournament rating scale (Kyle 2026-12-03), on In-season · Set up: the scale (editable), every tournament this
// season against it, the red flags, and "rate by the scale" for the ones not rated yet (or any picked). Out-of-state
// tournaments are rated by hand. src/lib/tournamentRating.ts
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { useAdminGender } from '@/components/admin/AdminGenderContext'
import type { RatingRow, Cutoffs } from '@/lib/tournamentRating'

const KEYS = ['5', '10', '15', '20'] as const
type Sort = 'date' | 'name' | 'rated' | 'scale' | 'sq' | 'rq' | 'teams'
type Measure = 'sq' | 'rq'
type Points = Record<string, number[]>
const VALS = ['20', '15', '10', '5', '1']

// full: the Hub's Rating scale tab (Kyle 2026-12-14): every tournament listed, the measure switch (state / region
// qualifiers) and the points-by-place table
export function RatingScalePanel({ full = false }: { full?: boolean }) {
  const { gender, side } = useAdminGender()
  const [d, setD] = useState<{ season: string; cutoffs: Cutoffs; saved: boolean; rows: RatingRow[]; measure: Measure; sq: Cutoffs; rq: Cutoffs; points: Points; participant: Record<string, number>; unlinked?: { id: string; name: string; kind: string; date: string; teams: number }[] } | null>(null)
  const [edit, setEdit] = useState<Cutoffs | null>(null)
  const [open, setOpen] = useState(true)
  const [show, setShow] = useState<'flags' | 'all'>(full ? 'all' : 'flags')
  const [measure, setMeasure] = useState<Measure>('sq')
  const [pts, setPts] = useState<Points | null>(null)
  const [part, setPart] = useState<Record<string, number>>({})
  const [sort, setSort] = useState<{ k: Sort; dir: 1 | -1 }>({ k: 'date', dir: 1 })
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const load = useCallback(() => { fetch(`/api/admin/tournament-rating?gender=${gender}`).then(r => r.json()).then(x => { if (x.error) setMsg(x.error); else { setD(x); setEdit(x.cutoffs); setMeasure(x.measure ?? 'sq'); setPts(x.points ?? null); setPart(x.participant ?? {}) } }) }, [gender])
  useEffect(() => { load() }, [load])
  const post = async (body: Record<string, unknown>) => {
    setBusy(true); setMsg(null)
    try { const r = await (await fetch('/api/admin/tournament-rating', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ gender, season: d?.season, ...body }) })).json(); if (r.error) setMsg(r.error); else load(); return r }
    finally { setBusy(false) }
  }
  // the scale as edited, applied live in the table (Save keeps it)
  const cut = edit ?? d?.cutoffs
  const mOf = (r: { sq: number; rq: number }) => (measure === 'rq' ? r.rq : r.sq)
  const rateOf = (sq: number) => (!cut ? 1 : sq >= cut['20'] ? 20 : sq >= cut['15'] ? 15 : sq >= cut['10'] ? 10 : sq >= cut['5'] ? 5 : 1)
  const ready = (r: RatingRow) => r.seeded || r.basis === 'wrestled'
  const rows = useMemo(() => {
    const list = (d?.rows ?? []).map(r => ({ ...r, scale: r.basis === 'teams' || r.basis === 'wrestled' ? rateOf(mOf(r)) : r.last && r.basis === 'last season' ? rateOf(mOf(r.last)) : r.scale }))
    // a tournament's point value is looked at once its seeds are in (Kyle 2026-12-13: "i don't even know who is 100% at
    // the tournament yet"): until then it isn't listed here; it is reviewed on its own Seed step
    const shown = show === 'all' ? list : list.filter(r => ready(r) && (r.flags.some(f => f.tone !== 'grey') || (!r.oos && r.rated != null && r.rated !== r.scale)))
    const v = (r: (typeof list)[number]) => sort.k === 'date' ? r.date ?? '' : sort.k === 'name' ? r.name : sort.k === 'rated' ? r.rated ?? -1 : sort.k === 'scale' ? r.scale : sort.k === 'sq' ? r.sq : sort.k === 'rq' ? r.rq : r.teams
    return [...shown].sort((a, b) => { const x = v(a), y = v(b); return (x < y ? -1 : x > y ? 1 : 0) * sort.dir })
  }, [d, show, sort, cut, measure]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return <div className="mx-4 mt-3 border border-slate-200 bg-white p-3 text-sm text-slate-400">{msg ?? 'Loading the rating scale…'}</div>
  const unrated = d.rows.filter(r => !r.oos && r.rated == null && r.basis !== 'none')
  const off = d.rows.filter(r => ready(r) && !r.oos && r.rated != null && r.rated !== rateOf(mOf(r)) && r.basis !== 'none' && r.basis !== 'last season')
  const waiting = d.rows.filter(r => !ready(r)).length
  const dirty = (!!edit && KEYS.some(k => edit[k] !== d.cutoffs[k])) || measure !== d.measure
  const ptsDirty = !!pts && (JSON.stringify(pts) !== JSON.stringify(d.points) || VALS.some(v => (part[v] ?? 0) !== (d.participant?.[v] ?? 0)))
  const word = measure === 'rq' ? 'region qualifiers' : 'state qualifiers'
  const H = ({ k, children, right }: { k: Sort; children: React.ReactNode; right?: boolean }) => (
    <th onClick={() => setSort(s => ({ k, dir: s.k === k ? (s.dir === 1 ? -1 : 1) : 1 }))} className={`cursor-pointer select-none px-2 py-1 ${right ? 'text-right' : 'text-left'} hover:text-slate-900`}>{children}{sort.k === k ? (sort.dir === 1 ? ' ▲' : ' ▼') : ''}</th>
  )
  return (
    <section className="mx-4 mt-3 border border-slate-200 bg-white text-sm">
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-slate-50 px-3 py-2">
        <button onClick={() => setOpen(o => !o)} className="font-semibold text-slate-800">{open ? '▾' : '▸'} Rating scale · {d.season}</button>
        <span className="text-xs text-slate-500">{unrated.length} in-state not rated · {off.length} rated off the scale · {d.rows.filter(r => ready(r) && r.flags.some(f => f.tone === 'red')).length} red flags · {waiting} not seeded yet (reviewed when their seeds go in) · {d.rows.filter(r => r.oos).length} out of state (by hand)</span>
        {/* Update ratings (Kyle 2026-12-04): re-rate from the newest rosters and teams; your own ratings stay */}
        <button disabled={busy} onClick={async () => {
          const r = await post({ action: 'refresh' })
          if (r && !r.error) setMsg(r.set ? `Updated ${r.set}: ${r.changed.join(' · ')}` : `All ratings are current.${r.yours?.length ? ` Yours that differ from the scale (left as you set them): ${r.yours.join(' · ')}` : ''}`)
        }} className="ml-auto bg-slate-900 px-3 py-1 text-xs font-semibold text-white disabled:opacity-40">{busy ? 'Updating…' : 'Update ratings'}</button>
        {!d.saved && <span className="text-xs text-amber-700">Scale not saved yet: run docs/migrations/20261203_tournament_rating_scale.sql to keep changes.</span>}
      </div>
      {!!d.unlinked?.length && (
        // on the schedule as a tournament but not in the Hub: it shows on Scores with no tournament page
        <div className="border-b border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
          <b>On the schedule as a tournament, not in the Hub ({d.unlinked.length}):</b>{' '}
          {d.unlinked.map(u => `${u.date.slice(5)} ${u.name} (${u.teams} teams)`).join(' · ')}.{' '}
          Set each up here (New tournament / last season&apos;s), or change it to a dual / tri / quad in the <a href={`/admin/${side}/schedule-intake`} className="underline">Schedule Import</a>.
        </div>
      )}
      {open && (
        <div className="space-y-3 p-3">
          <div className="flex flex-wrap items-end gap-3 text-xs">
            {full && <span className="flex border border-slate-300">{(['rq', 'sq'] as const).map(k => <button key={k} onClick={() => { setMeasure(k); setEdit(k === d.measure ? d.cutoffs : d[k]) }} className={`px-2 py-1 ${measure === k ? 'bg-slate-900 text-white' : 'text-slate-600'}`}>{k === 'rq' ? 'Region qualifiers' : 'State qualifiers'}{d.measure === k ? ' (in use)' : ''}</button>)}</span>}
            <span className="text-slate-600">Expected returning {word} (its teams&apos; rosters) where each value starts:</span>
            <span className="border border-slate-200 px-2 py-1">1 below {cut?.['5']}</span>
            {KEYS.map(k => (
              <label key={k} className="flex items-center gap-1 border border-slate-200 px-2 py-1">{k} from
                <input type="number" min={0} value={edit?.[k] ?? ''} onChange={e => setEdit(c => ({ ...(c ?? d.cutoffs), [k]: Number(e.target.value) }))} className="w-14 border border-slate-300 px-1" />
              </label>
            ))}
            <button disabled={busy || !dirty} onClick={() => post({ action: 'scale', cutoffs: edit, measure })} className="bg-slate-900 px-3 py-1 font-semibold text-white disabled:opacity-40">Save the scale</button>
            {dirty && <button onClick={() => { setEdit(d.cutoffs); setMeasure(d.measure) }} className="underline text-slate-500">reset</button>}
            {full && measure !== d.measure && <span className="text-amber-700">Previewing {word}: the table below shows what each tournament would rate. Save the scale to switch to it.</span>}
            <span className="text-slate-400">Starting scale fit to last season's ratings: 40 of 62 exact, one two steps off. Individual tournaments are rated by it whenever their teams change (dual tournaments aren't rated); a rating you set stays yours.</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button disabled={busy || !unrated.length || dirty} onClick={() => post({ action: 'apply', registry_ids: unrated.map(r => r.registry_id) }).then(r => r && !r.error && setMsg(`Rated ${r.set} by the scale.`))}
              className="bg-emerald-700 px-3 py-1 font-semibold text-white disabled:opacity-40">Rate the {unrated.length} not-rated by the scale</button>
            {dirty && <span className="text-amber-700">Save the scale first.</span>}
            <span className="ml-3 flex border border-slate-300">{(['flags', 'all'] as const).map(k => <button key={k} onClick={() => setShow(k)} className={`px-2 py-0.5 ${show === k ? 'bg-slate-900 text-white' : 'text-slate-600'}`}>{k === 'flags' ? 'Needs a look' : `All ${d.rows.length}`}</button>)}</span>
            {msg && <span className="text-slate-700">{msg}</span>}
          </div>
          <table className="w-full text-[12px]">
            <thead className="bg-slate-50 text-[11px] uppercase text-slate-500"><tr>
              <H k="date">Date</H><H k="name">Tournament</H><H k="rated" right>Rated</H><H k="scale" right>Scale</H><H k="rq" right>Region Q</H><H k="sq" right>State Q</H><H k="teams" right>Teams</H>
              <th className="px-2 py-1 text-right">Last yr</th><th className="px-2 py-1 text-left">Flags</th><th className="px-2 py-1" />
            </tr></thead>
            <tbody>
              {rows.map(r => (
                <Fragment key={r.registry_id}>
                  <tr className={`border-t border-slate-100 ${r.flags.some(f => f.tone === 'red') ? 'bg-red-50' : ''}`}>
                    <td className="px-2 py-1 whitespace-nowrap text-slate-500">{r.date?.slice(5) ?? '—'}</td>
                    <td className="px-2 py-1"><a href={`/admin/${side}/tournament-hub/${r.registry_id}`} className="hover:underline">{r.name}</a>{r.oos && <span className="ml-1 text-[10px] text-slate-500">OOS · by hand</span>}</td>
                    <td className="px-2 py-1 text-right tabular-nums font-semibold" title={r.auto ? 'Set by the scale: it follows the scale until you change it' : undefined}>{r.rated ?? '—'}{r.auto && <span className="ml-0.5 text-[9px] font-normal text-slate-400">auto</span>}</td>
                    <td className={`px-2 py-1 text-right tabular-nums ${r.oos ? 'text-slate-300' : r.rated != null && r.rated !== r.scale ? 'font-semibold text-amber-700' : ''}`}>{r.oos ? '—' : r.scale}{r.basis === 'last season' && <span className="text-[10px] text-slate-400"> (last yr)</span>}</td>
                    <td className={`px-2 py-1 text-right tabular-nums ${r.projected ? 'italic' : ''} ${measure === 'rq' ? 'font-semibold' : 'text-slate-500'}`}>{r.rq}</td>
                    <td className={`px-2 py-1 text-right tabular-nums ${r.projected ? 'italic' : ''} ${measure === 'sq' ? 'font-semibold' : 'text-slate-500'}`}>{r.sq}</td>
                    <td className="px-2 py-1 text-right tabular-nums">{r.teams}</td>
                    <td className="px-2 py-1 text-right tabular-nums text-slate-500">{r.last ? mOf(r.last) : '—'}</td>
                    <td className="px-2 py-1">{r.flags.map((f, i) => <p key={i} className={f.tone === 'red' ? 'text-red-700' : f.tone === 'amber' ? 'text-amber-800' : 'text-slate-500'}>{f.text}</p>)}</td>
                    <td className="px-2 py-1 text-right whitespace-nowrap">{!r.oos && r.basis !== 'none' && r.rated !== r.scale && !dirty && <button disabled={busy} onClick={() => post({ action: 'apply', registry_ids: [r.registry_id] })} className="underline text-sky-700">use {r.scale}</button>}</td>
                  </tr>
                </Fragment>
              ))}
              {!rows.length && <tr><td colSpan={10} className="px-2 py-3 text-slate-400">Nothing needs a look.{show === 'flags' && waiting > 0 ? ` ${waiting} tournament${waiting === 1 ? ' is' : 's are'} waiting on seeds: each one's point value is reviewed on its Seed step.` : ''}</td></tr>}
            </tbody>
          </table>
          {full && pts && (
            <div className="border border-slate-200 p-3">
              <p className="text-xs font-semibold text-slate-800">Points a wrestler earns by place, at each tournament point value</p>
              <table className="mt-2 text-[12px]">
                <thead className="text-[11px] uppercase text-slate-500"><tr><th className="px-2 py-1 text-left">Tournament</th>{[1, 2, 3, 4, 5, 6, 7, 8].map(n => <th key={n} className="px-2 py-1 text-center">{n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`}</th>)}<th className="px-2 py-1 text-center" title="Points for wrestling in it, with no place">Participant</th></tr></thead>
                <tbody>
                  {VALS.map(v => (
                    <tr key={v} className="border-t border-slate-100">
                      <td className="px-2 py-1 font-semibold">{v}-point</td>
                      {[0, 1, 2, 3, 4, 5, 6, 7].map(i => (
                        <td key={i} className="px-1 py-1"><input type="number" min={0} step="0.5" value={pts[v]?.[i] || ''} placeholder="0"
                          onChange={e => setPts(p => { const row = [...(p?.[v] ?? [])]; while (row.length < 8) row.push(0); row[i] = Number(e.target.value) || 0; return { ...(p ?? {}), [v]: row } })}
                          className="w-14 border border-slate-300 px-1 text-right tabular-nums" /></td>
                      ))}
                      <td className="px-1 py-1 border-l border-slate-200"><input type="number" min={0} step="0.5" value={part[v] || ''} placeholder="0" onChange={e => setPart(p => ({ ...p, [v]: Number(e.target.value) || 0 }))} className="w-16 border border-slate-300 px-1 text-right tabular-nums" /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
                <button disabled={busy || !ptsDirty} onClick={() => post({ action: 'points', points: pts, participant: part }).then(r => r && !r.error && setMsg('Points saved. They count from the next ratings run.'))} className="bg-slate-900 px-3 py-1 font-semibold text-white disabled:opacity-40">Save the points</button>
                {ptsDirty && <button onClick={() => { setPts(d.points); setPart(d.participant ?? {}) }} className="underline text-slate-500">reset</button>}
                <span className="text-slate-400">Blank = no points for that place. Participant = points for wrestling in it without placing (a place that earns more still earns more). A change counts from the next ratings run (nightly, or the Recalculate button), for every tournament in the rating window.</span>
              </div>
            </div>
          )}
          <p className="text-[11px] text-slate-500">Region Q = everyone on the teams entered who wrestled in a region last season; State Q = last season&apos;s state qualifiers on the teams entered (italic: projected; once wrestled, who wrestled). Last yr SQ = the same tournament last season. A big drop from last year often means last year&apos;s field was senior-heavy, or teams are still missing. Click a column to sort.</p>
        </div>
      )}
    </section>
  )
}
