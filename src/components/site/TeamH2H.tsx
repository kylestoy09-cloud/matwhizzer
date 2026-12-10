'use client'
// The H2H tool's Teams tab (Kyle 2026-12-07: "can we add to the h2h tool and let people pick teams and play with lineups
// and get predictions"). Pick an away team and a home team: the match card for that dual, projected from this season's
// rosters — the Whizzer Prediction, every bout's head-to-head, and any weight can be changed (anyone on the roster, or
// left open) with the projected score following. Nothing is saved. Mock first (the Aesthetic Tool) until Kyle approves.
import { useEffect, useRef, useState } from 'react'
import { createSupabaseBrowser } from '@/lib/supabase/client'
import { schoolIlikeOr } from '@/lib/saintNames'
import { TeamMatchupCard, type MeetDetail } from '@/components/matchcard/MatchCard'
import type { DualResult, TeamCommon } from '@/lib/teamCommon'
import type { SeasonLineup, LineupSlot, AllStarPool } from '@/lib/historicLineup'
import { NjIcon } from '@/components/site/NjIcon'
import { logoFlipStyle } from '@/lib/logo-direction'

const seasonLbl = (s: number) => (s === 0 ? 'All Star' : `${s - 1}-${String(s).slice(2)}`)   // 0 = the All Star lineup
const RESULTS: [string, number][] = [['Dec', 3], ['MD', 4], ['TF', 5], ['Fall', 6]]

/** H2H Teams across seasons (Kyle 2026-12-10, mock first: "colls 2017 vs colls 2026 … let people see the lineups and pick
 *  what they think"): each season's lineup (a past season's postseason lineup, this season's projected one), weight
 *  against weight — eras with different weights are paired by place on the ladder — and the fan picks each bout's winner
 *  and how; the team score follows (Dec 3, MD 4, TF 5, Fall 6; an open weight is a forfeit, 6). Nothing is saved. */
