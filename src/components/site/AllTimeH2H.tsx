'use client'
// H2H → Wrestlers → All Time (Kyle 2026-12-10, mock first): any two wrestlers on file, whole file against whole file
// (src/lib/h2hResume.ts) — side by side in one table, a section per part of the resume (Medal Bin, High School, NJSIAA
// Tournaments, Offseason, College, World), each with a drop-down for the details (every finish, every season, each
// in-season tournament's record and pins …), then their head-to-head bouts and common opponents (/api/h2h, all seasons).
// Big school logos over each side; no school on file → the NJ outline, the same size. Wrestler B left, A right, as the
// Current tab.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { NjIcon } from '@/components/site/NjIcon'
import { logoFlipStyle } from '@/lib/logo-direction'
import { hitLine, type WrestlerHit } from '@/lib/wrestlerHit'
import type { Resume, Tally } from '@/lib/h2hResume'
import type { H2HResponse } from '@/app/api/h2h/route'
import type { Chain, ChainAnswer } from '@/lib/h2hChain'

type Pick = { id: string; first_name: string; last_name: string }
const label = (s: number) => `${s - 1}-${String(s).slice(2)}`
// the years he wrestled, simply (Kyle 2026-12-10: "2016-17 through 2019-20 … he wrestled from 2016-20")
const span = (r: Resume) => (r.firstSeason == null ? '—' : r.firstSeason === r.lastSeason ? label(r.firstSeason) : `${r.firstSeason - 1}-${String(r.lastSeason).slice(2)}`)
/** one year's block for a drop-down (Kyle 2026-12-10: "one row per year … you jam so much into the mobile it can't even be
 *  seen"): the year on its own line, then one finish per line */
