'use client'
// The tournament page's Seed and Results steps (Kyle 2026-12-03). Seed: drop the FloWrestling bracket PDF → each
// weight's draw is read here, each school code is matched to a school (the tournament's teams to pick from), then saved.
// Results: drop the results CSV → every bout is placed on the saved draw; anything that doesn't fit is listed to settle
// (never saved by guessing); save → bouts and placements. Team scores: paste the tournament's standings (the truth), or
// use our calculation when it posts none.
import { US_STATES } from '@/lib/usStates'
import { useEffect, useMemo, useState, useCallback } from 'react'
import { pdfPages } from '@/lib/bracketIntake/pdfText'
import { readFloDraws, RR_POOL, type WeightDraw } from '@/lib/bracketIntake/flo'
import { rrOrder } from '@/lib/bracketIntake/fit'
import { readFloResults, rowsForGender, type ResultRow } from '@/lib/bracketIntake/results'
import { reviewIntake, type IntakeReport } from '@/lib/bracketIntake/review'
import { readFloWrestlerList, findOnList, girlsDivision, type ListHit } from '@/lib/bracketIntake/floWrestlerList'
import type { CodeGuess, PlacedBout } from '@/lib/tournamentIntake'

type LG = { school_id: number | null; file: { id: number; name: string } | null; suggest: { id: number; name: string } | null; others?: { id: number; name: string }[] }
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
function AddTeam({ gender, tid, code, start = '', onAdded, onClose }: { gender: 'M' | 'F'; tid: string; code: string; start?: string; onAdded: (s: { id: number; name: string }) => void; onClose: () => void }) {
  const [q, setQ] = useState(start)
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
/** The point value, reviewed once the seeds are in (Kyle 2026-12-13: "let's have the tournament point designation
 *  review happen when we import seeds"): what it is rated, what the scale says from the field that is actually seeded,
 *  and a one-click change. */
function PointReview({ gender, tid, at }: { gender: 'M' | 'F'; tid: string; at: number }) {
  type Row = { registry_id: string; tid: string; oos: boolean; rated: number | null; scale: number; sq: number; teams: number; auto: boolean; basis: string; last: { sq: number; scale: number } | null; event_type: string }
  const [row, setRow] = useState<Row | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  useEffect(() => {
    let off = false
    fetch(`/api/admin/tournament-rating?gender=${gender}`).then(r => r.json()).then(d => { if (!off) setRow(((d.rows ?? []) as Row[]).find(x => x.tid === tid) ?? null) }).catch(() => {})
    return () => { off = true }
  }, [gender, tid, at])
  if (!row) return null
  const set = async (v: number) => {
    setBusy(true); setMsg(null)
    try {
      const r = await fetch('/api/admin/tournament-detail', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gender, registry_id: row.registry_id, in_season_tournament_id: tid, point_value: v }) })
      const d = await r.json().catch(() => ({}))
      if (!r.ok || d.error) setMsg(d.error ?? 'Couldn’t save'); else { setRow({ ...row, rated: v, auto: false }); setMsg(`Saved: ${v} points.`) }
    } finally { setBusy(false) }
  }
  const differs = !row.oos && row.rated != null && row.rated !== row.scale
  return (
    <div className={`border px-3 py-2 text-xs ${row.rated == null || differs ? 'border-amber-300 bg-amber-50' : 'border-emerald-300 bg-emerald-50'}`}>
      <p className="font-semibold text-slate-900">Point value: review it now that the seeds are in</p>
      <p className="mt-0.5 text-slate-700">
        Rated <b>{row.rated ?? 'nothing yet'}</b>{row.auto ? ' (set by the scale)' : ''}.{' '}
        {row.oos ? 'Out of state: rated by hand.' : <>The scale says <b>{row.scale}</b>: {row.sq} returning state qualifiers on its {row.teams} teams.{row.last ? ` Last season it drew ${row.last.sq} (scale ${row.last.scale}).` : ''}</>}
      </p>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        {[1, 5, 10, 15, 20].map(v => (
          <button key={v} disabled={busy} onClick={() => set(v)} className={`border px-2.5 py-0.5 font-semibold disabled:opacity-40 ${row.rated === v ? 'border-black bg-black text-white' : 'border-slate-400 bg-white hover:bg-slate-100'}`}>{v}{!row.oos && row.scale === v ? ' · scale' : ''}</button>
        ))}
        {msg && <span className="ml-2 text-slate-700">{msg}</span>}
      </div>
    </div>
  )
}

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
  // ── the wrestler list (Kyle 2026-12-12): Flo's Wrestlers page pasted here gives every wrestler's full school name
  // and weight, so a bracket line is matched by weight and name and takes its school from the list, not its code.
  // Kept in this browser per tournament (the paste, the divisions ticked, the schools picked), so it is there again
  // when the PDF is dropped another day.
  const LKEY = `seed-wrestler-list:${gender}:${tid}`
  const [listText, setListText] = useState('')
  const [divs, setDivs] = useState<string[] | null>(null)                         // null = the side's own divisions
  const [lpick, setLpick] = useState<Record<string, number | null>>({})           // list school name → school, by hand
  const [lteams, setLteams] = useState<{ id: number; name: string }[]>([])
  const [lguess, setLguess] = useState<Record<string, LG>>({})
  const [addingL, setAddingL] = useState<string | null>(null)
  const [listOpen, setListOpen] = useState(false)
  const [loaded, setLoaded] = useState(false)
  useEffect(() => {
    try { const v = JSON.parse(localStorage.getItem(LKEY) ?? 'null'); if (v) { setListText(v.text ?? ''); setDivs(v.divs ?? null); setLpick(v.picks ?? {}) } } catch { /* nothing kept */ }
    setLoaded(true)
  }, [LKEY])
  useEffect(() => { if (loaded) try { if (listText.trim()) localStorage.setItem(LKEY, JSON.stringify({ text: listText, divs, picks: lpick })); else localStorage.removeItem(LKEY) } catch { /* storage full or off */ } }, [loaded, LKEY, listText, divs, lpick])
  const entries = useMemo(() => readFloWrestlerList(listText), [listText])
  const divisions = useMemo(() => { const m = new Map<string, number>(); for (const e of entries) m.set(e.division, (m.get(e.division) ?? 0) + 1); return [...m] }, [entries])
  const onDivs = useMemo(() => {
    if (divs) return new Set(divs)
    const mine = divisions.map(d => d[0]).filter(d => girlsDivision(d) === (gender === 'F'))
    return new Set(mine.length ? mine : divisions.map(d => d[0]))
  }, [divs, divisions, gender])
  const inPlay = useMemo(() => entries.filter(e => onDivs.has(e.division)), [entries, onDivs])
  const listSchoolNames = useMemo(() => [...new Set(inPlay.map(e => e.school))].sort((a, b) => a.localeCompare(b)), [inPlay])
  const namesKey = listSchoolNames.join('|')
  useEffect(() => {
    if (!listSchoolNames.length) return
    const t = setTimeout(async () => {
      const d = await fetch('/api/admin/tournament-intake', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ gender, tid, action: 'list_schools', names: listSchoolNames }) }).then(r => r.json()).catch(() => null)
      if (!d?.schools) return
      setLteams(ts => [...d.teams, ...ts.filter(x => !d.teams.some((y: { id: number }) => y.id === x.id))].sort((a, b) => a.name.localeCompare(b.name)))
      setLguess(Object.fromEntries(d.schools.map((x: LG & { name: string }) => [x.name, x])))
    }, 600)
    return () => clearTimeout(t)
  }, [namesKey, gender, tid]) // eslint-disable-line react-hooks/exhaustive-deps
  const [lq, setLq] = useState<Record<string, string>>({})
  // a pick is kept on the school (an out-of-state school's saved name), so the same name isn't asked again
  const pickList = (n: string, id: number) => {
    setLpick(p => ({ ...p, [n]: id }))
    fetch('/api/admin/tournament-intake', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ gender, tid, action: 'list_pick', name: n, school_id: id }) }).catch(() => {})
  }
  // the pick list: what was typed narrows it; with nothing typed, teams sharing a word with the name come first
  const nearTeams = (n: string, q: string) => {
    const t = q.trim().toLowerCase()
    if (t) return lteams.filter(o => o.name.toLowerCase().includes(t))
    const words = n.toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length >= 4 && !/^(high|school|academy|regional|area|central|north|south|east|west|saint)$/.test(w))
    const near = lteams.filter(o => words.some(w => o.name.toLowerCase().includes(w)))
    return [...near, ...lteams.filter(o => !near.includes(o))]
  }
  const schoolOfList = (name: string): number | null => (name in lpick ? lpick[name] : lguess[name]?.school_id ?? lguess[name]?.file?.id ?? null)
  // matched on its own to a school on file that isn't on the team list yet: shown, to be checked
  const fromFile = listSchoolNames.filter(n => !(n in lpick) && lguess[n]?.school_id == null && lguess[n]?.file)
  const schoolName = (id: number | null | undefined) => (id == null ? null : lteams.find(t => t.id === id)?.name ?? Object.values(lguess).flatMap(v => [v.file, v.suggest, ...(v.others ?? [])]).find(x => x?.id === id)?.name ?? codes[0]?.options.find(o => o.id === id)?.name ?? null)
  const listOpenSchools = listSchoolNames.filter(n => schoolOfList(n) == null)
  // each bracket line on the list: `${weight}-${line}` → who it is there, and that school
  const lineHit = useMemo(() => {
    const m = new Map<string, { hit: ListHit; school: number | null }>()
    if (!draws || !inPlay.length) return m
    for (const d of draws) d.lines.forEach((l, i) => { if (!l) return; // not in the divisions ticked: the rest of the paste is tried too (a line with no division, or one left unticked)
      const hit = findOnList(inPlay, d.weight, l.name, !l.code, l.short === true) ?? (entries.length > inPlay.length ? findOnList(entries.filter(e => !onDivs.has(e.division) && girlsDivision(e.division) === (gender === 'F')), d.weight, l.name, !l.code, l.short === true) : null); if (hit) m.set(`${d.weight}-${i}`, { hit, school: schoolOfList(hit.entry.school) }) })
    return m
  }, [draws, inPlay, entries, onDivs, lpick, lguess]) // eslint-disable-line react-hooks/exhaustive-deps
  // a code whose every listed line is one school is that school (Flo's codes are no longer guessed at); a code the
  // list splits between two schools needs no pick as long as each of its lines is on the list
  const codeFromList = useMemo(() => {
    const by = new Map<string, Set<number>>()
    for (const d of draws ?? []) d.lines.forEach((l, i) => { const sc = l?.code ? lineHit.get(`${d.weight}-${i}`)?.school : null; if (l?.code && sc != null) by.set(l.code, (by.get(l.code) ?? new Set()).add(sc)) })
    return by
  }, [draws, lineHit])
  useEffect(() => {
    // the wrestler list always wins over a guess, whichever loads first: the code guesses come back from the server
    // after the PDF is read and used to overwrite these (Kyle 2026-12-13: Ironman NORT "read as North Star Academy").
    // A code the list splits between two schools has no one school: left blank, each line takes its own from the list
    setPick(p => { let n = p; for (const [code, set] of codeFromList) { const id = set.size === 1 ? [...set][0] : null; if (n[code] !== id) n = { ...n, [code]: id } } return n })
  }, [codeFromList, codes])
  const covered = (code: string) => (draws ?? []).every(d => d.lines.every((l, i) => !l || l.code !== code || lineHit.get(`${d.weight}-${i}`)?.school != null))
  const allLines = (draws ?? []).flatMap(d => d.lines.flatMap((l, i) => (l ? [{ key: `${d.weight}-${i}`, weight: d.weight, name: l.name, code: l.code }] : [])))
  const offTheList = inPlay.length ? allLines.filter(l => !lineHit.has(l.key)) : []
  // the closest name on the list to a bracket name it doesn't hold (a spelling a letter or two off, any weight)
  const nearOnList = (name: string, weight: number) => {
    const k = (x: string) => x.toLowerCase().replace(/[^a-z ]/g, '').trim()
    const lev = (a: string, b: string) => { const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]); for (let j = 1; j <= b.length; j++) d[0][j] = j; for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length] }
    const n = k(name); let best: { e: (typeof inPlay)[number]; d: number } | null = null
    for (const e of inPlay) { const d = lev(n, k(e.name)) + (e.weight === weight ? 0 : 0.5); if (d <= 3 && (!best || d < best.d)) best = { e, d } }
    return best?.e ?? null
  }
  const otherWeight = allLines.flatMap(l => { const h = lineHit.get(l.key); return h?.hit.how === 'other weight' ? [{ ...l, listed: h.hit.entry.weight }] : [] })
  const usedEntries = new Set([...lineHit.values()].map(v => v.hit.entry))
  const notBracketed = draws ? inPlay.filter(e => !usedEntries.has(e)) : []

  const bad = draws?.filter(d => d.pool !== RR_POOL && !Number.isInteger(Math.log2(d.lines.length))) ?? []
  const unmatched = codes.filter(c => pick[c.code] == null && !covered(c.code))
  // codes to look into: not matched, or matched to a school that isn't one of the tournament's teams, with the
  // bracket lines they came from (Kyle 2026-12-12: "tell me the weight and wrestler in question")
  // (a code whose every line is on the wrestler list needs no look: each line has its school from the list)
  const offList = codes.filter(c => !covered(c.code) && (pick[c.code] == null || (c.options.length > 0 && !c.options.some(o => o.id === pick[c.code]))))
  const linesOf = (code: string) => (draws ?? []).flatMap(d => d.lines.flatMap(l => (l && l.code === code ? [{ weight: d.weight, name: l.name, seed: l.seed }] : [])))
  // a line cut off before its school code (TrackWrestling events on Flo cut long names): its school and full name
  // are needed here, or the wrestler would be saved with no school and no profile (code review 2026-12-03)
  const cut = (draws ?? []).flatMap(d => d.lines.flatMap((l, i) => (l && !l.code && lineHit.get(`${d.weight}-${i}`)?.school == null ? [{ key: `${d.weight}-${i}`, weight: d.weight, line: i, name: l.name, seed: l.seed }] : [])))
  const [cutFix, setCutFix] = useState<Record<string, { name: string; school: number | null }>>({})
  // seeds who enter in the second round are printed by last name only: the list, then the school's roster, gives the
  // full name; one can also be typed here
  const shortAll = (draws ?? []).flatMap(d => d.lines.flatMap((l, i) => (l && l.short && l.code && !lineHit.has(`${d.weight}-${i}`) ? [{ key: `${d.weight}-${i}`, weight: d.weight, name: l.name, code: l.code, seed: l.seed, school_id: pick[l.code] ?? null }] : [])))
  const [shortFix, setShortFix] = useState<Record<string, string>>({})
  // looked up as soon as their schools are known (Kyle 2026-12-13): the one wrestler of that last name at the school is
  // taken without asking; only the ones with two to choose from, or nobody of that name, are listed
  const [shortHit, setShortHit] = useState<Record<string, { name: string | null; options: string[] }>>({})
  const shortAsk = JSON.stringify(shortAll.filter(x => x.school_id != null).map(x => ({ key: x.key, name: x.name, school_id: x.school_id })))
  useEffect(() => {
    const lines = JSON.parse(shortAsk) as unknown[]
    if (!lines.length) return
    let off = false
    fetch('/api/admin/tournament-intake', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ gender, tid, action: 'last_names', lines }) })
      .then(r => r.json()).then(d => { if (!off && d.hits) setShortHit(d.hits) }).catch(() => {})
    return () => { off = true }
  }, [shortAsk, gender, tid])
  const shorts = shortAll.filter(x => !shortHit[x.key]?.name)
  const shortFound = shortAll.length - shorts.length
  const wrestleIns = (draws ?? []).filter(d => d.wrestleIn).length
  const cutOpen = cut.filter(c => !cutFix[c.key]?.school || !cutFix[c.key]?.name.trim())
  const teamOptions = codes[0]?.options ?? []
  const save = async () => {
    setBusy(true); setMsg(null)
    try {
      const d = await (await fetch('/api/admin/tournament-intake', { method: 'POST', headers: { 'content-type': 'application/json' },
        // a cut-off line goes in with its full name and a code of its own ("?weight-line") that points at the school picked
        body: JSON.stringify({ gender, tid, action: 'seed',
          codes: { ...pick, ...Object.fromEntries(cut.map(c => [`?${c.key}`, cutFix[c.key]?.school ?? null])) },
          draws: draws!.map(x => ({ weight: x.weight, pool: x.pool, lines: x.lines.map((l, i) => {
            if (!l) return l
            // on the wrestler list: its school there is the line's school (and its full name, when the PDF cut it off)
            const h = lineHit.get(`${x.weight}-${i}`)
            if (h?.school != null) return { ...l, name: l.code && !l.short ? l.name : h.hit.entry.name, short: false, school_id: h.school }
            if (l.short) { const typed = shortFix[`${x.weight}-${i}`]?.trim(); const full = typed && typed.split(/\s+/).length > l.name.trim().split(/\s+/).length ? typed : (h?.hit.entry.name ?? shortHit[`${x.weight}-${i}`]?.name ?? null); return full ? { ...l, name: full, short: false } : l }
            return l.code ? l : { ...l, name: cutFix[`${x.weight}-${i}`]?.name.trim() || l.name, code: `?${x.weight}-${i}` }
          }) })) }) })).json()
      if (d.error) setMsg(d.error)
      else { setMsg(`Seeded: ${d.lines} wrestlers on ${draws!.length} brackets · ${d.seeds} seeds · ${d.matched} matched to profiles, ${d.newWrestlers} new (profiles made at their first bout)${d.lastNameOnly ? ` · ${d.lastNameOnly} still by last name only (the results file fills in their full names)` : ''} · ${d.schools} schools${d.teamsAdded ? ` (${d.teamsAdded} added to the teams)` : ''}`); setSaved({ weights: draws!.length, lines: d.lines }); onSaved() }
    } finally { setBusy(false) }
  }
  return (
    <div className="space-y-4 text-sm">
      <p className="text-slate-600">Drop the tournament&apos;s FloWrestling <b>bracket PDF</b> (all weights) before the event. Each weight&apos;s bracket is read line by line: seeds, wrestlers, schools.{saved && <span className="ml-1 font-semibold text-emerald-700">Seeded already: {saved.weights} weights, {saved.lines} wrestlers — loading again replaces it.</span>}</p>
      {saved && <PointReview gender={gender} tid={tid} at={saved.lines} />}
      <div className="border border-slate-200">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-xs">
          <span className="font-semibold text-slate-700">Wrestler list</span>
          {inPlay.length > 0
            ? <span className="text-slate-600">{inPlay.length} wrestlers · {new Set(inPlay.map(e => e.weight)).size} weights · {listSchoolNames.length} schools{listOpenSchools.length ? <span className="font-semibold text-amber-700"> · {listOpenSchools.length} to pick</span> : <span className="text-emerald-700"> · all matched to schools</span>}</span>
            : <span className="text-slate-500">Paste FloWrestling&apos;s Wrestlers page for this event: every bracket line then takes its school from the list (matched by weight and name), not from its code.</span>}
          <button onClick={() => setListOpen(o => !o)} className="ml-auto underline text-sky-700">{listOpen || !entries.length ? '' : 'Show the paste'}{listOpen && entries.length ? 'Hide the paste' : ''}</button>
        </div>
        {(listOpen || !entries.length) && <textarea value={listText} onChange={e => setListText(e.target.value)} rows={entries.length ? 8 : 4} placeholder={'Abella, Carter\nMaysville    132    131.4    HS Senior    Ironman 2026\n…'} className="block w-full border-0 border-b border-slate-200 px-3 py-2 font-mono text-xs" />}
        {listText.trim() && !entries.length && <p className="px-3 py-2 text-xs text-red-700">No wrestlers read from that paste. It needs the name line, then the line with school, weight and division, as Flo&apos;s Wrestlers page lists them.</p>}
        {divisions.length > 1 && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-slate-200 px-3 py-1.5 text-xs">
            <span className="text-slate-500">Divisions in this tournament:</span>
            {divisions.map(([d, n]) => (
              <label key={d} className="flex items-center gap-1"><input type="checkbox" checked={onDivs.has(d)} onChange={e => { const s = new Set(onDivs); if (e.target.checked) s.add(d); else s.delete(d); setDivs([...s]) }} />{d || '(no division)'} <span className="text-slate-400">({n})</span></label>
            ))}
          </div>
        )}
        {listOpenSchools.length > 0 && (
          <div className="space-y-1 px-3 py-2 text-xs">
            <p className="font-semibold text-amber-900">Schools on the list that aren&apos;t one of this tournament&apos;s teams by name: pick each one&apos;s school</p>
            {listOpenSchools.map(n => (
              <div key={n} className="flex flex-wrap items-center gap-2">
                <span className="w-56 truncate" title={n}>{n} <span className="text-slate-400">({inPlay.filter(e => e.school === n).length})</span></span>
<input value={lq[n] ?? ''} onChange={e => setLq(q => ({ ...q, [n]: e.target.value }))} placeholder="type to narrow" className="w-28 border border-slate-300 px-1 py-0.5" />
                <select value="" onChange={e => { if (e.target.value) pickList(n, Number(e.target.value)) }} className="w-64 border border-slate-300 px-1 py-0.5">
                  <option value="">— pick the school —</option>
                  {[lguess[n]?.suggest, lguess[n]?.file, ...(lguess[n]?.others ?? [])].filter((x): x is { id: number; name: string } => !!x).map(x => <option key={`f${x.id}`} value={x.id}>{x.name} (on file, not a team here yet)</option>)}
                  {nearTeams(n, lq[n] ?? '').map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
                </select>
                <button type="button" onClick={() => setAddingL(a => (a === n ? null : n))} className="border border-slate-300 px-1.5 py-0.5 text-slate-600 hover:bg-slate-100">+ school</button>
                {n in lpick && lguess[n]?.file && <button onClick={() => setLpick(p => { const q = { ...p }; delete q[n]; return q })} className="underline text-slate-500">back to {lguess[n]!.file!.name}</button>}
                <span className="text-slate-500">{inPlay.filter(e => e.school === n).slice(0, 3).map(e => `${e.weight} ${e.name}`).join(' · ')}</span>
                {addingL === n && <AddTeam key={n} gender={gender} tid={tid} code={n} start={n.replace(/\s+(high\s+school|h\.?s\.?)\s*$/i, '')} onClose={() => setAddingL(null)}
                  onAdded={sc => {
                    setLteams(ts => (ts.some(t => t.id === sc.id) ? ts : [...ts, sc].sort((a, b) => a.name.localeCompare(b.name))))
                    setCodes(cs => cs.map(c => (c.options.some(o => o.id === sc.id) ? c : { ...c, options: [...c.options, sc].sort((a, b) => a.name.localeCompare(b.name)) })))
                    pickList(n, sc.id); setAddingL(null)
                  }} />}
              </div>
            ))}
          </div>
        )}
        {fromFile.length > 0 && (
          <div className="border-t border-slate-100 px-3 py-2 text-xs">
            <p className="font-semibold text-slate-700">{fromFile.length} matched to a school on file that isn&apos;t on this tournament&apos;s team list yet (saving the seeds adds it). The list gives no state, so check these:</p>
            <p className="mt-1 leading-5">{fromFile.map(n => <span key={n} className="mr-3 inline-block">{n} → <b>{lguess[n]!.file!.name}</b> <button onClick={() => setLpick(p => ({ ...p, [n]: null }))} className="underline text-amber-700">not this school</button></span>)}</p>
          </div>
        )}
        {Object.keys(lpick).filter(n => listSchoolNames.includes(n) && lpick[n] != null).length > 0 && (
          <p className="border-t border-slate-100 px-3 py-1.5 text-[11px] text-slate-500">Picked by hand: {Object.keys(lpick).filter(n => listSchoolNames.includes(n) && lpick[n] != null).map(n => (
            <span key={n} className="mr-3">{n} → {schoolName(lpick[n]) ?? 'school'} <button onClick={() => setLpick(p => { const q = { ...p }; delete q[n]; return q })} className="underline">undo</button></span>
          ))}</p>
        )}
      </div>
      <Drop accept="application/pdf" label={busy ? 'Reading…' : file ? `${file} — drop another to replace` : 'Drop the bracket PDF here, or click to pick it'} onFile={read} />
      {msg && <p className="border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">{msg}</p>}
      {draws && (
        <>
          <div className="flex flex-wrap gap-2 text-xs">
            {draws.map(d => <span key={d.weight} className={`border px-2 py-1 ${d.pool === RR_POOL || Number.isInteger(Math.log2(d.lines.length)) ? 'border-slate-300' : 'border-red-400 bg-red-50 text-red-800'}`}>{d.weight}{d.pool ? ` ${d.pool}` : ''}: {d.lines.filter(Boolean).length} on {d.lines.length} lines · {d.lines.filter(l => l?.seed).length} seeds</span>)}
          </div>
          {bad.length > 0 && <p className="text-xs text-red-700">{bad.map(d => d.weight).join(', ')} didn&apos;t read as a whole bracket (8 / 16 / 32 / 64 lines). Check the PDF has every page of those weights.</p>}
          {inPlay.length > 0 && (
            <div className="border border-slate-200 text-xs">
              <div className="border-b border-slate-200 bg-slate-50 px-3 py-1.5 font-semibold text-slate-700">Brackets against the wrestler list: <span className={offTheList.length ? 'text-amber-700' : 'text-emerald-700'}>{allLines.length - offTheList.length} of {allLines.length} bracket lines found on the list</span></div>
              <div className="space-y-1.5 px-3 py-2">
                {/* a bracket wrestler the pasted list doesn't have (a late entry, or his name spelled another way there):
                    his school comes from the bracket's code instead. Said plainly per line: the school he gets, a
                    close name on the list if there is one, and whether anything is left to do (Kyle 2026-12-13) */}
                {offTheList.length > 0 && (
                  <div>
                    <p><b>On a bracket but not on the wrestler list ({offTheList.length}).</b> The list can&apos;t give these their school, so each takes the school of the code printed beside him on the bracket:</p>
                    <ul className="mt-0.5 space-y-0.5">
                      {offTheList.map(l => {
                        const sc = l.code ? schoolName(pick[l.code]) : null, near = nearOnList(l.name, l.weight)
                        return (
                          <li key={l.key}>
                            {l.weight}: <b>{l.name}</b>{l.code ? ` (${l.code})` : ''} → {sc ? <span className="text-emerald-700">{sc}. Nothing to do.</span> : <span className="font-semibold text-amber-800">{l.code ? `pick the school for ${l.code} below` : 'no code printed: pick his school below'}</span>}
                            {near && <span className="text-slate-500"> · close name on the list: {near.name} ({near.school}, {near.weight})</span>}
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                )}
                {otherWeight.length > 0 && <p><b>Bracketed at another weight than listed ({otherWeight.length}):</b> {otherWeight.map(l => `${l.name}: bracket ${l.weight}, list ${l.listed}`).join(' · ')}</p>}
                {[...codeFromList].filter(([, set]) => set.size > 1).length > 0 && <p><b>One code, two schools (each line goes to its own school):</b> {[...codeFromList].filter(([, set]) => set.size > 1).map(([code, set]) => `${code} = ${[...set].map(id => schoolName(id) ?? id).join(' / ')}`).join(' · ')}</p>}
                {notBracketed.length > 0 && <details><summary className="cursor-pointer text-slate-600">On the list, not on a bracket ({notBracketed.length})</summary><p className="mt-1 text-slate-600">{notBracketed.map(e => `${e.weight}: ${e.name} (${e.school})`).join(' · ')}</p></details>}
                {!offTheList.length && !otherWeight.length && !notBracketed.length && <p className="text-emerald-700">Every bracket line is on the list, and every listed wrestler is on a bracket.</p>}
              </div>
            </div>
          )}
          <div className="border border-slate-200">
            <div className="border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700">School codes ({codes.length}) {unmatched.length ? <span className="text-amber-700">· {unmatched.length} to pick</span> : <span className="text-emerald-700">· all matched</span>}</div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 p-3 text-xs lg:grid-cols-3">
              {codes.map(c => (
                <label key={c.code} className={`flex items-center gap-2 ${pick[c.code] == null && !covered(c.code) ? 'text-amber-800' : ''}`}>
                  <span className="w-14 font-mono">{c.code}</span>
                  <select value={pick[c.code] ?? ''} onChange={e => setPick(p => ({ ...p, [c.code]: e.target.value ? Number(e.target.value) : null }))} className="flex-1 border border-slate-300 px-1 py-0.5">
                    <option value="">{pick[c.code] == null && covered(c.code) ? '(by the wrestler list, line by line)' : '— pick the school —'}</option>
                    {c.school_id != null && !c.options.some(o => o.id === c.school_id) && <option value={c.school_id}>{c.name}</option>}
                    {pick[c.code] != null && pick[c.code] !== c.school_id && !c.options.some(o => o.id === pick[c.code]) && <option value={pick[c.code]!}>{schoolName(pick[c.code]) ?? 'School from the wrestler list'}</option>}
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
          {wrestleIns > 0 && (
            <div className="border border-sky-300 bg-sky-50">
              <div className="border-b border-sky-200 px-3 py-1.5 text-xs font-semibold text-sky-900">Wrestle-in brackets ({wrestleIns} weight{wrestleIns === 1 ? '' : 's'}): the top seeds come in at the second round</div>
              <div className="space-y-1 p-3 text-xs">
                <p className="text-slate-600">The first column holds only the wrestle-in bouts, so each of these was read at twice that size with the top seeds from the second column. The bracket prints those seeds by last name only: the wrestler list or the school&apos;s roster gives the full name, and the results file fills in any still missing.</p>
                {shortFound > 0 && <p className="text-emerald-800">{shortFound} of those seeds matched by last name and school: nothing to do for them.</p>}
                {shorts.length > 0 && <p className="font-semibold text-sky-900">{shorts.length} couldn&apos;t be matched that way (two wrestlers of that last name at the school, nobody of that name on file there, or its school isn&apos;t picked yet). Pick or type the full name, or leave it and the results file fills it in:</p>}
                {shorts.map(c => (
                  <div key={c.key} className="flex flex-wrap items-center gap-2">
                    <span className="w-40 text-slate-500">{c.weight}{c.seed ? ` · #${c.seed}` : ''} · {c.name} ({c.code})</span>
                    <input value={shortFix[c.key] ?? ''} placeholder={`First name ${c.name}`} onChange={e => setShortFix(f => ({ ...f, [c.key]: e.target.value }))} className="w-56 border border-slate-300 px-1 py-0.5" />
                    {(shortHit[c.key]?.options ?? []).map(o => <button key={o} onClick={() => setShortFix(f => ({ ...f, [c.key]: o }))} className={`border px-2 py-0.5 ${shortFix[c.key] === o ? 'border-black bg-black text-white' : 'border-slate-300 bg-white hover:bg-sky-100'}`}>{o}</button>)}
                    {c.school_id == null ? <span className="text-amber-700">school not picked yet</span> : shortHit[c.key] && !shortHit[c.key].options.length ? <span className="text-slate-500">nobody named {c.name} on file at that school</span> : null}
                  </div>
                ))}
              </div>
            </div>
          )}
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
    // a file with the boys and the girls event in it: this side's rows only
    const side = rowsForGender(r.rows, gender)
    setRows(side.rows)
    if (side.dropped) setMsg(`${side.dropped} bouts from ${side.events.join(' / ')} left out (the ${gender === 'F' ? 'boys' : 'girls'} event in the same file).`)
    else if (r.problems.length) setMsg(`${r.problems.length} row${r.problems.length === 1 ? '' : 's'} skipped: ${r.problems.slice(0, 3).join('; ')}`)
  }
  const placed: PlacedBout[] = report ? report.fits.flatMap(f => f.placed.map(p => ({ weight: f.weight, side: p.side, lines: p.lines, round: p.row.round, winType: p.row.winType, result: p.row.result, names: [p.row.winner, p.row.loser] as [string, string] }))) : []
  // round-robin weights: the finishing order by record; a tie the record can't split is set by hand here
  const [rrPick, setRrPick] = useState<Record<number, number[]>>({})
  const rrWeights = [...new Set(placed.filter(b => b.side === 'rr').map(b => b.weight))].map(w => {
    const mine = placed.filter(b => b.side === 'rr' && b.weight === w), d = draws?.find(x => x.weight === w)
    const auto = rrOrder(mine), lines = (d?.lines ?? []).map((l, i) => (l ? i : -1)).filter(i => i >= 0)
    const wins = (i: number) => mine.filter(b => b.lines[0] === i).length, losses = (i: number) => mine.filter(b => b.lines[1] === i).length
    const start = auto.order ?? [...lines].sort((a, c) => wins(c) - wins(a) || a - c)
    const order = rrPick[w]?.length === lines.length ? rrPick[w] : start
    return { weight: w, order, tied: !auto.order, picked: rrPick[w]?.length === lines.length, name: (i: number) => `${d?.lines[i]?.name ?? '?'} (${wins(i)}-${losses(i)})` }
  })
  const rrOpen = rrWeights.filter(x => x.tied && !x.picked).length
  const withPlaces: PlacedBout[] = placed.map(b => { const x = b.side === 'rr' ? rrWeights.find(r => r.weight === b.weight) : undefined; return x && (x.picked || !x.tied) ? { ...b, rrPlaces: x.order } : b })
  const save = async () => {
    setBusy(true); setMsg(null)
    try {
      // held, not live: the bracket is checked and confirmed on the Bracket tab before anything reaches the site
      const d = await (await fetch('/api/admin/tournament-intake', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ gender, tid, action: 'results', bouts: withPlaces, file }) })).json()
      setMsg(d.error ?? `Held: ${d.held} bouts are waiting. Nothing is on the site yet. Open the Bracket tab, check the brackets and press Confirm to put them live.`)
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
          {rrWeights.length > 0 && (
            <div className="border border-slate-200 px-3 py-2 text-xs">
              <p className="font-semibold text-slate-800">Round-robin weights: the places</p>
              {rrWeights.map(x => (
                <div key={x.weight} className={`mt-1 ${x.tied && !x.picked ? 'text-amber-800' : ''}`}>
                  <span className="mr-2 font-semibold">{x.weight}</span>
                  {x.tied && !x.picked && <span className="mr-2">tied on record: put them in the order they finished</span>}
                  {x.order.map((line, i) => (
                    <label key={i} className="mr-3 inline-flex items-center gap-1">{i + 1}{i === 0 ? 'st' : i === 1 ? 'nd' : i === 2 ? 'rd' : 'th'}
                      <select value={line} onChange={e => { const to = Number(e.target.value), o = [...x.order], j = o.indexOf(to); o[j] = o[i]; o[i] = to; setRrPick(p => ({ ...p, [x.weight]: o })) }} className="border border-slate-300 px-1 py-0.5">
                        {x.order.map(l => <option key={l} value={l}>{x.name(l)}</option>)}
                      </select>
                    </label>
                  ))}
                  {x.tied && !x.picked && <button onClick={() => setRrPick(p => ({ ...p, [x.weight]: x.order }))} className="underline">this order is right</button>}
                </div>
              ))}
            </div>
          )}
          <button disabled={busy || open > 0 || rrOpen > 0 || !placed.length} onClick={save} className={btn}>Hold for the Bracket tab ({placed.length} bouts)</button>
          {open > 0 && <span className="ml-2 text-xs text-amber-700">Settle the {open} above first.</span>}
        </>
      )}
      <TeamScores gender={gender} tid={tid} />
    </div>
  )
}

// ── Team scores ───────────────────────────────────────────────────────────────────────────────────────────────────
/** one click: score the tournament from its saved bouts and post it (when the tournament posted no standings) */
export function ScoreAndPostButton({ gender, tid, onDone }: { gender: 'M' | 'F'; tid: string; onDone?: () => void }) {
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const run = async () => {
    setBusy(true); setMsg(null)
    try {
      const d = await (await fetch('/api/admin/tournament-intake', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ gender, tid, action: 'score_and_post' }) })).json()
      setMsg(d.error ?? `Posted our scores for ${d.saved} teams (shown on the site as calculated).`)
      if (!d.error) onDone?.()
    } catch { setMsg('Couldn’t run the scores') } finally { setBusy(false) }
  }
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button onClick={run} disabled={busy} className="bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40">{busy ? 'Scoring…' : 'No standings posted: score it ourselves and post'}</button>
      {msg && <span className="text-xs text-slate-700">{msg}</span>}
    </div>
  )
}