// All Star (Kyle 2026-12-10): a side whose season is 0 picks its wrestler at each weight from everyone the school ever
// entered there (pa / pb), starting from the best finishes
function Faceoff({ away, home, la: la0, lb: lb0, pa, pb, resultHead = false }: { away: School; home: School; la: SeasonLineup; lb: SeasonLineup; pa?: AllStarPool; pb?: AllStarPool; resultHead?: boolean }) {
  const [la, setLa] = useState(la0), [lb, setLb] = useState(lb0)
  useEffect(() => { setLa(la0) }, [la0])
  useEffect(() => { setLb(lb0) }, [lb0])
  const n = Math.min(la.slots.length, lb.slots.length)
  const at = (l: SeasonLineup, i: number) => l.slots[l.slots.length === n ? i : Math.round((i * (l.slots.length - 1)) / Math.max(1, n - 1))]
  const rows = Array.from({ length: n }, (_, i) => ({ a: at(la, i), b: at(lb, i) }))
  const [pick, setPick] = useState<Record<number, { side: 'a' | 'b'; pts: number }>>({})
  useEffect(() => { setPick({}) }, [la0, lb0])
  // k: "w:<n>" a wrestler at this weight, "s:<n>" a standout from another weight, "" open
  const choose = (side: 'a' | 'b', i: number, k: string) => {
    const pool = side === 'a' ? pa : pb
    const [kind, n] = k.split(':')
    const x = kind === 'w' ? pool?.byWeight[i]?.[Number(n)] : kind === 's' ? pool?.standouts[Number(n)] : undefined
    const set = side === 'a' ? setLa : setLb
    set(l => ({ ...l, slots: l.slots.map((y, j) => (j !== i ? y : x ? { ...x, weight: pool!.ladder[i] } : { weight: pool!.ladder[i], id: null, name: '', record: null, finish: null })) }))
    setPick(p => { const q = { ...p }; delete q[i]; return q })
  }
  const picker = (side: 'a' | 'b', i: number) => {
    const pool = side === 'a' ? pa : pb, l = side === 'a' ? la : lb
    if (!pool) return null
    const list = pool.byWeight[i] ?? [], slot = l.slots[i] as LineupSlot & { season?: number }
    const same = (x: { id: string | null; season: number }) => x.id === slot?.id && x.season === slot?.season
    const wk = list.findIndex(same)
    const cur = wk >= 0 ? `w:${wk}` : ''
    const opt = (x: typeof list[number]) => `${seasonLbl(x.season)} · ${x.name}${x.weight !== pool.ladder[i] ? ` (${x.weight})` : ''}${x.finish ? ` · ${x.finish}` : ''}`
    return (
      <select value={cur} onChange={e => choose(side, i, e.target.value)} className={`mt-0.5 w-full max-w-[16rem] border border-slate-300 bg-white text-[11px] ${side === 'b' ? 'ml-auto block' : ''}`}>
        <option value="">Open</option>
        {/* only the wrestlers at this weight (Kyle 2026-12-10) */}
        {list.map((x, k) => <option key={k} value={`w:${k}`}>{opt(x)}</option>)}
      </select>
    )
  }
  const pts = (side: 'a' | 'b') => rows.reduce((t, r, i) => {
    if (!r.a.id && !r.b.id) return t
    if (!r.a.id || !r.b.id) return t + ((side === 'a' ? !!r.a.id : !!r.b.id) ? 6 : 0)
    return t + (pick[i]?.side === side ? pick[i].pts : 0)
  }, 0)
  const logo = (s: School) => s.logo_url ? <img src={s.logo_url} alt="" className="h-16 w-16 object-contain sm:h-20 sm:w-20" /> : <NjIcon className="h-16 w-10 sm:h-20 sm:w-12" />
  const cell = (x: LineupSlot, side: 'a' | 'b', i: number, other: LineupSlot) => <>{cellBody(x, side, i, other)}{picker(side, i)}</>
  const cellBody = (x: LineupSlot, side: 'a' | 'b', i: number, other: LineupSlot) => {
    if (!x.id) return <span className={`block text-slate-300 ${side === 'b' ? 'text-right' : ''}`}>Open{other.id ? ' · forfeit' : ''}</span>
    const won = pick[i]?.side === side, lost = pick[i] && !won
    return (
      <button onClick={() => other.id && setPick(p => ({ ...p, [i]: { side, pts: p[i]?.pts ?? 3 } }))} disabled={!other.id}
        className={`w-full ${side === 'a' ? 'text-left' : 'text-right'} ${won ? 'font-bold text-slate-900' : lost ? 'text-slate-400' : 'text-slate-800'}`}>
        <span className={won ? 'bg-amber-100 px-1' : ''}>{x.name}</span>
        <span className="block text-[11px] font-normal text-slate-500">{[x.record ? `Postseason ${x.record}` : null, x.finish].filter(Boolean).join(' · ')}</span>
      </button>
    )
  }
  return (
    <div className="mx-auto max-w-3xl border border-slate-200 bg-white">
      {resultHead ? <ResultHead away={away} home={home} la={la.season} lb={lb.season} a={pts('a')} b={pts('b')} /> :
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 bg-slate-900 px-4 py-3 text-white">
        <div className="flex items-center gap-3">{logo(away)}<div><p className="font-bold leading-tight">{away.display_name}</p><p className="text-xs text-slate-300">{seasonLbl(la.season)}</p></div></div>
        <p className="text-center text-4xl font-black tabular-nums">{pts('a')}<span className="mx-2 text-slate-500">–</span>{pts('b')}</p>
        <div className="flex items-center justify-end gap-3 text-right"><div><p className="font-bold leading-tight">{home.display_name}</p><p className="text-xs text-slate-300">{seasonLbl(lb.season)}</p></div>{logo(home)}</div>
      </div>}
      <table className="w-full text-sm">
        <tbody>{rows.map((r, i) => (
          <tr key={i} className="border-b border-slate-100">
            <td className="w-[40%] px-3 py-1.5">{cell(r.a, 'a', i, r.b)}</td>
            <td className="px-2 py-1.5 text-center">
              <span className="block text-xs font-semibold tabular-nums text-slate-500">{r.a.weight === r.b.weight ? r.a.weight : `${r.a.weight} | ${r.b.weight}`}</span>
              {pick[i] && <select value={pick[i].pts} onChange={e => setPick(p => ({ ...p, [i]: { ...p[i], pts: Number(e.target.value) } }))} className="mt-0.5 border border-slate-300 text-[11px]">
                {RESULTS.map(([l, v]) => <option key={l} value={v}>{l}</option>)}
              </select>}
            </td>
            <td className="w-[40%] px-3 py-1.5">{cell(r.b, 'b', i, r.a)}</td>
          </tr>
        ))}</tbody>
      </table>
      <p className="px-3 py-2 text-xs text-slate-500">Tap the wrestler you think wins each weight, then how. Past seasons are the lineups each team entered in that postseason, with that postseason&apos;s record and finish; this season is projected from the roster. An All Star lineup starts with the school's best finishes at each weight (each wrestler once); change anyone with the menu under the name. Nothing is saved.</p>
    </div>
  )
}

