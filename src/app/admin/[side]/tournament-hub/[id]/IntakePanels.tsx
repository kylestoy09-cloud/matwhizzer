'use client'
// The tournament page's Seed and Results steps (Kyle 2026-12-03). Seed: drop the FloWrestling bracket PDF → each
// weight's draw is read here, each school code is matched to a school (the tournament's teams to pick from), then saved.
// Results: drop the results CSV → every bout is placed on the saved draw; anything that doesn't fit is listed to settle
// (never saved by guessing); save → bouts and placements. Team scores: paste the tournament's standings (the truth), or
// use our calculation when it posts none.
import { US_STATES } from '@/lib/usStates'
import { useEffect, useMemo, useState } from 'react'
import { pdfPages } from '@/lib/bracketIntake/pdfText'
import { readFloDraws, type WeightDraw } from '@/lib/bracketIntake/flo'
import { readFloResults, type ResultRow } from '@/lib/bracketIntake/results'
import { reviewIntake, type IntakeReport } from '@/lib/bracketIntake/review'
import type { CodeGuess, PlacedBout } from '@/lib/tournamentIntake'

let pdfjsP: Promise<typeof import('pdfjs-dist')> | null = null
const loadPdfJs = () => (pdfjsP ??= (async () => { await import('pdfjs-dist/build/pdf.worker.min.mjs'); return import('pdfjs-dist') })())
const btn = 'bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40'

function Drop({ accept, label, onFile }: { accept: string; label: string; onFile: (f: File) => void }) {
  const [over, setOver] = useState(false)
  return (
    <label onDragOver={e => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
      onDrop={e => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files?.[0]; if (f) onFile(f) }}
      className={`flex cursor-pointer flex-col items-center justify-center border-2 border-dashed px-6 py-8 text-sm ${over ? 'border-sky-500 bg-sky-50' : 'border-slate-300 bg-slate-50 text-slate-500'}`}>
      {label}
      <input type="file" accept={accept} className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = '' }} />
    </label>
  )
}

/** Add a school to the tournament's teams without leaving the Seed step: one on file (NJSIAA or out of state), or a
 *  new out-of-state school with its state (Kyle 2026-12-12) */
function AddTeam({ gender, tid, code, onAdded, onClose }: { gender: 'M' | 'F'; tid: string; code: string; onAdded: (s: { id: number; name: string }) => void; onClose: () => void }) {
  const [q, setQ] = useState('')
  const [res, setRes] = useState<{ id: number; display_name: string }[]>([])
  const [st, setSt] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    if (q.trim().length < 2) { setRes([]); return }
    const t = setTimeout(async () => {
      const [a, b] = await Promise.all(['', '&oos=true'].map(x => fetch(`/api/admin/search-schools?q=${encodeURIComponent(q.trim())}${x}`).then(r => r.json()).catch(() => ({}))))
      setRes([...(a.schools ?? []), ...(b.schools ?? [])])
    }, 300)
    return () => clearTimeout(t)
  }, [q])
  const send = async (body: Record<string, unknown>, known?: { id: number; name: string }) => {
    setBusy(true); setErr(null)
    try {
      const d = await (await fetch('/api/admin/tournament-detail', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ gender, in_season_tournament_id: tid, ...body }) })).json()
      if (d.error) throw new Error(d.error)
      onAdded(known ?? { id: d.school.id, name: d.school.display_name })
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  return (
    <div className="col-span-full border border-amber-300 bg-amber-50 p-2 text-xs space-y-1.5">
      <div className="flex items-center justify-between"><span className="font-semibold text-amber-900">Add the school for <span className="font-mono">{code}</span> to this tournament&apos;s teams</span><button onClick={onClose} className="underline text-slate-500">Close</button></div>
      <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Type the school's name…" className="w-72 border border-slate-300 px-2 py-1" />
      {res.length > 0 && <div className="flex flex-wrap gap-1">{res.map(r => <button key={r.id} disabled={busy} onClick={() => send({ action: 'add_participant', school_id: r.id }, { id: r.id, name: r.display_name })} className="border border-slate-300 bg-white px-2 py-0.5 hover:bg-sky-50 disabled:opacity-40">{r.display_name}</button>)}</div>}
      {q.trim().length >= 2 && (
        <div className="flex flex-wrap items-center gap-2 border-t border-amber-200 pt-1.5">
          <span>Not on file? New out-of-state school <b>{q.trim()}</b> (a NJ prep school outside the NJSIAA takes NJ):</span>
          <select value={st} onChange={e => setSt(e.target.value)} className="border border-slate-300 px-1 py-0.5"><option value="">State…</option>{US_STATES.map(x => <option key={x} value={x}>{x}</option>)}</select>
          <button disabled={busy || !st} onClick={() => send({ action: 'add_oos_participant', name: q.trim(), state: st })} className="bg-black px-2 py-0.5 font-semibold text-white disabled:opacity-40">Add{st ? ` ${q.trim()} (${st})` : ''}</button>
        </div>
      )}
      {err && <p className="text-red-700">{err}</p>}
    </div>
  )
}

