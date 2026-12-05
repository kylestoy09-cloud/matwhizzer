'use client'
// The NJSIAA group classifications PDF → each school's section, group and enrollment (Kyle 2026-12-04). Read here, matched
// on the server, reviewed, applied. Unmatched names pick a school from the suggestions or by its id.
import { useMemo, useState } from 'react'
import { pdfPages } from '@/lib/bracketIntake/pdfText'
import { readClassifications, type ClassRow } from '@/lib/classifications/readPdf'

let pdfjsP: Promise<typeof import('pdfjs-dist')> | null = null
const loadPdfJs = () => (pdfjsP ??= (async () => { await import('pdfjs-dist/build/pdf.worker.min.mjs'); return import('pdfjs-dist') })())
type Row = ClassRow & { match: { school_id: number | null; display_name: string | null; confidence: string; alternates: { schoolId: number; displayName: string }[] }; current: { id: number; display_name: string; section: string | null; classification: string | null } | null }
// your picks are kept in this browser as you make them, by the name in the PDF (Kyle 2026-12-05: a failed apply or a
// reload had thrown them away twice); dropping the PDF again puts them back
const PICKS = (g: string) => `classifications_picks_${g}`
const savedPicks = (g: string): Record<string, string> => { try { return JSON.parse(localStorage.getItem(PICKS(g)) ?? '{}') } catch { return {} } }
const label = (sec: string | null, cls: string | null) => (!sec ? '—' : sec === 'Non-Public' ? `Non-Public ${cls}` : `${sec} G${cls}`)