function YearBlock({ season, lines }: { season: number; lines: ReactNode[] }) {
  return <span className="block py-0.5"><span className="block font-semibold text-slate-900">{label(season)}</span>{lines.map((l, i) => <span key={i} className="block">{l}</span>)}</span>
}
const clock = (s: number | null) => (s == null ? '—' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`)
const rec = (t: Tally) => `${t.w}-${t.l}`
const sumT = (ts: Tally[]): Tally => ts.reduce((a, t) => ({ w: a.w + t.w, l: a.l + t.l, pins: a.pins + t.pins, tfs: a.tfs + t.tfs, mds: a.mds + t.mds, decs: a.decs + t.decs, ffw: a.ffw + t.ffw, pinSecs: a.pinSecs + t.pinSecs, timedPins: a.timedPins + t.timedPins, tfSecs: a.tfSecs + (t.tfSecs ?? 0), timedTfs: a.timedTfs + (t.timedTfs ?? 0), fastestTf: t.fastestTf != null && (a.fastestTf == null || t.fastestTf < a.fastestTf) ? t.fastestTf : a.fastestTf, fastestPin: t.fastestPin != null && (a.fastestPin == null || t.fastestPin < a.fastestPin) ? t.fastestPin : a.fastestPin }), { w: 0, l: 0, pins: 0, tfs: 0, mds: 0, decs: 0, ffw: 0, pinSecs: 0, timedPins: 0, tfSecs: 0, timedTfs: 0, fastestTf: null, fastestPin: null } as Tally)
const post = (r: Resume) => sumT(r.seasons.map(s => s.postseason))
/** is a level of the NJSIAA postseason on file for this career? Brackets (every level) from 2012-13; before that only the
 *  finishes the history lists carry (Kyle 2026-12-10: "if info is not stored, put n/a not 0") */
const stored = (r: Resume, lv: 'district' | 'region' | 'state') => r.seasons.some(s => s.season >= 2013 && s.postseason.w + s.postseason.l > 0) || r.finishes.some(f => f.level === lv) // season-literal-ok: brackets start 2012-13
const NA = 'n/a'
const pct = (t: Tally) => (t.w + t.l ? `${Math.round((t.w / (t.w + t.l)) * 1000) / 10}%` : '—')
const bonus = (t: Tally) => { const c = t.w - t.ffw + t.l; return c > 0 ? `${Math.round(((t.pins + t.tfs + t.mds) / c) * 100)}%` : '—' }
const place = (p: number | null) => (p == null ? '—' : p === 1 ? '1st' : p === 2 ? '2nd' : p === 3 ? '3rd' : `${p}th`)

function Search({ label: lbl, value, onChange, align, gender }: { label: string; value: Pick | null; onChange: (w: Pick | null) => void; align: 'left' | 'right'; gender: 'M' | 'F' }) {
  const [q, setQ] = useState('')
  const [rows, setRows] = useState<(Pick & WrestlerHit)[]>([])
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { if (value) { setQ(`${value.first_name} ${value.last_name}`); setOpen(false) } }, [value])
  useEffect(() => {
    const s = q.trim()
    if (s.length < 2 || (value && `${value.first_name} ${value.last_name}` === s)) { setRows([]); return }
    const t = setTimeout(() => {
      fetch(`/api/h2h/search?q=${encodeURIComponent(s)}&gender=${gender}&all=1`).then(r => r.json()).then(d => { setRows(d.rows ?? []); setOpen(true) }).catch(() => {})
    }, 250)
    return () => clearTimeout(t)
  }, [q, value, gender])
  useEffect(() => {
    if (!open) return
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h)
  }, [open])
  return (
    <div ref={ref} className={`relative flex flex-col ${align === 'right' ? 'items-end' : 'items-start'}`}>
      <p className="mb-1 text-xs font-medium text-slate-500">{lbl}</p>
      <input value={q} onChange={e => { setQ(e.target.value); if (value) onChange(null) }} placeholder="Search any wrestler…" autoComplete="off"
        className={`w-52 border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-slate-500 ${align === 'right' ? 'text-right' : ''}`} />
      {open && rows.length > 0 && (
        <div className={`absolute top-full z-20 mt-0.5 w-60 border border-slate-200 bg-white shadow-md ${align === 'right' ? 'right-0' : 'left-0'}`}>
          {rows.map(w => (
            <button key={w.id} onClick={() => { onChange(w); setOpen(false) }} className="block w-full px-3 py-2 text-left text-sm hover:bg-slate-100">
              {w.first_name} {w.last_name}{hitLine(w) && <span className="block text-xs text-slate-400">{hitLine(w)}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** the big logo over each side; no school → the NJ outline in the same circle */
function BigBadge({ r, side }: { r: Resume; side: 'left' | 'right' }) {
  const s = r.school
  return (
    <div className="flex h-24 w-24 items-center justify-center rounded-full sm:h-28 sm:w-28" style={{ background: s?.logo ? s.color ?? '#1e293b' : '#e2e8f0' }}>
      {s?.logo ? <img src={s.logo} alt="" aria-hidden style={logoFlipStyle(s.dir as 'left' | 'right' | null, side === 'left' ? 'away' : 'home')} className="h-16 w-16 object-contain sm:h-20 sm:w-20" /> : <NjIcon className="h-16 w-10 sm:h-20 sm:w-12" />}
    </div>
  )
}

type Row = { label: string; b: ReactNode; a: ReactNode; better?: 'a' | 'b' | null }
/** the better side of a number: higher wins unless low = true (a fastest pin) */
const cmp = (b: number | null, a: number | null, low = false): 'a' | 'b' | null => {
  if (a == null || b == null || a === b) return null
  return (low ? a < b : a > b) ? 'a' : 'b'
}

// a row with nothing on file for either wrestler leaves the comparison (Kyle 2026-12-10)
const blankCell = (v: ReactNode) => v == null || v === '' || v === '—' || v === 'n/a'
function Section({ title, rows: all, details, open, onToggle }: { title: string; rows: Row[]; details?: ReactNode; open: boolean; onToggle: () => void }) {
  const rows = all.filter(r => !(blankCell(r.a) && blankCell(r.b)))
  if (!rows.length && !details) return null
  return (
    <>
      <tr className="border-y border-slate-200 bg-slate-100">
        <td colSpan={3} className="px-3 py-1 text-xs font-bold uppercase tracking-widest text-slate-700">
          {details ? <button onClick={onToggle} className="flex w-full items-center gap-1 text-left uppercase">{title}<span className="ml-auto text-[10px] font-semibold normal-case tracking-normal text-slate-500">{open ? '▾ Hide details' : '▸ Details'}</span></button> : title}
        </td>
      </tr>
      {rows.map((r, i) => (
        <tr key={i} className="border-b border-slate-100">
          <td className={`px-3 py-1 text-left tabular-nums ${r.better === 'b' ? 'font-bold text-slate-900' : 'text-slate-700'}`}>{r.b}</td>
          <td className="px-3 py-1 text-center text-xs text-slate-500">{r.label}</td>
          <td className={`px-3 py-1 text-right tabular-nums ${r.better === 'a' ? 'font-bold text-slate-900' : 'text-slate-700'}`}>{r.a}</td>
        </tr>
      ))}
      {open && details}
    </>
  )
}

/** a drop-down: each side's own list, side by side */
function Lists({ b, a }: { b: ReactNode[]; a: ReactNode[] }) {
  const n = Math.max(a.length, b.length)
  if (!n) return <tr><td colSpan={3} className="px-3 py-2 text-center text-xs text-slate-400">Nothing on file.</td></tr>
  return <>{Array.from({ length: n }, (_, i) => (
    <tr key={i} className="border-b border-slate-50 bg-slate-50/60 text-xs">
      <td className="px-3 py-0.5 text-left text-slate-700">{b[i] ?? ''}</td><td />
      <td className="px-3 py-0.5 text-right text-slate-700">{a[i] ?? ''}</td>
    </tr>
  ))}</>
}

export function AllTimeH2H({ gender }: { gender: 'M' | 'F' }) {
  const [wa, setWa] = useState<Pick | null>(null)
  const [wb, setWb] = useState<Pick | null>(null)
  const [res, setRes] = useState<{ a: Resume; b: Resume } | null>(null)
  const [h2h, setH2h] = useState<H2HResponse | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState<Record<string, boolean>>({ chain: true })
  const [chain, setChain] = useState<ChainAnswer | 'loading' | null>(null)
  // the connection (Kyle 2026-12-10): fetched on its own, so the table never waits for it
  useEffect(() => {
    setChain(null)
    if (!wa || !wb) return
    setChain('loading')
    let off = false
    fetch(`/api/h2h/chain?a=${wa.id}&b=${wb.id}`).then(r => r.json()).then(j => { if (!off) setChain(j.error ? null : j) }).catch(() => { if (!off) setChain(null) })
    return () => { off = true }
  }, [wa, wb])
  const toggle = (k: string) => setOpen(o => ({ ...o, [k]: !o[k] }))
  useEffect(() => {
    setRes(null); setH2h(null); setErr(null)
    if (!wa || !wb) return
    setLoading(true)
    Promise.all([
      fetch(`/api/h2h/resume?a=${wa.id}&b=${wb.id}`).then(r => r.json()),
      fetch(`/api/h2h?a=${wa.id}&b=${wb.id}&gender=${gender}`).then(r => r.json()).catch(() => null),
    ]).then(([r, h]) => {
      if (r.error) throw new Error(r.error)
      setRes(r); setH2h(h && !h.error ? h : null)
    }).catch(e => setErr(String(e instanceof Error ? e.message : e))).finally(() => setLoading(false))
  }, [wa, wb, gender])

  const table = () => {
    if (!res) return null
    const { a, b } = res
    // the career, NJSIAA postseason only (Kyle 2026-12-10: "for now, only njsiaa tournament records, pins, techs, average
    // times"); regular seasons join once enough seasons of them are on file. No bouts on file → n/a, never 0.
    const pA = post(a), pB = post(b)
    const has = (t: Tally) => t.w + t.l > 0
    const v = (t: Tally, f: (t: Tally) => ReactNode) => (has(t) ? f(t) : NA)
    const avgPin = (t: Tally) => (t.timedPins ? clock(Math.round(t.pinSecs / t.timedPins)) : '—')
    const avgTf = (t: Tally) => (t.timedTfs ? clock(Math.round(t.tfSecs / t.timedTfs)) : '—')
    // the weights each wrestled in the postseason, season by season (Kyle 2026-12-10: "list post season weights")
    // the postseason weights, no years, two to a line (Kyle 2026-12-10)
    const postWts = (r: Resume) => {
      const ws = [...new Set(r.seasons.slice().sort((x, y) => x.season - y.season).flatMap(s => (s.postWeights ?? []).slice().sort((x, y) => x - y)))]
      if (!ws.length) return NA
      return <>{Array.from({ length: Math.ceil(ws.length / 2) }, (_, k) => <span key={k} className="block">{ws.slice(k * 2, k * 2 + 2).join(' · ')}</span>)}</>
    }
    const hsRows: Row[] = [
      { label: 'Postseason weights', b: postWts(b), a: postWts(a) },
      { label: 'Record', b: v(pB, rec), a: v(pA, rec), better: has(pA) && has(pB) ? cmp(pB.w, pA.w) : null },
      { label: 'Win %', b: v(pB, pct), a: v(pA, pct), better: has(pA) && has(pB) ? cmp(pB.w / (pB.w + pB.l), pA.w / (pA.w + pA.l)) : null },
      { label: 'Pins', b: v(pB, t => t.pins), a: v(pA, t => t.pins), better: has(pA) && has(pB) ? cmp(pB.pins, pA.pins) : null },
      // under the pins, average then fastest; the same under the tech falls (Kyle 2026-12-10)
      { label: 'Average pin time', b: v(pB, avgPin), a: v(pA, avgPin), better: cmp(pB.timedPins ? pB.pinSecs / pB.timedPins : null, pA.timedPins ? pA.pinSecs / pA.timedPins : null, true) },
      { label: 'Fastest pin', b: v(pB, t => clock(t.fastestPin)), a: v(pA, t => clock(t.fastestPin)), better: cmp(pB.fastestPin, pA.fastestPin, true) },
      { label: 'Tech falls', b: v(pB, t => t.tfs), a: v(pA, t => t.tfs), better: has(pA) && has(pB) ? cmp(pB.tfs, pA.tfs) : null },
      { label: 'Average tech fall time', b: v(pB, avgTf), a: v(pA, avgTf), better: cmp(pB.timedTfs ? pB.tfSecs / pB.timedTfs : null, pA.timedTfs ? pA.tfSecs / pA.timedTfs : null, true) },
      { label: 'Fastest tech fall', b: v(pB, t => clock(t.fastestTf)), a: v(pA, t => clock(t.fastestTf)), better: cmp(pB.fastestTf, pA.fastestTf, true) },
      { label: 'Major decisions', b: v(pB, t => t.mds), a: v(pA, t => t.mds), better: has(pA) && has(pB) ? cmp(pB.mds, pA.mds) : null },
      { label: 'Decisions', b: v(pB, t => t.decs), a: v(pA, t => t.decs) },
      { label: 'Bonus %', b: v(pB, bonus), a: v(pA, bonus) },
    ]
    const medalRow = (lv: 'state' | 'region' | 'district', name: string): Row => !stored(a, lv) || !stored(b, lv) ? { label: name, b: stored(b, lv) ? b.medals[lv].n : NA, a: stored(a, lv) ? a.medals[lv].n : NA } : ({
      label: name, better: cmp(b.medals[lv].n * 10 + b.medals[lv].titles, a.medals[lv].n * 10 + a.medals[lv].titles),
      b: <>{b.medals[lv].n}{b.medals[lv].titles ? <span className="ml-1 text-xs text-amber-600">({b.medals[lv].titles} title{b.medals[lv].titles > 1 ? 's' : ''})</span> : null}</>,
      a: <>{a.medals[lv].titles ? <span className="mr-1 text-xs text-amber-600">({a.medals[lv].titles} title{a.medals[lv].titles > 1 ? 's' : ''})</span> : null}{a.medals[lv].n}</>,
    })
    // record over trips, one to a line (Kyle 2026-12-10: no jamming on a phone)
    const njCell = (r: Resume, lv: 'district' | 'region' | 'state') => r.njsiaa[lv].trips ? <><span className="block">{rec(r.njsiaa[lv])}</span><span className="block text-[11px] text-slate-500">{r.njsiaa[lv].trips} trip{r.njsiaa[lv].trips > 1 ? 's' : ''}</span></> : stored(r, lv) ? '—' : NA
    const njRow = (lv: 'district' | 'region' | 'state', name: string): Row => ({ label: name, b: njCell(b, lv), a: njCell(a, lv), better: cmp(b.njsiaa[lv].w, a.njsiaa[lv].w) })
    const postPins = (r: Resume) => r.njsiaa.district.pins + r.njsiaa.region.pins + r.njsiaa.state.pins
    // the drop-downs: one row per year (Kyle 2026-12-10), each finish on its own line with its weight
    const fLine = (f: Resume['finishes'][number]) => <span className={f.medal ? 'font-semibold' : ''}>{f.tournament} {place(f.place)}{f.weight ? <span className="font-normal text-slate-500"> · {f.weight}</span> : null}</span>
    const byYear = (r: Resume, keep: (f: Resume['finishes'][number]) => boolean) => {
      const ys = [...new Set(r.finishes.filter(keep).map(f => f.season))].sort((x, y) => x - y)
      return ys.map(y => <YearBlock key={y} season={y} lines={r.finishes.filter(f => f.season === y && keep(f)).map((f, i) => <span key={i}>{fLine(f)}</span>)} />)
    }
    const medalYears = (r: Resume) => [...byYear(r, f => f.medal), ...r.offseason.map((x, i) => <span key={`o${i}`} className="block py-0.5"><span className="block font-semibold text-slate-900">{x.year} offseason</span><span className="block">{x.label} {place(x.place)}</span></span>)]
    const seasonLine = (s: Resume['seasons'][number]) => <YearBlock season={s.season} lines={[<>Postseason <b>{rec(s.postseason)}</b></>, `${s.postseason.pins} pin${s.postseason.pins === 1 ? '' : 's'}${s.postWeights?.length ? ` · ${s.postWeights.slice().sort((x, y) => x - y).join('/')}` : ''}`]} />
    const hasCollege = !!(a.college || b.college), hasWorld = !!(a.world || b.world), hasOff = !!(a.offseason.length || b.offseason.length)
    const wt = (r: Resume) => r.world?.totals
    const dm = h2h?.directMatches ?? [], co = h2h?.commonOpponents ?? []
    // Connection: the shortest chain of wins from one to the other through everyone on file, each way (or of bouts)
    const connection = () => {
      if (chain === 'loading') return <><tr className="border-y border-slate-200 bg-slate-100"><td colSpan={3} className="px-3 py-1 text-xs font-bold uppercase tracking-widest text-slate-700">Connection</td></tr><tr><td colSpan={3} className="px-3 py-2 text-center text-xs text-slate-400">Searching every bout on file…</td></tr></>
      if (!chain) return null
      const nm = (id: string) => chain.names[id]?.name ?? 'Unknown'
      // two lines a link (Kyle 2026-12-10, no jamming on a phone): who beat whom, then when, where and how
      const steps = (c: Chain) => c.links.map((l, i) => (
        <tr key={i} className="border-b border-slate-50 bg-slate-50/60 text-xs">
          <td colSpan={3} className="px-3 py-1 text-center">
            <span className="block"><span className="mr-1 font-mono text-slate-400">{i + 1}.</span><b>{nm(l.winner)}</b> <span className="text-slate-500">beat</span> <b>{nm(l.loser)}</b></span>
            <span className="block text-slate-500">{label(l.season)} · {l.event} · {l.result}</span>
          </td>
        </tr>
      ))
      const title = (c: Chain) => <tr className="text-xs"><td colSpan={3} className="px-3 pb-0.5 pt-2 text-center font-semibold text-slate-800">{c.kind === 'win' ? `Chain of wins, ${nm(c.from)} → ${nm(c.to)}: ${c.links.length} win${c.links.length > 1 ? 's' : ''}` : `Shortest connection: ${c.links.length} bout${c.links.length > 1 ? 's' : ''}, wins or losses`}</td></tr>
      const len = (c: Chain | null) => (c ? `${c.links.length} win${c.links.length > 1 ? 's' : ''} apart` : '—')
      const found = chain.aOverB || chain.bOverA || chain.anyLink
      return (
        <Section title="Connection" open={!!open.chain} onToggle={() => toggle('chain')}
          rows={[{ label: 'Bouts apart', b: chain.anyLink ? chain.anyLink.links.length : '—', a: chain.anyLink ? chain.anyLink.links.length : '—' }, { label: 'Chain of wins over the other', b: len(chain.bOverA), a: len(chain.aOverB), better: chain.aOverB && chain.bOverA ? cmp(-chain.bOverA.links.length, -chain.aOverB.links.length) : chain.aOverB ? 'a' : chain.bOverA ? 'b' : null }]}
          details={found ? <>
            {chain.anyLink && <>{title(chain.anyLink)}{steps(chain.anyLink)}</>}
            {chain.bOverA && <>{title(chain.bOverA)}{steps(chain.bOverA)}</>}
            {chain.aOverB && <>{title(chain.aOverB)}{steps(chain.aOverB)}</>}
            <tr><td colSpan={3} className="px-3 py-1.5 text-center text-[11px] text-slate-400">The shortest chain through every bout on file: postseason brackets since 2012-13, duals and in-season tournaments since 2025-26, place bouts from the history finishes before that (1st over 2nd, 3rd over 4th), and college bouts between NJ wrestlers.</td></tr> {/* season-literal-ok: where the data starts */}
          </> : <tr><td colSpan={3} className="px-3 py-2 text-center text-xs text-slate-400">No connection on file: none of the bouts we have link these two, even through other wrestlers. Before 2012-13 we only have the place bouts, so older careers often stand alone.</td></tr>} />
      )
    }
    return (
      <div className="overflow-hidden border border-slate-200">
        <div className="overflow-x-auto">
          {/* three even columns, the labels down the true middle (Kyle 2026-12-10: "the center is running down the right side") */}
          <table className="w-full table-fixed text-[13px]">
            <colgroup><col className="w-[38%]" /><col className="w-[24%]" /><col className="w-[38%]" /></colgroup>
            <thead>
              <tr className="bg-slate-900 text-white">
                {([[b, 0], [null, 1], [a, 2]] as const).map(([r, i]) => r ? (
                  <th key={i} className="px-3 py-3 align-top">
                    <div className={`flex flex-col gap-1 ${i === 0 ? 'items-start text-left' : 'items-end text-right'}`}>
                      <BigBadge r={r} side={i === 0 ? 'left' : 'right'} />
                      <Link prefetch={false} href={`/${gender === 'F' ? 'girls' : 'boys'}/wrestler/${r.id}`} className="text-base font-bold leading-tight hover:underline">{r.name}</Link>
                      <span className="text-xs font-normal text-slate-300">{r.school?.name ?? 'No school on file'} · {span(r)}</span>
                    </div>
                  </th>
                ) : <th key={i} className="px-1 py-3 text-center align-middle text-lg font-light text-slate-400">vs</th>)}
              </tr>
            </thead>
            <tbody>
              <Section title="Medal Bin" open={!!open.medals} onToggle={() => toggle('medals')}
                rows={[medalRow('state', 'State medals'), medalRow('region', 'Region medals'), medalRow('district', 'District medals'), { label: 'Offseason podiums', b: b.offseason.length || '—', a: a.offseason.length || '—', better: cmp(b.offseason.length, a.offseason.length) }]}
                details={<Lists b={medalYears(b)} a={medalYears(a)} />} />
              <Section title="NJSIAA Postseason Career" open={!!open.hs} onToggle={() => toggle('hs')} rows={hsRows}
                details={<Lists b={b.seasons.filter(s => s.postseason.w + s.postseason.l).map(seasonLine)} a={a.seasons.filter(s => s.postseason.w + s.postseason.l).map(seasonLine)} />} />
              <Section title="NJSIAA Tournaments" open={!!open.nj} onToggle={() => toggle('nj')}
                rows={[njRow('district', 'Districts'), njRow('region', 'Regions'), njRow('state', 'States'), { label: 'Postseason pins', b: postPins(b), a: postPins(a), better: cmp(postPins(b), postPins(a)) }]}
                details={<Lists b={byYear(b, () => true)} a={byYear(a, () => true)} />} />
              {hasOff && <Section title="Offseason" open={!!open.off} onToggle={() => toggle('off')}
                rows={[{ label: 'Podiums', b: b.offseason.length, a: a.offseason.length, better: cmp(b.offseason.length, a.offseason.length) }, { label: 'Titles', b: b.offseason.filter(x => x.place === 1).length, a: a.offseason.filter(x => x.place === 1).length }]}
                details={<Lists b={b.offseason.map(x => <span key={x.label}>{x.year} · {x.label} · {place(x.place)}</span>)} a={a.offseason.map(x => <span key={x.label}>{x.year} · {x.label} · {place(x.place)}</span>)} />} />}
              {hasCollege && <Section title="College" open={!!open.col} onToggle={() => toggle('col')}
                rows={[
                  { label: 'NCAA tournament record', b: b.college ? `${b.college.totals.wins}-${b.college.totals.losses}` : '—', a: a.college ? `${a.college.totals.wins}-${a.college.totals.losses}` : '—' },
                  { label: 'All-American', b: b.college?.totals.aa ?? '—', a: a.college?.totals.aa ?? '—', better: cmp(b.college?.totals.aa ?? 0, a.college?.totals.aa ?? 0) },
                  { label: 'NCAA titles', b: b.college?.totals.titles ?? '—', a: a.college?.totals.titles ?? '—', better: cmp(b.college?.totals.titles ?? 0, a.college?.totals.titles ?? 0) },
                  { label: 'Best finish', b: place(b.college?.totals.best ?? null), a: place(a.college?.totals.best ?? null), better: cmp(b.college?.totals.best ?? null, a.college?.totals.best ?? null, true) },
                ]}
                details={<Lists b={(b.college?.years ?? []).map(y => <span key={y.year}>{y.year} · {y.college} · {y.weight} · {y.w}-{y.l} · {place(y.place)}</span>)} a={(a.college?.years ?? []).map(y => <span key={y.year}>{y.year} · {y.college} · {y.weight} · {y.w}-{y.l} · {place(y.place)}</span>)} />} />}
              {hasWorld && <Section title="World and Olympic" open={!!open.wld} onToggle={() => toggle('wld')}
                rows={[
                  { label: 'Olympic medals', b: wt(b) ? wt(b)!.olympicGold + wt(b)!.olympicSilver + wt(b)!.olympicBronze : '—', a: wt(a) ? wt(a)!.olympicGold + wt(a)!.olympicSilver + wt(a)!.olympicBronze : '—' },
                  { label: 'Olympic golds', b: wt(b)?.olympicGold ?? '—', a: wt(a)?.olympicGold ?? '—', better: cmp(wt(b)?.olympicGold ?? 0, wt(a)?.olympicGold ?? 0) },
                  { label: 'World medals', b: wt(b) ? wt(b)!.worldGold + wt(b)!.worldSilver + wt(b)!.worldBronze : '—', a: wt(a) ? wt(a)!.worldGold + wt(a)!.worldSilver + wt(a)!.worldBronze : '—' },
                  { label: 'World titles', b: wt(b)?.worldGold ?? '—', a: wt(a)?.worldGold ?? '—', better: cmp(wt(b)?.worldGold ?? 0, wt(a)?.worldGold ?? 0) },
                ]}
                details={<Lists b={(b.world?.spots ?? []).map((x, i) => <span key={i}>{x.year} · {x.event} · {x.weight} · {x.finish ?? place(x.place)}</span>)} a={(a.world?.spots ?? []).map((x, i) => <span key={i}>{x.year} · {x.event} · {x.weight} · {x.finish ?? place(x.place)}</span>)} />} />}
              <Section title={`Head to Head (${dm.length})`} open={!!open.h2h} onToggle={() => toggle('h2h')}
                rows={[{ label: 'Wins vs each other', b: dm.filter(m => m.winner === 'b').length, a: dm.filter(m => m.winner === 'a').length, better: cmp(dm.filter(m => m.winner === 'b').length, dm.filter(m => m.winner === 'a').length) }]}
                details={dm.length ? <>{dm.map((m, i) => (
                  <tr key={i} className="border-b border-slate-50 bg-slate-50/60 text-xs">
                    <td className="px-3 py-0.5 text-left font-semibold">{m.winner === 'b' ? `W ${m.resultType ?? ''} ${m.detail ?? ''}` : ''}</td>
                    <td className="px-3 py-0.5 text-center text-slate-500">{m.date} · {m.event}</td>
                    <td className="px-3 py-0.5 text-right font-semibold">{m.winner === 'a' ? `${m.resultType ?? ''} ${m.detail ?? ''} W` : ''}</td>
                  </tr>
                ))}</> : <tr><td colSpan={3} className="px-3 py-2 text-center text-xs text-slate-400">They never wrestled.</td></tr>} />
              <Section title={`Common Opponents (${co.length})`} open={!!open.co} onToggle={() => toggle('co')}
                rows={[{ label: 'Record vs common opponents', b: `${co.reduce((s, o) => s + o.bWins, 0)}-${co.reduce((s, o) => s + o.bLosses, 0)}`, a: `${co.reduce((s, o) => s + o.aWins, 0)}-${co.reduce((s, o) => s + o.aLosses, 0)}` }]}
                details={co.length ? <>{co.map((o, i) => (
                  <tr key={i} className="border-b border-slate-50 bg-slate-50/60 text-xs">
                    <td className={`px-3 py-0.5 text-left ${o.bWins > o.bLosses ? 'text-green-700' : o.bWins < o.bLosses ? 'text-red-600' : ''}`}>{o.bWins}-{o.bLosses}</td>
                    <td className="px-3 py-0.5 text-center text-slate-700">{o.opponent.first_name} {o.opponent.last_name}</td>
                    <td className={`px-3 py-0.5 text-right ${o.aWins > o.aLosses ? 'text-green-700' : o.aWins < o.aLosses ? 'text-red-600' : ''}`}>{o.aWins}-{o.aLosses}</td>
                  </tr>
                ))}</> : <tr><td colSpan={3} className="px-3 py-2 text-center text-xs text-slate-400">No common opponents on file.</td></tr>} />
              {connection()}
            </tbody>
          </table>
        </div>
      </div>
    )
  }

  return (
    <div>
      <div className="mb-8 grid grid-cols-3 items-start">
        <Search label="Wrestler B" value={wb} onChange={setWb} align="left" gender={gender} />
        <div className="flex items-center justify-center pt-6 text-xl font-bold text-slate-300">vs</div>
        <Search label="Wrestler A" value={wa} onChange={setWa} align="right" gender={gender} />
      </div>
      {loading && <p className="py-10 text-center text-sm text-slate-400">Pulling both files…</p>}
      {err && <p className="border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{err}</p>}
      {!loading && !err && !res && <p className="py-10 text-center text-sm text-slate-400">Pick any two wrestlers we have on file, any era, to put their whole resumes side by side.</p>}
      {table()}
    </div>
  )
}