// ── Seed ──────────────────────────────────────────────────────────────────────────────────────────────────────────
export function SeedPanel({ gender, tid, onSaved }: { gender: 'M' | 'F'; tid: string; onSaved: () => void }) {
  const [draws, setDraws] = useState<WeightDraw[] | null>(null)
  const [file, setFile] = useState('')
  const [codes, setCodes] = useState<CodeGuess[]>([])
  const [pick, setPick] = useState<Record<string, number | null>>({})
  const [adding, setAdding] = useState<string | null>(null)   // the code a school is being added for
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [saved, setSaved] = useState<{ weights: number; lines: number } | null>(null)
  useEffect(() => {   // what's saved already
    fetch(`/api/admin/tournament-intake?gender=${gender}&tid=${tid}&draw=1`).then(r => r.json()).then(d => setSaved(d.draws?.length ? { weights: d.draws.length, lines: d.rows.length } : null)).catch(() => {})
  }, [gender, tid])

  const read = async (f: File) => {
    setBusy(true); setMsg(null); setFile(f.name)
    try {
      const pdfjs = await loadPdfJs()
      const ds = readFloDraws(await pdfPages(pdfjs as never, new Uint8Array(await f.arrayBuffer())))
      if (!ds.length) { setMsg('No brackets found in that PDF. It needs to be the FloWrestling bracket PDF (Print → Save as PDF, every weight).'); setDraws(null); return }
      setDraws(ds)
      const cs = [...new Set(ds.flatMap(d => d.lines.flatMap(l => (l ? [l.code] : []))))]
      const r = await (await fetch(`/api/admin/tournament-intake?gender=${gender}&tid=${tid}&codes=${encodeURIComponent(cs.join(','))}`)).json()
      setCodes(r.codes ?? []); setPick(Object.fromEntries((r.codes ?? []).map((c: CodeGuess) => [c.code, c.school_id])))
    } catch (e) { setMsg(`Couldn't read the PDF: ${e instanceof Error ? e.message : e}`) } finally { setBusy(false) }
  }
  const bad = draws?.filter(d => !Number.isInteger(Math.log2(d.lines.length))) ?? []
  const unmatched = codes.filter(c => pick[c.code] == null)
  // codes to look into: not matched, or matched to a school that isn't one of the tournament's teams, with the
  // bracket lines they came from (Kyle 2026-12-12: "tell me the weight and wrestler in question")
  const offList = codes.filter(c => pick[c.code] == null || (c.options.length > 0 && !c.options.some(o => o.id === pick[c.code])))
  const linesOf = (code: string) => (draws ?? []).flatMap(d => d.lines.flatMap(l => (l && l.code === code ? [{ weight: d.weight, name: l.name, seed: l.seed }] : [])))
  // a line cut off before its school code (TrackWrestling events on Flo cut long names): its school and full name
  // are needed here, or the wrestler would be saved with no school and no profile (code review 2026-12-03)
  const cut = (draws ?? []).flatMap(d => d.lines.flatMap((l, i) => (l && !l.code ? [{ key: `${d.weight}-${i}`, weight: d.weight, line: i, name: l.name, seed: l.seed }] : [])))
  const [cutFix, setCutFix] = useState<Record<string, { name: string; school: number | null }>>({})
  const cutOpen = cut.filter(c => !cutFix[c.key]?.school || !cutFix[c.key]?.name.trim())
  const teamOptions = codes[0]?.options ?? []
  const save = async () => {
    setBusy(true); setMsg(null)
    try {
      const d = await (await fetch('/api/admin/tournament-intake', { method: 'POST', headers: { 'content-type': 'application/json' },
        // a cut-off line goes in with its full name and a code of its own ("?weight-line") that points at the school picked
        body: JSON.stringify({ gender, tid, action: 'seed',
          codes: { ...pick, ...Object.fromEntries(cut.map(c => [`?${c.key}`, cutFix[c.key]?.school ?? null])) },
          draws: draws!.map(x => ({ weight: x.weight, pool: x.pool, lines: x.lines.map((l, i) => (l && !l.code ? { ...l, name: cutFix[`${x.weight}-${i}`]?.name.trim() || l.name, code: `?${x.weight}-${i}` } : l)) })) }) })).json()
      if (d.error) setMsg(d.error)
      else { setMsg(`Seeded: ${d.lines} wrestlers on ${draws!.length} brackets · ${d.seeds} seeds · ${d.matched} matched to profiles, ${d.newWrestlers} new (profiles made at their first bout) · ${d.schools} schools${d.teamsAdded ? ` (${d.teamsAdded} added to the teams)` : ''}`); setSaved({ weights: draws!.length, lines: d.lines }); onSaved() }
    } finally { setBusy(false) }
  }
  return (
    <div className="space-y-4 text-sm">
      <p className="text-slate-600">Drop the tournament&apos;s FloWrestling <b>bracket PDF</b> (all weights) before the event. Each weight&apos;s bracket is read line by line: seeds, wrestlers, schools.{saved && <span className="ml-1 font-semibold text-emerald-700">Seeded already: {saved.weights} weights, {saved.lines} wrestlers — loading again replaces it.</span>}</p>
      <Drop accept="application/pdf" label={busy ? 'Reading…' : file ? `${file} — drop another to replace` : 'Drop the bracket PDF here, or click to pick it'} onFile={read} />
      {msg && <p className="border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">{msg}</p>}
      {draws && (
        <>
          <div className="flex flex-wrap gap-2 text-xs">
            {draws.map(d => <span key={d.weight} className={`border px-2 py-1 ${Number.isInteger(Math.log2(d.lines.length)) ? 'border-slate-300' : 'border-red-400 bg-red-50 text-red-800'}`}>{d.weight}{d.pool ? ` ${d.pool}` : ''}: {d.lines.filter(Boolean).length} on {d.lines.length} lines · {d.lines.filter(l => l?.seed).length} seeds</span>)}
          </div>
          {bad.length > 0 && <p className="text-xs text-red-700">{bad.map(d => d.weight).join(', ')} didn&apos;t read as a whole bracket (8 / 16 / 32 / 64 lines). Check the PDF has every page of those weights.</p>}
          <div className="border border-slate-200">
            <div className="border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700">School codes ({codes.length}) {unmatched.length ? <span className="text-amber-700">· {unmatched.length} to pick</span> : <span className="text-emerald-700">· all matched</span>}</div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 p-3 text-xs lg:grid-cols-3">
              {codes.map(c => (
                <label key={c.code} className={`flex items-center gap-2 ${pick[c.code] == null ? 'text-amber-800' : ''}`}>
                  <span className="w-14 font-mono">{c.code}</span>
                  <select value={pick[c.code] ?? ''} onChange={e => setPick(p => ({ ...p, [c.code]: e.target.value ? Number(e.target.value) : null }))} className="flex-1 border border-slate-300 px-1 py-0.5">
                    <option value="">— pick the school —</option>
                    {c.school_id != null && !c.options.some(o => o.id === c.school_id) && <option value={c.school_id}>{c.name}</option>}
                    {c.options.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
                  </select>
                  <button type="button" title="Add a school to this tournament's teams (out of state too)" onClick={e => { e.preventDefault(); setAdding(a => (a === c.code ? null : c.code)) }} className="shrink-0 border border-slate-300 px-1.5 py-0.5 text-slate-600 hover:bg-slate-100">+ school</button>
                </label>
              ))}
              {adding && <AddTeam key={adding} gender={gender} tid={tid} code={adding} onClose={() => setAdding(null)}
                onAdded={sc => {
                  // the new team joins every pick list, and is picked for this code
                  setCodes(cs => cs.map(c => (c.options.some(o => o.id === sc.id) ? c : { ...c, options: [...c.options, sc].sort((a, b) => a.name.localeCompare(b.name)) })))
                  setPick(p => ({ ...p, [adding]: sc.id })); setAdding(null)   // no page reload here: it would drop the PDF just read
                }} />}
            </div>
            {offList.length > 0 && (
              <div className="border-t border-amber-200 bg-amber-50 px-3 py-2 text-xs">
                <p className="font-semibold text-amber-900">{offList.length} code{offList.length === 1 ? '' : 's'} not on the tournament&apos;s team list: where each one is on the brackets</p>
                <table className="mt-1">
                  <tbody>
                    {offList.map(c => (
                      <tr key={c.code} className="align-top">
                        <td className="py-0.5 pr-3 font-mono">{c.code}</td>
                        <td className="py-0.5 pr-3 text-slate-600">{pick[c.code] == null ? 'no school matched' : `read as ${c.options.find(o => o.id === pick[c.code])?.name ?? (pick[c.code] === c.school_id ? c.name : null) ?? 'a school'} (not a team here)`}</td>
                        <td className="py-0.5">{linesOf(c.code).map(l => `${l.weight}: ${l.name}${l.seed != null ? ` (seed ${l.seed})` : ''}`).join(' · ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {codes.some(c => !c.options.length) && <p className="px-3 pb-2 text-[11px] text-slate-500">The pick lists are the tournament&apos;s teams (Schools tab): or add a missing school right here with + school (out-of-state schools too).</p>}
          </div>
          {cut.length > 0 && (
            <div className="border border-amber-300 bg-amber-50">
              <div className="border-b border-amber-200 px-3 py-1.5 text-xs font-semibold text-amber-900">Names cut off before their school ({cut.length}): give each its full name and school</div>
              <div className="space-y-1 p-3 text-xs">
                {cut.map(c => (
                  <div key={c.key} className="flex flex-wrap items-center gap-2">
                    <span className="w-24 text-slate-500">{c.weight} · line {c.line + 1}{c.seed ? ` · #${c.seed}` : ''}</span>
                    <input value={cutFix[c.key]?.name ?? c.name} onChange={e => setCutFix(f => ({ ...f, [c.key]: { name: e.target.value, school: f[c.key]?.school ?? null } }))} className="w-56 border border-slate-300 px-1 py-0.5" />
                    <select value={cutFix[c.key]?.school ?? ''} onChange={e => setCutFix(f => ({ ...f, [c.key]: { name: f[c.key]?.name ?? c.name, school: e.target.value ? Number(e.target.value) : null } }))} className="border border-slate-300 px-1 py-0.5">
                      <option value="">— pick the school —</option>
                      {teamOptions.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
                    </select>
                  </div>
                ))}
              </div>
            </div>
          )}
          <button disabled={busy || !!bad.length || unmatched.length > 0 || cutOpen.length > 0} onClick={save} className={btn}>Save the seeds ({draws.reduce((n, d) => n + d.lines.filter(Boolean).length, 0)} wrestlers)</button>
          {(unmatched.length > 0 || cutOpen.length > 0) && <span className="ml-2 text-xs text-amber-700">Pick a school for every code{cut.length ? ' and every cut-off name' : ''} first.</span>}
        </>
      )}
    </div>
  )
}

// ── Results ───────────────────────────────────────────────────────────────────────────────────────────────────────
export function ResultsPanel({ gender, tid, onSaved }: { gender: 'M' | 'F'; tid: string; onSaved: () => void }) {
  const [draws, setDraws] = useState<WeightDraw[] | null>(null)
  const [rows, setRows] = useState<ResultRow[] | null>(null)
  const [file, setFile] = useState('')
  const [ver, setVer] = useState(0)                 // bumped when a fix changes the rows
  const [skip, setSkip] = useState<Set<number>>(new Set())
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  useEffect(() => { fetch(`/api/admin/tournament-intake?gender=${gender}&tid=${tid}&draw=1`).then(r => r.json()).then(d => setDraws(d.draws ?? [])).catch(() => setDraws([])) }, [gender, tid])
  const report: IntakeReport | null = useMemo(() => (draws?.length && rows ? reviewIntake(draws, rows.filter(r => !skip.has(r.row))) : null), [draws, rows, skip, ver]) // eslint-disable-line react-hooks/exhaustive-deps
  const read = async (f: File) => {
    setMsg(null); setFile(f.name); setSkip(new Set())
    const r = readFloResults(await f.text())
    if (r.problems.length && !r.rows.length) { setMsg(r.problems.join(' ')); setRows(null); return }
    setRows(r.rows); if (r.problems.length) setMsg(`${r.problems.length} row${r.problems.length === 1 ? '' : 's'} skipped: ${r.problems.slice(0, 3).join('; ')}`)
  }
  const placed: PlacedBout[] = report ? report.fits.flatMap(f => f.placed.map(p => ({ weight: f.weight, side: p.side, lines: p.lines, round: p.row.round, winType: p.row.winType, result: p.row.result }))) : []
  const save = async () => {
    setBusy(true); setMsg(null)
    try {
      const send = async (replace: boolean) => (await fetch('/api/admin/tournament-intake', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ gender, tid, action: 'results', bouts: placed, replace }) })).json()
      let d = await send(false)
      // it already has bouts / placements: replace only with a yes, the counts in front of you
      if (d.error === 'confirm') { if (!window.confirm(d.confirm)) { setMsg('Nothing saved.'); return } d = await send(true) }
      setMsg(d.error ?? `Saved: ${d.bouts} bouts · ${d.placements} placements${d.profilesMade ? ` · ${d.profilesMade} new profiles` : ''}. Now the team scores below.`)
      if (!d.error) onSaved()
    } finally { setBusy(false) }
  }
  if (draws && !draws.length) return <p className="text-sm text-amber-800">Seed this tournament first (the Seed tab: its bracket PDF). The results are placed on its brackets.</p>
  const open = report ? report.items.filter(i => !i.knockOn).length : 0
  return (
    <div className="space-y-4 text-sm">
      <p className="text-slate-600">Drop the FloWrestling <b>results CSV</b> after the event. Every bout is placed on the seeded brackets; a bout that doesn&apos;t fit is listed below to settle. Nothing that doesn&apos;t fit is saved.</p>
      <Drop accept=".csv,text/csv" label={file ? `${file} — drop another to replace` : 'Drop the results CSV here, or click to pick it'} onFile={read} />
      {msg && <p className="border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">{msg}</p>}
      {report && (
        <>
          <p className="text-xs text-slate-700"><b>{placed.length}</b> bouts placed · {report.fits.reduce((n, f) => n + f.skipped, 0)} byes / forfeit placeholders skipped · <span className={open ? 'font-semibold text-amber-700' : 'text-emerald-700'}>{open} to settle</span>{report.noDraw.length ? ` · no bracket for ${report.noDraw.map(n => n.weight).join(', ')}` : ''}</p>
          {report.items.filter(i => !i.knockOn).map(i => (
            <div key={i.id} className="border border-amber-300 bg-amber-50 px-3 py-2 text-xs">
              <p className="font-semibold text-amber-900">{i.weight} · {i.title}</p>
              <p className="text-slate-700">{i.reason}</p>
              <p className="mt-0.5 text-slate-500">Row {i.row.row}: {i.row.round} · {i.row.winner} ({i.row.winnerTeam}) over {i.row.loser} ({i.row.loserTeam}) · {i.row.winType} {i.row.result}</p>
              {i.hint && <p className="mt-0.5 text-slate-600">{i.hint}</p>}
              <div className="mt-1 flex flex-wrap gap-2">
                {i.fixes.map(f => <button key={f.label} onClick={() => { f.apply(rows!); setRows([...rows!]); setVer(v => v + 1) }} className="border border-slate-400 bg-white px-2 py-0.5">{f.label}</button>)}
                <button onClick={() => setSkip(s => new Set(s).add(i.row.row))} className="border border-slate-300 bg-white px-2 py-0.5 text-slate-500">leave this bout out</button>
              </div>
            </div>
          ))}
          <button disabled={busy || open > 0 || !placed.length} onClick={save} className={btn}>Save the results ({placed.length} bouts)</button>
          {open > 0 && <span className="ml-2 text-xs text-amber-700">Settle the {open} above first.</span>}
        </>
      )}
      <TeamScores gender={gender} tid={tid} />
    </div>
  )
}

// ── Team scores ───────────────────────────────────────────────────────────────────────────────────────────────────
function TeamScores({ gender, tid }: { gender: 'M' | 'F'; tid: string }) {
  const [text, setText] = useState('')
  const [calc, setCalc] = useState<{ school_id: number; school_name: string; score: number }[] | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const post = async (body: Record<string, unknown>) => (await fetch('/api/admin/tournament-intake', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ gender, tid, ...body }) })).json()
  // "1 Bergen Catholic 212.5" / "1. Bergen Catholic   212.5" / tab-separated
  const parsed = text.split('\n').map(l => /^\s*(\d+)?[.)]?\s*(.+?)\s+(-?\d+(?:\.\d+)?)\s*$/.exec(l.replace(/\t/g, ' '))).filter((m): m is RegExpExecArray => !!m).map(m => ({ school_name: m[2].trim(), score: Number(m[3]) }))
  return (
    <div className="border border-slate-200">
      <div className="border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700">Team scores</div>
      <div className="grid gap-4 p-3 md:grid-cols-2">
        <div className="space-y-2">
          <p className="text-xs text-slate-600">The tournament&apos;s own standings (deductions included) are the truth: paste them, one team per line.</p>
          <textarea value={text} onChange={e => setText(e.target.value)} rows={7} placeholder={'1 Bergen Catholic 212.5\n2 Delbarton 180'} className="w-full border border-slate-300 px-2 py-1 font-mono text-xs" />
          <button disabled={!parsed.length} className={btn} onClick={async () => {
            const names = parsed.map(p => p.school_name)
            const m = await (await fetch('/api/admin/match-schools', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ names, gender }) })).json().catch(() => null)
            const ids: (number | null)[] = names.map(n => { const r = (m?.results ?? []).find((x: { rawName: string }) => x.rawName === n.trim()); return r && (r.confidence === 'exact' || r.confidence === 'high') ? r.schoolId : null })
            const d = await post({ action: 'team_scores', source: 'official', rows: parsed.map((p, i) => ({ ...p, school_id: ids[i] })) })
            setMsg(d.error ?? `Saved ${d.saved} official team scores${ids.some(x => x == null) ? ` (${ids.filter(x => x == null).length} school name${ids.filter(x => x == null).length === 1 ? '' : 's'} not matched — kept by name)` : ''}`)
          }}>Save official standings ({parsed.length})</button>
        </div>
        <div className="space-y-2">
          <p className="text-xs text-slate-600">None posted? Our calculation from the saved bouts (NJSIAA scoring: advancement, bonus, placement points). Shown on the site as calculated.</p>
          <button className="border border-slate-400 px-3 py-1.5 text-xs font-semibold" onClick={async () => { const d = await post({ action: 'score' }); setCalc(d.rows ?? []) }}>Calculate</button>
          {calc && <ol className="max-h-48 overflow-auto text-xs">{calc.map((r, i) => <li key={r.school_id}>{i + 1}. {r.school_name} <span className="tabular-nums text-slate-500">{r.score}</span></li>)}</ol>}
          {calc && calc.length > 0 && <button className={btn} onClick={async () => { const d = await post({ action: 'team_scores', source: 'calculated', rows: calc }); setMsg(d.error ?? `Saved ${d.saved} calculated team scores`) }}>Save the calculation</button>}
        </div>
      </div>
      {msg && <p className="border-t border-slate-200 px-3 py-1.5 text-xs text-slate-700">{msg}</p>}
    </div>
  )
}