/** the faceoff's header as the match result card's (Kyle 2026-12-10, mock first: "the header should have the same header as
 *  the match result card"): a dark bar with the two seasons; logos (facing each other) with names and seasons under; on a
 *  phone the big scores in a two-cell row under them, on a computer beside them */
function ResultHead({ away, home, la, lb, a, b }: { away: School; home: School; la: number; lb: number; a: number; b: number }) {
  const side = (s: School, season: number, pos: 'away' | 'home') => (
    <div className="flex min-w-0 flex-col items-center text-center">
      <div className="mb-1 flex h-14 w-14 shrink-0 items-center justify-center rounded-full sm:h-20 sm:w-20" style={{ backgroundColor: s.logo_url ? s.primary_color ?? '#1e293b' : '#e2e8f0' }}>
        {s.logo_url ? <img src={s.logo_url} alt="" aria-hidden style={logoFlipStyle(s.logo_direction ?? null, pos)} className="h-10 w-10 object-contain sm:h-14 sm:w-14" /> : <NjIcon className="h-10 w-7 sm:h-14 sm:w-9" />}
      </div>
      <span className="block text-sm font-bold leading-tight text-slate-900">{s.display_name}</span>
      <span className="mt-0.5 block text-[11px] font-semibold text-slate-500">{seasonLbl(season)}</span>
    </div>
  )
  const big = (n: number, won: boolean, cls = '') => <p className={`text-5xl font-black leading-none tabular-nums sm:text-7xl ${won ? 'text-slate-900' : 'text-slate-400'} ${cls}`}>{n}</p>
  return (
    <div className="border-b border-black bg-slate-100">
      <p className="bg-slate-900 px-4 py-1.5 text-center text-xs font-semibold uppercase tracking-wide text-white">{seasonLbl(la)} vs {seasonLbl(lb)}</p>
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 px-4 py-5 sm:grid-cols-[auto_minmax(0,1fr)_auto_minmax(0,1fr)_auto] sm:gap-4 sm:px-6 sm:py-4">
        {big(a, a > b, 'hidden sm:block')}
        {side(away, la, 'away')}
        <span className="text-lg font-light text-slate-400">vs</span>
        {side(home, lb, 'home')}
        {big(b, b > a, 'hidden sm:block')}
      </div>
      <div className="grid grid-cols-2 border-t border-black sm:hidden">
        <div className="border-r border-black bg-white py-2 text-center">{big(a, a > b)}</div>
        <div className="bg-white py-2 text-center">{big(b, b > a)}</div>
      </div>
    </div>
  )
}

/** a team's season: this season or one with a lineup on file */
function SeasonPick({ gender, school, value, onChange }: { gender: 'M' | 'F'; school: School | null; value: number | null; onChange: (s: number | null) => void }) {
  const [list, setList] = useState<number[]>([])
  useEffect(() => {
    setList([]); if (!school) return
    fetch(`/api/h2h/lineup?gender=${gender}&school=${school.id}`).then(r => r.json()).then(j => { setList(j.seasons ?? []); if (j.live) onChange(j.live) }).catch(() => {})
  }, [school, gender])   // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <select value={value ?? ''} onChange={e => onChange(e.target.value === '' ? null : Number(e.target.value))} disabled={!school || !list.length} className="mt-1 w-full border border-slate-300 bg-white px-2 py-1.5 text-sm disabled:opacity-50">
      {!list.length && <option value="">Season</option>}
      {/* this season, then All Star, then the past (Kyle 2026-12-10) */}
      {list.slice(0, 1).map(s => <option key={s} value={s}>{seasonLbl(s)} (this season)</option>)}
      {list.length > 1 && <option value={0}>All Star (pick from every season)</option>}
      {list.slice(1).map(s => <option key={s} value={s}>{seasonLbl(s)}</option>)}
    </select>
  )
}

const fmtD = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const RES: Record<string, string> = { W: 'text-green-700', L: 'text-red-600', T: 'text-slate-600' }
function Results({ list }: { list: DualResult[] }) {
  return <div className="space-y-0.5">{list.map((r, i) => (
    <div key={i} className="whitespace-nowrap"><span className={`font-semibold ${RES[r.result ?? ''] ?? 'text-slate-400'}`}>{r.result ?? '–'}</span> <span className="tabular-nums">{r.for ?? '?'}–{r.against ?? '?'}</span> <span className="text-xs text-slate-400">{fmtD(r.date)}</span></div>
  ))}</div>
}