export function TeamScores({ gender, tid }: { gender: 'M' | 'F'; tid: string }) {
  const [text, setText] = useState('')
  const [calc, setCalc] = useState<{ school_id: number; school_name: string; score: number }[] | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  // what is saved now, listed on the tab (Kyle 2026-12-13: "show them on that tab so we know they are entered")
  const [saved, setSaved] = useState<{ raw: string; school_id: number | null; place: number; name: string; matched: boolean; score: number; source: string }[] | null>(null)
  const [teams, setTeams] = useState<{ id: number; name: string }[]>([])
  // our own scoring of the saved bouts, beside the official figures (Kyle 2026-12-13: "score the event with our logic and start trying to do this on our own as well"); a comparison only, never saved over the official standings
  const [ours, setOurs] = useState<{ school_id: number; school_name: string; score: number }[] | null>(null)
  useEffect(() => { fetch('/api/admin/tournament-intake', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ gender, tid, action: 'score' }) }).then(r => r.json()).then(d => setOurs(d.rows ?? [])).catch(() => setOurs([])) }, [gender, tid])
  const loadSaved = useCallback(() => { fetch(`/api/admin/tournament-intake?gender=${gender}&tid=${tid}&team_scores=1`, { cache: 'no-store' }).then(r => r.json()).then(d => { setSaved(d.scores ?? []); setTeams(d.teams ?? []) }).catch(() => setSaved([])) }, [gender, tid])
  useEffect(() => { loadSaved() }, [loadSaved])
  const post = async (body: Record<string, unknown>) => { const d = await (await fetch('/api/admin/tournament-intake', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ gender, tid, ...body }) })).json(); if (body.action === 'team_scores' || body.action === 'score_and_post' || body.action === 'team_score_school' || body.action === 'team_score_unlink') loadSaved(); return d }
  // "1 Bergen Catholic 212.5" / "1. Bergen Catholic   212.5" / tab-separated
  const parsed = text.split('\n').map(l => /^\s*(\d+)?[.)]?\s*(.+?)\s+(-?\d+(?:\.\d+)?)\s*$/.exec(l.replace(/\t/g, ' '))).filter((m): m is RegExpExecArray => !!m).map(m => ({ school_name: m[2].trim(), score: Number(m[3]) }))
  return (
    <div className="border border-slate-200">
      <div className="border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700">Team scores{saved && (saved.length ? <span className="ml-2 font-semibold text-emerald-700">Entered: {saved.length} teams ({saved[0].source === 'calculated' ? 'our calculation' : 'official standings'})</span> : <span className="ml-2 font-normal text-amber-700">None entered yet</span>)}</div>
      {saved && saved.length > 0 && (
        <div className="border-b border-slate-200 px-3 py-2">
          {(() => {
            const mine = new Map((ours ?? []).map(o => [o.school_id, o.score]))
            const official = saved[0].source !== 'calculated' && mine.size > 0
            const both = saved.filter(r => r.school_id != null && mine.has(r.school_id))
            const same = both.filter(r => Math.abs(mine.get(r.school_id!)! - r.score) < 0.01).length
            return (<>
              {official && <p className="mb-1 text-[11px] text-slate-600">Our scoring of the saved bouts beside the official figure: {same} of {both.length} teams match exactly.</p>}
              <ol className={`gap-6 text-xs ${official ? 'columns-1 md:columns-2' : 'columns-2 md:columns-3'}`}>
                {saved.map((r, i) => {
                  const o = r.school_id != null ? mine.get(r.school_id) : undefined, d = o != null ? Math.round((o - r.score) * 100) / 100 : null
                  return <li key={i} className="flex justify-between gap-2 break-inside-avoid"><span className="truncate" title={r.matched ? `Pasted as: ${r.raw}` : undefined}>{r.place}. {r.name}{r.matched && r.raw.trim().toLowerCase() !== r.name.trim().toLowerCase() && <span className="ml-1 text-slate-400">(pasted: {r.raw})</span>}{!r.matched && <span className="ml-1 text-amber-700" title="This name isn't matched to a school on file">(name only)</span>}{r.matched && <button onClick={() => post({ action: 'team_score_unlink', name: r.raw })} className="ml-1 text-[10px] text-slate-400 underline hover:text-red-600" title="Wrong team? Undo this match and pick again">undo</button>}</span><span className="whitespace-nowrap tabular-nums text-slate-600">{r.score}{official && <span className={`ml-2 ${d == null ? 'text-slate-400' : d === 0 ? 'text-emerald-700' : 'text-amber-700'}`}>{d == null ? 'ours: none' : d === 0 ? 'ours: same' : `ours: ${o} (${d > 0 ? '+' : ''}${d})`}</span>}</span></li>
                })}
              </ol>
            </>)
          })()}
          {saved.some(r => !r.matched) && (
            <div className="mt-2 border border-amber-300 bg-amber-50 px-2 py-1.5 text-xs">
              <p className="font-semibold text-amber-900">{saved.filter(r => !r.matched).length} not matched to a team (these don&apos;t show on the site until they are): pick each one&apos;s team. A team listed under more than one name: pick the same team for each, and the lines join into one with the points added.</p>
              {saved.filter(r => !r.matched).map(r => (
                <label key={r.raw} className="mt-1 flex items-center gap-2">
                  <span className="w-56 truncate">{r.place}. {r.raw} <span className="tabular-nums text-slate-500">{r.score}</span></span>
                  <select value="" onChange={async e => { if (!e.target.value) return; const d = await post({ action: 'team_score_school', name: r.raw, school_id: Number(e.target.value) }); if (d.error) setMsg(d.error); else if (d.joined) setMsg(`${d.joined.name} joined ${d.joined.into}: ${d.joined.was} + ${d.joined.score} = ${d.joined.now} points.`) }} className="flex-1 border border-slate-300 px-1 py-0.5">
                    <option value="">— pick the team —</option>
                    {teams.map(t => { const has = saved.find(s => s.school_id === t.id); return <option key={t.id} value={t.id}>{t.name}{has ? ` (has a line: ${has.raw}, ${has.score} — this one joins it)` : ''}</option> })}
                  </select>
                </label>
              ))}
            </div>
          )}
          <p className="mt-1 text-[11px] text-slate-500">Saving again below replaces these.</p>
        </div>
      )}
      {saved && !saved.length && ours && ours.length > 0 && (
        <div className="border-b border-slate-200 px-3 py-2">
          <p className="mb-1 text-[11px] text-slate-600">Our scoring of the saved bouts (not saved, not on the site):</p>
          <ol className="columns-2 gap-6 text-xs md:columns-3">{ours.map((r, i) => <li key={r.school_id} className="flex justify-between gap-2 break-inside-avoid"><span className="truncate">{i + 1}. {r.school_name}</span><span className="tabular-nums text-slate-600">{r.score}</span></li>)}</ol>
        </div>
      )}
      <div className="grid gap-4 p-3 md:grid-cols-2">
        <div className="space-y-2">
          <p className="text-xs text-slate-600">The tournament&apos;s own standings (deductions included) are the truth: paste them, one team per line.</p>
          <textarea value={text} onChange={e => setText(e.target.value)} rows={7} placeholder={'1 Bergen Catholic 212.5\n2 Delbarton 180'} className="w-full border border-slate-300 px-2 py-1 font-mono text-xs" />
          <button disabled={!parsed.length} className={btn} onClick={async () => {
            const names = parsed.map(p => p.school_name)
            const m = await (await fetch('/api/admin/match-schools', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ names, gender }) })).json().catch(() => null)
            const ids: (number | null)[] = names.map(n => { const r = (m?.results ?? []).find((x: { rawName: string }) => x.rawName === n.trim()); return r && (r.confidence === 'exact' || r.confidence === 'high') ? r.schoolId : null })
            const d = await post({ action: 'team_scores', source: 'official', rows: parsed.map((p, i) => ({ ...p, school_id: ids[i] })) })
            setMsg(d.error ?? `Saved ${d.saved} official team scores${d.unmatched ? `: ${d.unmatched} not matched to a team, pick each one's team in the list above` : ', every one matched to its team'}`)
          }}>Save official standings ({parsed.length})</button>
        </div>
        <div className="space-y-2">
          <p className="text-xs text-slate-600">None posted? Our calculation from the saved bouts (NJSIAA scoring: advancement, bonus, placement points). Shown on the site as calculated.</p>
          {saved && (!saved.length || saved[0].source === 'calculated' || saved.every(r => r.score === 0)) && <ScoreAndPostButton gender={gender} tid={tid} onDone={loadSaved} />}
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
