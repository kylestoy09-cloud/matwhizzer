'use client'
// The public rankings lists (Kyle 2026-12-06), read from /api/rankings/insight (src/lib/publicRankings.ts):
//   PreseasonLists — the 7 categories of the 7 Things preseason edition, each with its sub tabs:
//     Conferences / Counties / Districts: Overall + each weight; top 7; a row opens to last season's district champs,
//       region placers, State qualifiers and State podium, and the top 3 wrestlers
//     Teams: State, the sections, Groups 1–5; Individuals: State + the sections, P4P + each weight (week 1, the
//       preseason edition, once it's published)
//     Classes: Fr / So / Jr / Sr × State / each section, P4P + each weight; a freshman opens to his best 2026 result
//     Off-Season: P4P + each weight; a row opens to the best off-season finish
//   SeasonLists — each published week: Team (State + the sections) and Individual (State, sections, regions,
//     districts; P4P + each weight), with a week picker to go back to any earlier week.
// Used on the home page's 7 Things card and Insight → Rankings. No WRR shown.
import Link from 'next/link'
import { useEffect, useState, type CSSProperties } from 'react'
import type { Line, Week } from '@/lib/publicRankings'
import type { CardFinish, PreseasonCard } from '@/lib/preseasonCard'

export const RANK_RED = '#d4192a', RANK_NAVY = '#0c1729'
type Meta = { weeks: Week[]; preseason: { id: number; date: string; published: boolean } | null
  lists: { team: string[]; individual: Record<'State' | 'Section' | 'Region' | 'District', string[]>; weights: number[]; preseasonTeams: string[] } }

const cache = new Map<string, Promise<unknown>>()
function get<T>(url: string): Promise<T> {
  if (!cache.has(url)) cache.set(url, fetch(url).then(r => r.json()).catch(e => { cache.delete(url); throw e }))
  return cache.get(url) as Promise<T>
}
export function useRankMeta(gender: 'M' | 'F') {
  const [meta, setMeta] = useState<Meta | null>(null)
  useEffect(() => { get<Meta>(`/api/rankings/insight?gender=${gender}&mode=meta`).then(setMeta).catch(() => {}) }, [gender])
  return meta
}
/** a list from the API, keyed by its URL (Loading until that URL's answer is in) */
function useLines(url: string | null) {
  const [res, setRes] = useState<{ url: string; lines: Line[] | null; pending?: boolean; error?: string } | null>(null)
  useEffect(() => {
    if (!url) return
    let live = true
    get<{ lines?: Line[] | null; pending?: boolean; error?: string }>(url).then(d => { if (live) setRes({ url, lines: d.lines ?? null, pending: d.pending, error: d.error }) })
      .catch(() => { if (live) setRes({ url, lines: null, error: 'Could not load' }) })
    return () => { live = false }
  }, [url])
  return res?.url === url ? res : null
}

export function Tabs({ items, active, onPick, small }: { items: { key: string; label: string }[]; active: string; onPick: (k: string) => void; small?: boolean }) {
  return (
    <div className="flex gap-1 overflow-x-auto pb-1">
      {items.map(t => (
        <button key={t.key} onClick={() => onPick(t.key)}
          className={`shrink-0 border ${small ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'} font-semibold ${t.key === active ? 'text-white' : 'border-slate-300 text-slate-600 hover:bg-slate-50'}`}
          style={t.key === active ? { background: RANK_NAVY, borderColor: RANK_NAVY } : undefined}>{t.label}</button>
      ))}
    </div>
  )
}