/** Under the card (Kyle 2026-12-07): the schools both teams wrestled, and each one's results; this season, then last */
function CommonOpponents({ seasons, away, home }: { seasons: TeamCommon[]; away: string; home: string }) {
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {seasons.map((c, i) => (
        <section key={c.seasonId} className="border border-slate-200 bg-white">
          <h3 className="border-b border-slate-200 bg-slate-50 px-3 py-2 text-sm font-bold text-slate-800">Common Opponents · {c.label}{i === 0 ? '' : ' (last season)'}</h3>
          {c.meetings.length > 0 && (
            <p className="border-b border-slate-100 px-3 py-2 text-sm">
              <span className="font-semibold text-slate-700">Head to head:</span>{' '}
              {c.meetings.map((m, j) => <span key={j} className="mr-3"><span className={`font-semibold ${RES[m.result ?? ''] ?? ''}`}>{away} {m.result ?? '–'}</span> <span className="tabular-nums">{m.for ?? '?'}–{m.against ?? '?'}</span> <span className="text-xs text-slate-400">{fmtD(m.date)}</span></span>)}
            </p>
          )}
          {!c.rows.length ? <p className="px-3 py-3 text-sm text-slate-400">No common opponents{i === 0 ? ' yet this season' : ''}.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b border-slate-200">{['Opponent', away, home].map((h, j) => <th key={j} className="px-3 py-1 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">{h}</th>)}</tr></thead>
                <tbody>
                  {c.rows.map(r => (
                    <tr key={r.opponentId} className="border-b border-slate-100 align-top last:border-0">
                      <td className="px-3 py-1 font-medium text-slate-800">{r.opponent}</td>
                      <td className="px-3 py-1"><Results list={r.a} /></td>
                      <td className="px-3 py-1"><Results list={r.b} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ))}
    </div>
  )
}

type School = { id: number; display_name: string; logo_url: string | null; primary_color?: string | null; logo_direction?: 'left' | 'right' | null }

function SchoolPick({ label, value, onChange }: { label: string; value: School | null; onChange: (s: School | null) => void }) {
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<School[]>([])
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { setQ(value?.display_name ?? '') }, [value])
  useEffect(() => {
    const t = q.trim()
    if (t.length < 2 || t === value?.display_name) { setHits([]); return }
    const timer = setTimeout(async () => {
      const { data } = await createSupabaseBrowser().from('schools').select('id, display_name, logo_url, primary_color, logo_direction').or(schoolIlikeOr(t)).eq('is_nj', true).order('display_name').limit(8)
      setHits((data ?? []) as School[]); setOpen(true)
    }, 250)
    return () => clearTimeout(timer)
  }, [q, value])
  useEffect(() => {
    if (!open) return
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [open])
  return (
    <div ref={ref} className="relative min-w-0 flex-1">
      <p className="mb-1 text-xs font-medium text-slate-500">{label}</p>
      <div className="flex items-center gap-2 border border-slate-300 bg-white px-2">
        {value?.logo_url && <img src={value.logo_url} alt="" className="h-6 w-6 object-contain" />}
        <input value={q} onChange={e => { setQ(e.target.value); if (value) onChange(null) }} onFocus={() => hits.length && setOpen(true)} placeholder="Search a school…" className="w-full py-2 text-sm outline-none" />
        {value && <button onClick={() => { onChange(null); setQ('') }} className="text-xs text-slate-400 hover:text-slate-700" title="Clear">✕</button>}
      </div>
      {open && hits.length > 0 && (
        <div className="absolute left-0 right-0 top-full z-20 mt-1 border border-slate-200 bg-white shadow-lg">
          {hits.map(s => (
            <button key={s.id} onClick={() => { onChange(s); setOpen(false); setHits([]) }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-slate-50">
              {s.logo_url ? <img src={s.logo_url} alt="" className="h-5 w-5 object-contain" /> : <span className="h-5 w-5" />}
              {s.display_name}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// bySeason (Kyle 2026-12-10, mock first): a season for each team; two teams this season → the match card as before,
// otherwise the Faceoff above
export function TeamH2H({ gender, bySeason = false, resultHead = false }: { gender: 'M' | 'F'; bySeason?: boolean; resultHead?: boolean }) {
  const [away, setAway] = useState<School | null>(null)
  const [home, setHome] = useState<School | null>(null)
  const [sa, setSa] = useState<number | null>(null)
  const [sb, setSb] = useState<number | null>(null)
  const [live, setLive] = useState<number | null>(null)
  const [lines, setLines] = useState<{ key: string; a: SeasonLineup; b: SeasonLineup; pa?: AllStarPool; pb?: AllStarPool } | null>(null)
  useEffect(() => { if (bySeason) fetch(`/api/h2h/lineup?gender=${gender}&school=1`).then(r => r.json()).then(j => setLive(j.live ?? null)).catch(() => {}) }, [bySeason, gender])
  const past = bySeason && live != null && sa != null && sb != null && (sa !== live || sb !== live)
  const lkey = away && home && sa != null && sb != null ? `${away.id}-${sa}-${home.id}-${sb}` : ''
  useEffect(() => {
    if (!past || !away || !home || sa == null || sb == null) return
    let off = false
    setErr(null)
    // season 0 = All Star: the pool, and its starting lineup (the best finishes, each wrestler once)
    const get = (sch: number, s: number): Promise<{ l: SeasonLineup; pool?: AllStarPool }> => s === 0
      ? fetch(`/api/h2h/lineup?gender=${gender}&school=${sch}&allstar=1`).then(r => r.json()).then(j => {
          if (j.error) throw new Error(j.error)
          const pool = j.pool as AllStarPool
          return { pool, l: { season: 0, ladder: pool.ladder, source: 'postseason' as const, slots: pool.ladder.map((w, i) => { const x = pool.byWeight[i]?.[pool.starting[i]]; return x ? { ...x, weight: w } : { weight: w, id: null, name: '', record: null, finish: null } }) } }
        })
      : fetch(`/api/h2h/lineup?gender=${gender}&school=${sch}&season=${s}`).then(r => r.json()).then(j => { if (j.error) throw new Error(j.error); return { l: j.lineup as SeasonLineup } })
    Promise.all([get(away.id, sa), get(home.id, sb)]).then(([a, b]) => { if (!off) setLines({ key: `${away.id}-${sa}-${home.id}-${sb}`, a: a.l, b: b.l, pa: a.pool, pb: b.pool }) }).catch(e => { if (!off) setErr(String(e instanceof Error ? e.message : e)) })
    return () => { off = true }
  }, [past, away, home, sa, sb, gender])
  const [card, setCard] = useState<{ key: string; detail: MeetDetail; common: TeamCommon[] } | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const key = away && home ? `${away.id}-${home.id}` : ''
  useEffect(() => {
    if (!away || !home || past) return
    if (away.id === home.id) { setErr('Pick two different teams'); return }
    let off = false
    setErr(null)
    fetch(`/api/h2h/teams?gender=${gender}&away=${away.id}&home=${home.id}`).then(r => r.json())
      .then(j => { if (off) return; if (j.error) setErr(j.error); else setCard({ key: `${away.id}-${home.id}`, detail: j.card, common: j.common ?? [] }) })
      .catch(e => { if (!off) setErr(String(e)) })
    return () => { off = true }
  }, [away, home, gender, past])
  return (
    <div className="space-y-4">
      <div className="mx-auto flex max-w-3xl items-end gap-2">
        <div className="min-w-0 flex-1"><SchoolPick label="Away" value={away} onChange={setAway} />{bySeason && <SeasonPick gender={gender} school={away} value={sa} onChange={setSa} />}</div>
        <button onClick={() => { setAway(home); setHome(away); setSa(sb); setSb(sa) }} disabled={!away && !home} className={`${bySeason ? 'mb-10' : 'mb-1'} border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-40`} title="Swap home and away">⇄</button>
        <div className="min-w-0 flex-1"><SchoolPick label="Home" value={home} onChange={setHome} />{bySeason && <SeasonPick gender={gender} school={home} value={sb} onChange={setSb} />}</div>
      </div>
      <p className="mx-auto max-w-3xl text-xs text-slate-500">
        {past ? 'Pick who you think wins each weight, and how. The score adds up as you go. Nothing is saved.' : <>Each team&apos;s lineup is projected from its roster. Change any weight to try your own lineup — the Whizzer Prediction updates as you go. Nothing is saved.</>}
      </p>
      {err && <p className="text-center text-sm text-red-600">{err}</p>}
      {past ? (lines?.key === lkey ? <Faceoff away={away!} home={home!} la={lines.a} lb={lines.b} pa={lines.pa} pb={lines.pb} resultHead={resultHead} /> : !err && <p className="py-8 text-center text-sm text-slate-500">Pulling the lineups…</p>)
        : !key ? <p className="py-8 text-center text-sm text-slate-400">Pick two teams to see the dual.</p>
        : card?.key !== key ? (!err && <p className="py-8 text-center text-sm text-slate-500">Building the dual…</p>)
        : <><TeamMatchupCard key={key} detail={card.detail} /><CommonOpponents seasons={card.common} away={away!.display_name} home={home!.display_name} /></>}
    </div>
  )
}