export function ClassificationsImportClient({ gender }: { gender: 'M' | 'F' }) {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [seasonId, setSeasonId] = useState<number | null>(null)
  const [file, setFile] = useState('')
  const [pick, setPick] = useState<Record<number, string>>({})
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [show, setShow] = useState<'review' | 'changes' | 'all'>('review')
  const read = async (f: File) => {
    setBusy(true); setMsg(null); setFile(f.name); setRows(null); setPick({})
    try {
      const pdfjs = await loadPdfJs()
      const { rows: rs, problems } = readClassifications(await pdfPages(pdfjs as never, new Uint8Array(await f.arrayBuffer())))
      if (!rs.length) { setMsg('No schools found: is this the NJSIAA classifications PDF?'); return }
      const d = await (await fetch('/api/admin/classifications', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ gender, action: 'preview', rows: rs }) })).json()
      if (d.error) { setMsg(d.error); return }
      setRows(d.rows); setSeasonId(d.seasonId)
      const kept = savedPicks(gender), back: Record<number, string> = {}
      ;(d.rows as Row[]).forEach((r, i) => { if (kept[r.name]) back[i] = kept[r.name] })
      setPick(back)
      if (problems.length) setMsg(`${problems.length} line${problems.length === 1 ? '' : 's'} not read: ${problems.slice(0, 3).join('; ')}`)
    } finally { setBusy(false) }
  }
  const choose = (i: number, v: string) => {
    setPick(p => ({ ...p, [i]: v }))
    const name = rows?.[i]?.name
    if (name) { const kept = savedPicks(gender); if (v) kept[name] = v; else delete kept[name]; localStorage.setItem(PICKS(gender), JSON.stringify(kept)) }
  }
  const idOf = (r: Row, i: number) => (pick[i] ? Number(pick[i]) : r.match.school_id)
  const unmatched = useMemo(() => (rows ?? []).map((r, i) => ({ r, i })).filter(({ r, i }) => !idOf(r, i)), [rows, pick]) // eslint-disable-line react-hooks/exhaustive-deps
  // two PDF names on one school: shown before applying (the save refuses it)
  const twice = useMemo(() => {
    const by = new Map<number, string[]>()
    ;(rows ?? []).forEach((r, i) => { const id = idOf(r, i); if (id) by.set(id, [...(by.get(id) ?? []), r.name]) })
    return [...by].filter(([, n]) => n.length > 1)
  }, [rows, pick]) // eslint-disable-line react-hooks/exhaustive-deps
  const changes = (rows ?? []).filter(r => r.current && label(r.current.section, r.current.classification) !== label(r.section, r.classification))
  const groups = useMemo(() => { const c: Record<string, number> = {}; for (const r of rows ?? []) c[label(r.section, r.classification)] = (c[label(r.section, r.classification)] ?? 0) + 1; return c }, [rows])
  const apply = async () => {
    if (!rows || !seasonId) return
    setBusy(true); setMsg(null)
    try {
      const out = rows.map((r, i) => ({ school_id: idOf(r, i), section: r.section, classification: r.classification, enrollment: r.enrollment, listed_as: r.name })).filter(r => r.school_id)
      const d = await (await fetch('/api/admin/classifications', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ gender, action: 'apply', seasons: [seasonId, seasonId + 1], rows: out, source: file }) })).json()
      setMsg(d.error ?? `Applied: ${d.saved} schools for ${d.seasons.length} seasons · ${d.changed} changed groups.`)
    } finally { setBusy(false) }
  }
  const shown = (rows ?? []).map((r, i) => ({ r, i })).filter(({ r, i }) => show === 'all' || (show === 'review' ? !r.match.school_id : !!r.current && label(r.current.section, r.current.classification) !== label(r.section, r.classification)) || (show === 'review' && !!pick[i]))
  return (
    <div className="space-y-4 text-sm">
      <label className="flex cursor-pointer flex-col items-center justify-center border-2 border-dashed border-slate-300 bg-slate-50 px-6 py-8 text-slate-500">
        {busy ? 'Reading…' : file ? `${file} — drop another to replace` : 'Click to pick the classifications PDF'}
        <input type="file" accept="application/pdf" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) read(f); e.target.value = '' }} />
      </label>
      {msg && <p className="border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">{msg}</p>}
      {rows && (
        <>
          <p className="text-xs text-slate-600"><b>{rows.length}</b> schools in {Object.keys(groups).length} groups · <b>{rows.length - unmatched.length}</b> matched · <span className={unmatched.length ? 'font-semibold text-amber-700' : 'text-emerald-700'}>{unmatched.length} to match</span> · <b>{changes.length}</b> change groups · saved for {seasonId ? `${seasonId - 1}-${String(seasonId).slice(2)} and ${seasonId}-${String(seasonId + 1).slice(2)}` : ''}</p>
          <div className="flex gap-1 text-xs">
            {(['review', 'changes', 'all'] as const).map(k => <button key={k} onClick={() => setShow(k)} className={`border px-2 py-0.5 ${show === k ? 'border-black bg-black text-white' : 'border-slate-300'}`}>{k === 'review' ? `To match (${unmatched.length})` : k === 'changes' ? `Changes (${changes.length})` : `All (${rows.length})`}</button>)}
          </div>
          <table className="w-full border border-slate-200 text-[12px]">
            <thead className="bg-slate-50 text-[11px] uppercase text-slate-500"><tr><th className="px-2 py-1 text-left">In the PDF</th><th className="px-2 py-1 text-left">Our school</th><th className="px-2 py-1 text-left">Now</th><th className="px-2 py-1 text-left">New</th><th className="px-2 py-1 text-right">Enrollment</th></tr></thead>
            <tbody>
              {shown.map(({ r, i }) => (
                <tr key={i} className={`border-t border-slate-100 ${!idOf(r, i) ? 'bg-amber-50' : ''}`}>
                  <td className="px-2 py-1">{r.name}</td>
                  <td className="px-2 py-1">{r.match.school_id && !twice.some(([id]) => id === idOf(r, i)) && !pick[i] ? r.match.display_name : (
                    <span className="flex items-center gap-1">
                      <select value={pick[i] ?? ''} onChange={e => choose(i, e.target.value)} className="border border-slate-300 px-1">
                        <option value="">— pick —</option>
                        {r.match.alternates.map(a => <option key={a.schoolId} value={a.schoolId}>{a.displayName}</option>)}
                      </select>
                      <input placeholder="or school id" value={pick[i] && !r.match.alternates.some(a => String(a.schoolId) === pick[i]) ? pick[i] : ''} onChange={e => choose(i, e.target.value.replace(/\D/g, ''))} className="w-20 border border-slate-300 px-1" />
                    </span>
                  )}</td>
                  <td className="px-2 py-1 text-slate-500">{r.current ? label(r.current.section, r.current.classification) : '—'}</td>
                  <td className="px-2 py-1 font-medium">{label(r.section, r.classification)}</td>
                  <td className="px-2 py-1 text-right tabular-nums">{r.enrollment?.toLocaleString() ?? '—'}</td>
                </tr>
              ))}
              {!shown.length && <tr><td colSpan={5} className="px-2 py-3 text-slate-400">Nothing here.</td></tr>}
            </tbody>
          </table>
          {/* Kyle 2026-12-04: apply what's matched; a school left (a program not set up yet) is skipped and can be done later */}
          {twice.length > 0 && <p className="border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800">Matched to the same school — change one of each: {twice.map(([id, names]) => `#${id} ← ${names.join(' / ')}`).join(' · ')}</p>}
          <button disabled={busy || rows.length === unmatched.length || twice.length > 0} onClick={apply} className="bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40">Apply ({rows.length - unmatched.length} schools)</button>
          {unmatched.length > 0 && <span className="ml-2 text-xs text-amber-700">{unmatched.length} not matched will be skipped: {unmatched.map(u => u.r.name).join(', ')}.</span>}
        </>
      )}
    </div>
  )
}