/** numbered rows; a row with counts, a top 3 or a note opens */
// card (the mock, Kyle 2026-12-10): every ranked wrestler opens to his preseason card (WrestlerCard)
export function RankLines({ res, mobile, numberStyle, empty, card, gender }: { res: ReturnType<typeof useLines>; mobile?: boolean; numberStyle?: CSSProperties; empty?: string; card?: boolean; gender?: 'M' | 'F' }) {
  const [open, setOpen] = useState<string | null>(null)
  const pad = mobile ? 'px-4' : 'px-6'
  if (!res) return <p className={`${pad} py-6 text-sm text-slate-400`}>Loading…</p>
  if (res.error) return <p className={`${pad} py-6 text-sm text-red-600`}>{res.error}</p>
  if (res.pending || !res.lines) return <p className={`${pad} py-6 text-sm text-slate-500`}>{empty ?? 'Not published yet.'}</p>
  if (!res.lines.length) return <p className={`${pad} py-6 text-sm text-slate-400`}>Nothing on this list yet.</p>
  return (
    <ol className="divide-y divide-slate-100">
      {res.lines.map((l, i) => {
        const wid = card && gender && l.href?.startsWith('/wrestler/') ? l.key : null
        const isOpen = open === l.key, has = !!(l.post || l.top?.length || l.note || wid)
        return (
          <li key={l.key} className={`flex ${mobile ? 'gap-3 px-4 py-3' : 'gap-4 px-6 py-3'}`}>
            <span style={{ background: RANK_RED, ...numberStyle }} className={`mt-0.5 flex ${mobile ? 'h-7 w-7 text-sm' : 'h-8 w-8 text-base'} shrink-0 items-center justify-center text-white`}>{i + 1}</span>
            <div className="min-w-0 flex-1">
              <p className={`${mobile ? 'text-sm' : 'text-base'} font-bold leading-snug text-slate-900`}>{l.href ? <Link prefetch={false} href={l.href} className="hover:underline">{l.title}</Link> : l.title}</p>
              {l.sub && <p className="text-xs text-slate-500">{l.sub}</p>}
              {has && <>
                {isOpen && (
                  <div className="mt-2 space-y-2 border-l-2 pl-3" style={{ borderColor: RANK_RED }}>
                    {l.post && <div className="grid grid-cols-4 gap-1 text-center">{([['District champs', l.post.district_champs], ['Region placers', l.post.region_placers], ['State qualifiers', l.post.state_qualifiers], ['State podium', l.post.state_podium]] as const).map(([lab, n]) => <div key={lab} className="bg-slate-50 py-1"><p className="text-lg font-black tabular-nums text-slate-900">{n}</p><p className="text-[10px] uppercase tracking-wide text-slate-500">{lab}</p></div>)}</div>}
                    {!!l.top?.length && <ol className="text-sm">{l.top.map((w, j) => <li key={j} className="flex gap-2"><span className="w-4 text-slate-400">{j + 1}.</span><span className="font-semibold text-slate-800">{w.name}</span><span className="text-slate-500">{w.school}{w.weight ? ` · ${w.weight}` : ''}</span></li>)}</ol>}
                    {l.note && !wid && <p className="text-sm text-slate-700"><span className="font-semibold">{l.note.label}:</span> {l.note.text}</p>}
                    {wid && <WrestlerCard gender={gender!} id={wid} />}
                  </div>
                )}
                <button onClick={() => setOpen(isOpen ? null : l.key)} className="mt-1 text-xs font-semibold" style={{ color: RANK_RED }}>{isOpen ? '▲ Less' : '▼ More'}</button>
              </>}
            </div>
          </li>
        )
      })}
    </ol>
  )
}

/** a ranked wrestler's preseason card (Kyle 2026-12-10): upperclassmen — last season's record, last loss and where,
 *  District / Region / State (place or the round he went out in), two best off-season finishes; freshmen — two best middle
 *  school finishes and two best off-season finishes since. One fact to a line (phones). src/lib/preseasonCard.ts */