// ── Dual tournament: rank the teams (Kyle 2026-12-03: "this can just be a ranking thing where i rank the teams") ────
export function TeamRankPanel({ gender, tid, onSaved }: { gender: 'M' | 'F'; tid: string; onSaved: () => void }) {
  const [teams, setTeams] = useState<{ school_id: number; name: string; seed: number | null; strength: number | null }[] | null>(null)
  const [suggested, setSuggested] = useState<{ order: number[]; basis: string } | null>(null)
  const [order, setOrder] = useState<number[]>([])
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    fetch(`/api/admin/tournament-intake?gender=${gender}&tid=${tid}&team_seeds=1`).then(r => r.json()).then(d => {
      if (d.error) setMsg(d.error)
      const t = (d.teams ?? []) as { school_id: number; name: string; seed: number | null; strength: number | null }[]
      setTeams(t)
      if (d.suggested) setSuggested({ order: d.suggested, basis: d.basis })
      // a saved ranking stays; none yet → the team Whizzer ranking order to start from (Kyle 2026-12-03)
      setOrder(t.some(x => x.seed != null) ? [...t].sort((a, b) => (a.seed ?? 999) - (b.seed ?? 999) || a.name.localeCompare(b.name)).map(x => x.school_id) : d.suggested ?? t.map(x => x.school_id))
    })
  }, [gender, tid])
  if (!teams) return <p className="text-sm text-slate-400">Loading…</p>
  if (!teams.length) return <p className="text-sm text-amber-800">No teams yet: add them in the Schools tab, then rank them here.</p>
  const nm = new Map(teams.map(t => [t.school_id, t.name]))
  const move = (i: number, d: -1 | 1) => setOrder(o => { const n = [...o]; const j = i + d; if (j < 0 || j >= n.length) return o; [n[i], n[j]] = [n[j], n[i]]; return n })
  const ranked = teams.every(t => t.seed != null)
  return (
    <div className="space-y-3 text-sm">
      <p className="text-slate-600">A dual tournament is seeded by ranking its teams, best first. Its results come in dual by dual through the Dual Result Import.{ranked && <span className="ml-1 font-semibold text-emerald-700">Ranked already. Saving again replaces it.</span>}</p>
      {suggested && <p className="text-xs text-slate-500">{ranked ? 'Your saved ranking.' : 'Starting order:'} by {suggested.basis}. <button onClick={() => setOrder(suggested.order)} className="underline text-sky-700">order by it</button></p>}
      <ol className="max-w-md border border-slate-200">
        {order.map((id, i) => (
          <li key={id} className="flex items-center gap-2 border-t border-slate-100 px-3 py-1 first:border-t-0">
            <span className="w-6 text-right tabular-nums font-semibold">{i + 1}</span>
            <span className="flex-1">{nm.get(id)}</span>
            <span className="text-[11px] tabular-nums text-slate-400">{teams.find(t => t.school_id === id)?.strength ?? ''}</span>
            <button onClick={() => move(i, -1)} disabled={i === 0} className="px-1 text-slate-500 disabled:opacity-20">▲</button>
            <button onClick={() => move(i, 1)} disabled={i === order.length - 1} className="px-1 text-slate-500 disabled:opacity-20">▼</button>
          </li>
        ))}
      </ol>
      <button disabled={busy} className={btn} onClick={async () => {
        setBusy(true)
        try { const d = await (await fetch('/api/admin/tournament-intake', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ gender, tid, action: 'team_seeds', order }) })).json(); setMsg(d.error ?? `Ranked ${d.ranked} teams`); if (!d.error) onSaved() }
        finally { setBusy(false) }
      }}>Save the ranking</button>
      {msg && <span className="ml-2 text-xs text-slate-700">{msg}</span>}
    </div>
  )
}