function WrestlerCard({ gender, id }: { gender: 'M' | 'F'; id: string }) {
  const [card, setCard] = useState<PreseasonCard | null | 'error' | undefined>(undefined)
  useEffect(() => { get<{ card?: PreseasonCard | null; error?: string }>(`/api/rankings/preseason-card?g=${gender}&id=${id}`).then(d => setCard(d.error ? 'error' : d.card ?? null)).catch(() => setCard('error')) }, [gender, id])
  if (card === undefined) return <p className="text-xs text-slate-400">Loading…</p>
  if (card === 'error' || card === null) return <p className="text-xs text-slate-500">Couldn&apos;t load this wrestler&apos;s card.</p>
  const head = (t: string) => <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{t}</p>
  const finishes = (l: CardFinish[], none: string) => l.length ? l.map((f, i) => (
    <div key={i} className="text-sm leading-snug">
      <p className="font-semibold text-slate-800">{f.place} · {f.event}</p>
      <p className="text-xs text-slate-500">{[f.division, f.when, f.weight].filter(Boolean).join(' · ')}</p>
    </div>
  )) : <p className="text-sm text-slate-400">{none}</p>
  if (card.kind === 'fr') return (
    <div className="space-y-2">
      <div className="space-y-1">{head('Middle School Highlights')}{finishes(card.ms, 'None on file')}</div>
      <div className="space-y-1">{head(`${card.offYear} Off-Season`)}{finishes(card.offseason, 'None on file')}</div>
    </div>
  )
  return (
    <div className="space-y-2">
      <div className="space-y-0.5">
        {head(`Last season · ${card.season}`)}
        <p className="text-sm text-slate-800">Record <b className="tabular-nums">{card.record ?? 'n/a'}</b></p>
      </div>
      <div className="space-y-0.5">
        {head(`Last match · ${card.season} NJSIAA`)}
        {card.lastMatch ? <>
          <p className="text-sm text-slate-800">{card.lastMatch.where}</p>
          <p className="text-xs text-slate-500">{card.lastMatch.won ? 'Won' : 'Lost'} {card.lastMatch.result} {card.lastMatch.won ? 'over' : 'to'} {card.lastMatch.vs}</p>
        </> : <p className="text-sm text-slate-800">No NJSIAA postseason</p>}
      </div>
      <div className="space-y-0.5">
        {head('Postseason')}
        {card.post.map(p => <p key={p.level} className="text-sm text-slate-800"><span className="inline-block w-16 text-xs font-semibold text-slate-500">{p.level}</span>{p.text}</p>)}
      </div>
      <div className="space-y-1">{head(`${card.offYear} Off-Season`)}{finishes(card.offseason, 'None on file')}</div>
    </div>
  )
}

type Main = 'conference' | 'county' | 'district' | 'region' | 'teams' | 'individuals' | 'classes' | 'offseason'
const LAST: { key: Main; label: string }[] = [{ key: 'teams', label: 'Teams' }, { key: 'individuals', label: 'Individuals' }, { key: 'classes', label: 'Classes' }, { key: 'offseason', label: 'Off-Season' }]
// boys: Conferences, Counties, Districts …; girls (Kyle 2026-12-07): Counties, Districts, Regions … (no girls conferences)
const MAINS: Record<'M' | 'F', { key: Main; label: string }[]> = {
  M: [{ key: 'conference', label: 'Conferences' }, { key: 'county', label: 'Counties' }, { key: 'district', label: 'Districts' }, ...LAST],
  F: [{ key: 'county', label: 'Counties' }, { key: 'district', label: 'Districts' }, { key: 'region', label: 'Regions' }, ...LAST],
}
const GRADES: [string, string][] = [['Fr', 'Freshmen'], ['So', 'Sophomores'], ['Jr', 'Juniors'], ['Sr', 'Seniors']]
const wl = (w: number, overall?: boolean) => (w === 0 ? (overall ? 'Overall' : 'P4P') : String(w))

/** the preseason edition's 7 categories */
export function PreseasonLists({ gender, mobile, numberStyle, card }: { gender: 'M' | 'F'; mobile?: boolean; numberStyle?: CSSProperties; card?: boolean }) {
  const meta = useRankMeta(gender)
  const [main, setMain] = useState<Main>(MAINS[gender][0].key)
  const [wt, setWt] = useState(0)
  const [list, setList] = useState('')
  const [scope, setScope] = useState('State')
  const pick = (m: Main) => { setMain(m); setWt(0); setList(m === 'teams' || m === 'individuals' ? 'State' : m === 'classes' ? 'Fr' : '') }
  const group = main === 'conference' || main === 'county' || main === 'district' || main === 'region'
  // the list request doesn't wait for the lists of tabs (2026-12-06: two requests back to back made it slow)
  const url = `/api/rankings/insight?gender=${gender}&mode=preseason&main=${main}&wt=${main === 'teams' ? 0 : wt}&list=${encodeURIComponent(list)}&scope=${encodeURIComponent(scope)}`
  const res = useLines(url)
  const weights = meta?.lists.weights ?? []
  return (
    <div>
      <div className={`space-y-1.5 border-b border-slate-200 ${mobile ? 'px-3 py-3' : 'px-6 py-4'}`}>
        <Tabs items={MAINS[gender]} active={main} onPick={k => pick(k as Main)} />
        {main === 'teams' && <Tabs small items={(meta?.lists.preseasonTeams ?? []).map(l => ({ key: l, label: l }))} active={list} onPick={setList} />}
        {main === 'individuals' && <Tabs small items={['State', ...(meta?.lists.individual.Section ?? [])].map(l => ({ key: l, label: l }))} active={list} onPick={setList} />}
        {main === 'classes' && <Tabs small items={GRADES.map(([k, l]) => ({ key: k, label: l }))} active={list} onPick={setList} />}
        {main === 'classes' && <Tabs small items={['State', ...(meta?.lists.individual.Section ?? [])].map(l => ({ key: l, label: l }))} active={scope} onPick={setScope} />}
        {main !== 'teams' && <Tabs small items={weights.map(w => ({ key: String(w), label: wl(w, group) }))} active={String(wt)} onPick={k => setWt(Number(k))} />}
      </div>
      <RankLines key={url ?? ''} res={res} mobile={mobile} numberStyle={numberStyle} card={card} gender={gender} empty={meta?.preseason ? `Out ${new Date(`${meta.preseason.date}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' })} — the preseason edition publishes Monday at 8 AM.` : undefined} />
    </div>
  )
}

/** where a link opens the weekly rankings (a profile's News lines, Kyle 2026-12-09) */
export type SeasonPick = { week: number | null; level: 'State' | 'Section' | 'Region' | 'District'; list: string; wt: number; kind?: 'team' | 'individual' }
/** the weekly rankings, any published week */
export function SeasonLists({ gender, numberStyle, initial, card }: { gender: 'M' | 'F'; numberStyle?: CSSProperties; initial?: SeasonPick | null; card?: boolean }) {
  const meta = useRankMeta(gender)
  const [weekPick, setWeek] = useState<number | null>(initial?.week ?? null)
  const [kind, setKind] = useState<'team' | 'individual'>(initial?.kind ?? 'individual')
  const [level, setLevel] = useState<'State' | 'Section' | 'Region' | 'District'>(initial?.level ?? 'State')
  const [listPick, setList] = useState(initial?.list ?? 'State')
  const [wt, setWt] = useState(initial?.wt ?? 0)
  const weeks = meta?.weeks ?? []
  const week = (weekPick != null && weeks.some(w => w.id === weekPick) ? weekPick : null) ?? weeks[weeks.length - 1]?.id ?? null
  const levelLists = meta ? meta.lists.individual[level] : []
  const list = kind === 'team' ? (meta?.lists.team.includes(listPick) ? listPick : 'State') : levelLists.includes(listPick) ? listPick : levelLists[0] ?? 'State'
  const url = meta && week ? `/api/rankings/insight?gender=${gender}&mode=season&week=${week}&kind=${kind}&list=${encodeURIComponent(list)}&wt=${kind === 'team' ? 0 : wt}` : null
  const res = useLines(url)
  const fmt = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
  if (meta && !weeks.length) return <p className="px-6 py-8 text-sm text-slate-500">The first rankings publish Monday at 8 AM.</p>
  return (
    <div>
      <div className="space-y-1.5 border-b border-slate-200 px-6 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <select value={week ?? ''} onChange={e => setWeek(Number(e.target.value))} className="border border-slate-300 px-2 py-1 text-xs font-semibold">
            {weeks.map(w => <option key={w.id} value={w.id}>Week {w.week_number}{w.week_number === 1 ? ' (preseason)' : ''} · {fmt(w.week_date)}</option>)}
          </select>
          <Tabs items={[{ key: 'team', label: 'Team' }, { key: 'individual', label: 'Individual' }]} active={kind} onPick={k => setKind(k as 'team' | 'individual')} />
        </div>
        {kind === 'team'
          ? <Tabs small items={(meta?.lists.team ?? []).map(l => ({ key: l, label: l }))} active={list} onPick={setList} />
          : <>
              <Tabs small items={(['State', 'Section', 'Region', 'District'] as const).filter(l => (meta?.lists.individual[l] ?? []).length).map(l => ({ key: l, label: l }))} active={level} onPick={k => { setLevel(k as typeof level); setList(meta?.lists.individual[k as typeof level][0] ?? 'State') }} />
              {level !== 'State' && <Tabs small items={levelLists.map(l => ({ key: l, label: level === 'Section' ? l : l.split(' ')[1] }))} active={list} onPick={setList} />}
              <Tabs small items={(meta?.lists.weights ?? []).map(w => ({ key: String(w), label: wl(w) }))} active={String(wt)} onPick={k => setWt(Number(k))} />
            </>}
      </div>
      <RankLines key={url ?? ''} res={res} numberStyle={numberStyle} card={card} gender={gender} />
    </div>
  )
}
