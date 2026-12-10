'use client'

import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Pick } from '@/lib/sevenThingsShared'
import type {
  SnapshotPayload, SectionData, SectionScope,
  StreakRow, SnappedStreakRow, RatedMatchRow, UpsetByGapRow,
  TeamRankEntry, TeamUpsetRow, FinalBoutRow, DualRatingRow,
  SpeedRecord, TeamStoppageRow, TeamBonusPctRow,
  TeamScoreRow, TeamMarginRow, FirstWinRow, DualMatTimeRow,
  TournamentsData, TournamentBiggestUpset, TeamSeasonHighRow, SeasonHighsBundle,
} from '@/lib/snapshot/types'
// eslint-disable-next-line @typescript-eslint/no-unused-vars
import { SECTION_SCOPE_NAMES } from '@/lib/snapshot/types'
import { RATING_SHORT } from '@/lib/rating'
import { EndOfSeasonPanel } from './EndOfSeasonPanel'
import { DualPredictionsClient } from '../hammer-scores/config/DualPredictionsClient'

// ── Utils ─────────────────────────────────────────────────────────────────────

function fmtTime(sec: number): string {
  const m = Math.floor(sec / 60), s = sec % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

function pct(v: number): string {
  return `${Math.round(v * 100)}%`
}

// ── Pick mode (7 Things Hub, Kyle 2026-12-07: "add checkboxes next to every single line of the snap shot report") ──
// In the hub's Daily Report tab every row (and every one-line card) gets a checkbox. A checked row is kept as its table's
// title, the table's column headers and the row's cells as shown, so the report can print them as they read here.

// seen: every line on the Snap Shot reports its id, so the Daily Report can list checked lines no longer on it (Kyle 2026-12-08)
// saved: what a checked line held when it was saved — a line showing something else takes the new text (Kyle 2026-12-08:
// a rebuilt Snap Shot never reached the report or the Preview)
// weekly / toggleWeekly: the second box on each line, for that week's This Week's Report (Kyle 2026-12-08); update: a
// checked line's new text, its boxes left as they are
type PickApi = { picked: Set<string>; toggle: (p: Pick, on: boolean) => void; seen?: (id: string) => void; saved?: (id: string) => Pick | undefined; weekly?: Set<string>; toggleWeekly?: (p: Pick, on: boolean) => void; update?: (p: Pick) => void }
const PickCtx = createContext<PickApi | null>(null)
const PanelCtx = createContext<{ title: string } | null>(null)
const HeadCtx = createContext<string[]>([])
/** the day and side on view — My Top Duals saves Kyle's order under them */
const DayCtx = createContext<{ gender: 'M' | 'F'; date: string } | null>(null)

/** where a panel sits on the page (the report keeps the Snap Shot's order) */
function panelOrder(el: Element | null): number {
  const panel = el?.closest('[data-snap-panel]')
  return panel ? [...document.querySelectorAll('[data-snap-panel]')].indexOf(panel) : 999
}
const cellText = (el: Element) => (el as HTMLElement).innerText.replace(/\s+/g, ' ').trim()

/** a checkbox for one line: its id comes from what the line shows, read after it renders */
// key: a line that moves (My Top Duals' ▲▼) keeps its id by this instead of what it shows, and a checked one takes its
// new rank into the report (Kyle 2026-12-08: a reordered dual was checked twice and showed twice)
function usePickLine(read: (el: HTMLElement) => { headers: string[]; cells: string[] } | null, key?: string) {
  const api = useContext(PickCtx), panel = useContext(PanelCtx)
  const ref = useRef<HTMLElement | null>(null)
  const [line, setLine] = useState<{ id: string; headers: string[]; cells: string[] } | null>(null)
  useLayoutEffect(() => {
    if (!api || !panel || !ref.current) return
    const r = read(ref.current)
    if (!r) return
    const id = key ? `${panel.title}|${key}` : `${panel.title}|${r.cells.join('|')}`
    const moved = !!line && line.id === id && line.cells.join('|') !== r.cells.join('|')
    if (id !== line?.id || moved) setLine({ id, ...r })
    const pick = { id, panel: panel.title, order: panelOrder(ref.current), headers: r.headers, cells: r.cells }
    api.seen?.(id)
    // a checked line whose saved text differs from what it shows now (results changed, the day rebuilt, columns moved)
    const kept = api.picked.has(id) || !!api.weekly?.has(id)
    const was = kept ? api.saved?.(id) : undefined
    if (was ? was.cells.join('|') !== r.cells.join('|') || was.headers.join('|') !== r.headers.join('|') : moved && kept) (api.update ?? (q => api.toggle(q, true)))(pick)
    // a line checked before lines had fixed ids (2026-12-08) is saved under what it showed: take it over to the fixed id
    const legacy = `${panel.title}|${r.cells.join('|')}`
    if (key && legacy !== id && api.picked.has(legacy) && !api.picked.has(id)) { api.toggle({ ...pick, id: legacy }, false); api.toggle(pick, true) }
  })
  if (!api || !panel) return { ref, box: null }
  const on = !!line && api.picked.has(line.id)
  const pickNow = () => ({ id: line!.id, panel: panel.title, order: panelOrder(ref.current), headers: line!.headers, cells: line!.cells })
  const daily = (
    <input type="checkbox" checked={on} disabled={!line} title="Add this line to the Daily Report"
      onChange={e => line && api.toggle(pickNow(), e.target.checked)}
      className="h-4 w-4 cursor-pointer accent-blue-600" />
  )
  const box = api.toggleWeekly ? (
    <span className="inline-flex items-center gap-1">
      {daily}
      <input type="checkbox" checked={!!line && !!api.weekly?.has(line.id)} disabled={!line} title="Add this line to this week's Weekly Report"
        onChange={e => line && api.toggleWeekly!(pickNow(), e.target.checked)}
        className="h-4 w-4 cursor-pointer accent-amber-500" />
    </span>
  ) : daily
  return { ref, box }
}

// ── Base table ────────────────────────────────────────────────────────────────

/** lead: a first column of controls (My Top Duals' ▲▼) — no heading, and never read into the report */
function Table({ headers, children, lead }: { headers: string[]; children: React.ReactNode; lead?: boolean }) {
  const pickApi = useContext(PickCtx)
  const picking = !!pickApi, weeklyCols = !!pickApi?.toggleWeekly
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200">
            {picking && <th className="w-6 px-1 py-1 text-[9px] font-semibold text-slate-400" title="D = the Daily Report · W = this week's Weekly Report">{weeklyCols ? 'D W' : ''}</th>}
            {lead && <th className="w-10 px-1 py-1" />}
            {headers.map((h, i) => (
              <th key={i} className="px-3 py-1 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">{h}</th>
            ))}
          </tr>
        </thead>
        <HeadCtx.Provider value={headers}><tbody>{children}</tbody></HeadCtx.Provider>
      </table>
    </div>
  )
}

function TR({ children, pickKey }: { children: React.ReactNode; pickKey?: string }) {
  const headers = useContext(HeadCtx)
  const { ref, box } = usePickLine(el => ({ headers, cells: [...el.querySelectorAll('td:not([data-skip])')].map(cellText) }), pickKey)
  return (
    <tr ref={ref as React.RefObject<HTMLTableRowElement>} className="border-b border-slate-100 hover:bg-slate-50">
      {box && <td data-skip className="w-6 px-1 py-1 align-middle">{box}</td>}
      {children}
    </tr>
  )
}

/** a one-line card (label over value, side by side): its labels are the headers, its values the cells */
function PickCard({ children }: { children: React.ReactNode }) {
  const { ref, box } = usePickLine(el => {
    const parts = [...(el.querySelector('[data-card]')?.children ?? [])]
    if (!parts.length) return null
    const headers = parts.map(d => cellText(d.querySelector('span') ?? d).replace(/\s+/g, ' '))
    const cells = parts.map((d, i) => cellText(d).slice(headers[i].length).trim())
    return { headers, cells }
  })
  if (!box) return <>{children}</>
  return (
    <div ref={ref as React.RefObject<HTMLDivElement>} className="flex items-start gap-2">
      <div className="pt-1">{box}</div>
      <div data-card-wrap className="min-w-0 flex-1">{children}</div>
    </div>
  )
}

function TD({ children, mono }: { children: React.ReactNode; mono?: boolean }) {
  return <td className={`px-3 py-1 ${mono ? 'font-mono text-xs' : 'text-sm'} text-slate-800 whitespace-nowrap`}>{children ?? '—'}</td>
}

function Empty({ msg }: { msg?: string }) {
  return <p className="text-xs text-slate-400 py-1">{msg ?? 'None today'}</p>
}

// ── Panel with optional Today / Season toggle ─────────────────────────────────

function Panel({
  title, children, badge, seasonContent,
}: {
  title: string
  children: React.ReactNode
  badge?: string
  seasonContent?: React.ReactNode
}) {
  const [view, setView] = useState<'today' | 'season'>('today')
  return (
    <PanelCtx.Provider value={{ title: view === 'season' ? `${title} (Season Best)` : title }}>
    <div data-snap-panel className="bg-white border border-slate-200 rounded-lg overflow-hidden mb-4">
      <div className="px-4 py-2 border-b border-slate-200 flex items-center gap-2">
        <h3 className="font-semibold text-slate-700 text-sm">{title}</h3>
        {badge && (
          <span className="text-[10px] bg-slate-100 text-slate-500 px-2 py-0.5 rounded-full font-medium">{badge}</span>
        )}
        {seasonContent != null && (
          <div className="ml-auto flex rounded overflow-hidden border border-slate-200 text-xs">
            <button
              onClick={() => setView('today')}
              className={`px-2 py-0.5 transition-colors ${view === 'today' ? 'bg-blue-600 text-white' : 'text-slate-500 hover:bg-slate-50'}`}
            >Today</button>
            <button
              onClick={() => setView('season')}
              className={`px-2 py-0.5 transition-colors ${view === 'season' ? 'bg-blue-600 text-white' : 'text-slate-500 hover:bg-slate-50'}`}
            >Season</button>
          </div>
        )}
      </div>
      <div className="p-3">
        {seasonContent == null || view === 'today' ? children : seasonContent}
      </div>
    </div>
    </PanelCtx.Provider>
  )
}

// ── Season high display helpers ───────────────────────────────────────────────

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ScalarHigh = { value: number; context: Record<string, any>; set_on: string }

function ScalarHighCard({ stat, fmt }: { stat: ScalarHigh | undefined; fmt?: (v: number) => string }) {
  if (!stat) return <Empty msg="No season high yet" />
  const display = fmt ? fmt(stat.value) : String(stat.value)
  return (<PickCard>
    <div data-card className="text-sm text-slate-700 flex flex-wrap gap-4 py-1">
      <div><span className="text-slate-400 text-xs block">Season Best</span><span className="font-mono font-bold text-lg">{display}</span></div>
      {stat.context.wrestler  && <div><span className="text-slate-400 text-xs block">Wrestler</span>{stat.context.wrestler as string}</div>}
      {stat.context.school    && <div><span className="text-slate-400 text-xs block">School</span>{stat.context.school as string}</div>}
      {stat.context.school1   && <div><span className="text-slate-400 text-xs block">School 1</span>{stat.context.school1 as string}</div>}
      {stat.context.school2   && <div><span className="text-slate-400 text-xs block">School 2</span>{stat.context.school2 as string}</div>}
      {stat.context.winner    && <div><span className="text-slate-400 text-xs block">Winner</span>{stat.context.winner as string}</div>}
      {stat.context.loser     && <div><span className="text-slate-400 text-xs block">Loser</span>{stat.context.loser as string}</div>}
      <div><span className="text-slate-400 text-xs block">Date</span><span className="font-mono text-xs">{stat.set_on}</span></div>
    </div>
  </PickCard>)
}

function TeamHighStoppageTable({ rows }: { rows: TeamSeasonHighRow[] }) {
  if (rows.length === 0) return <Empty msg="No season high yet" />
  return (
    <Table headers={['School', 'Count', 'Avg Time', 'Date']}>
      {rows.map(r => (
        <TR key={r.school_id} pickKey={String(r.school_id)}>
          <TD>{r.school_name}</TD>
          <TD mono>{r.best_value}</TD>
          <TD mono>{r.avg_time_sec != null ? fmtTime(r.avg_time_sec) : '—'}</TD>
          <TD mono>{r.best_on}</TD>
        </TR>
      ))}
    </Table>
  )
}

function TeamHighBonusPctTable({ rows }: { rows: TeamSeasonHighRow[] }) {
  if (rows.length === 0) return <Empty msg="No season high yet" />
  return (
    <Table headers={['School', 'Bonus%', 'Bonus', 'Bouts', 'Pins', 'Techs', 'Date']}>
      {rows.map(r => (
        <TR key={r.school_id} pickKey={String(r.school_id)}>
          <TD>{r.school_name}</TD>
          <TD mono>{pct(r.best_value)}</TD>
          <TD mono>{r.bonus_wins ?? '—'}</TD>
          <TD mono>{r.total_bouts ?? '—'}</TD>
          <TD mono>{r.pins ?? '—'}</TD>
          <TD mono>{r.techs ?? '—'}</TD>
          <TD mono>{r.best_on}</TD>
        </TR>
      ))}
    </Table>
  )
}

// ── Streaks ───────────────────────────────────────────────────────────────────

function StreakTable({ rows, label }: { rows: StreakRow[]; label: string }) {
  if (rows.length === 0) return <Empty msg={`No active ${label} streaks`} />
  return (
    <Table headers={['Wrestler', 'School', 'Streak', 'Season Hi']}>
      {rows.map(r => (
        <TR key={r.wrestler_id} pickKey={r.wrestler_id}>
          <TD>{r.wrestler_name}</TD>
          <TD>{r.school_name}</TD>
          <TD mono>{r.streak_len}</TD>
          <TD mono>{r.season_high}</TD>
        </TR>
      ))}
    </Table>
  )
}

function SnappedTable({ rows, label }: { rows: SnappedStreakRow[]; label: string }) {
  if (rows.length === 0) return <Empty msg={`No ${label} streaks snapped today`} />
  return (
    <Table headers={['Wrestler', 'School', 'Was', 'Ended By']}>
      {rows.map(r => (
        <TR key={r.wrestler_id} pickKey={r.wrestler_id}>
          <TD>{r.wrestler_name}</TD>
          <TD>{r.school_name}</TD>
          <TD mono>{r.streak_was}</TD>
          <TD>{r.result_type}</TD>
        </TR>
      ))}
    </Table>
  )
}

// ── Rated matches ─────────────────────────────────────────────────────────────

function RatedMatchTable({ rows }: { rows: RatedMatchRow[] }) {
  if (rows.length === 0) return <Empty />
  return (
    <Table headers={['Wt', 'Winner', 'School', 'Loser', 'School', `W ${RATING_SHORT}`, `L ${RATING_SHORT}`, 'Combined', 'Result']}>
      {rows.map((r, i) => (
        <TR key={i} pickKey={`${r.winner_id}-${r.loser_id}`}>
          <TD mono>{r.weight_class}</TD>
          <TD>{r.winner_name}</TD>
          <TD>{r.winner_school}</TD>
          <TD>{r.loser_name}</TD>
          <TD>{r.loser_school}</TD>
          <TD mono>{r.winner_hammer.toFixed(1)}</TD>
          <TD mono>{r.loser_hammer.toFixed(1)}</TD>
          <TD mono>{r.combined.toFixed(1)}</TD>
          <TD>{r.result_type}</TD>
        </TR>
      ))}
    </Table>
  )
}

function UpsetByGapTable({ rows }: { rows: UpsetByGapRow[] }) {
  if (rows.length === 0) return <Empty />
  return (
    <Table headers={['Wt', 'Winner', 'School', 'Loser', 'School', 'Winner H', 'Loser H', 'Gap', 'Result']}>
      {rows.map((r, i) => (
        <TR key={i} pickKey={`${r.winner_id}-${r.loser_id}`}>
          <TD mono>{r.weight_class}</TD>
          <TD>{r.winner_name}</TD>
          <TD>{r.winner_school}</TD>
          <TD>{r.loser_name}</TD>
          <TD>{r.loser_school}</TD>
          <TD mono>{r.winner_hammer.toFixed(1)}</TD>
          <TD mono>{r.loser_hammer.toFixed(1)}</TD>
          <TD mono><span className="text-orange-600 font-semibold">{r.gap.toFixed(1)}</span></TD>
          <TD>{r.result_type}</TD>
        </TR>
      ))}
    </Table>
  )
}

function TourUpset({ u }: { u: TournamentBiggestUpset | null }) {
  if (u == null) return <Empty msg="No tournament upset data" />
  return (<PickCard>
    <div data-card className="text-sm text-slate-700 flex flex-wrap gap-4">
      <div><span className="text-slate-400 text-xs">Tournament</span><br />{u.tournament_name}</div>
      <div><span className="text-slate-400 text-xs">Weight</span><br />{u.weight_class}</div>
      <div><span className="text-slate-400 text-xs">Winner</span><br />{u.winner_name} ({u.winner_school}) <span className="font-mono">{u.winner_hammer.toFixed(1)}</span></div>
      <div><span className="text-slate-400 text-xs">Loser</span><br />{u.loser_name} ({u.loser_school}) <span className="font-mono">{u.loser_hammer.toFixed(1)}</span></div>
      <div><span className="text-slate-400 text-xs">{RATING_SHORT} Gap</span><br /><span className="font-mono font-bold text-orange-600">{u.gap.toFixed(1)}</span></div>
      <div><span className="text-slate-400 text-xs">Result</span><br />{u.result_type}</div>
    </div>
  </PickCard>)
}

// ── Top 25 teams ──────────────────────────────────────────────────────────────

function Top25Table({ rows }: { rows: TeamRankEntry[] }) {
  if (rows.length === 0) return <Empty msg="Rankings not yet available" />
  return (
    <Table headers={['Rank', 'School', 'Score', "Today's Result"]}>
      {rows.map(r => (
        <TR key={r.school_id} pickKey={String(r.school_id)}>
          <TD mono>{r.rank}</TD>
          <TD>{r.school_name}</TD>
          <TD mono>{r.score?.toFixed ? r.score.toFixed(1) : r.score}</TD>
          <TD>{r.meet_result ?? '—'}</TD>
        </TR>
      ))}
    </Table>
  )
}

// ── Highest-rated duals / My Top Duals ────────────────────────────────────────

const teamLabel = (rank: number | null, name: string) => `${rank ? `#${rank} ` : ''}${name}`
const dualLabel = (r: DualRatingRow) => `${teamLabel(r.away_rank, r.away_name)} @ ${teamLabel(r.home_rank, r.home_name)}`

function RatedDualTable({ rows }: { rows: DualRatingRow[] }) {
  if (rows.length === 0) return <Empty msg="No duals today" />
  return (
    <Table headers={['Rank', 'Dual', 'Result', `Team ${RATING_SHORT}`]}>
      {rows.map((r, i) => (
        <TR key={r.dual_meet_id} pickKey={r.dual_meet_id}>
          <TD mono>{i + 1}</TD>
          <TD>{dualLabel(r)}</TD>
          <TD>{r.result ?? '—'}</TD>
          <TD mono>{r.combined.toFixed(2)}</TD>
        </TR>
      ))}
    </Table>
  )
}

/** Kyle's own order of the day's duals (▲▼), saved per side and day; duals he hasn't moved follow in the computed order.
 *  A section shows its own duals; moving them keeps the rest of the day's order as it was. */
function MyTopDuals({ rows }: { rows: DualRatingRow[] }) {
  const day = useContext(DayCtx)
  const [saved, setSaved] = useState<string[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    if (!day) return
    fetch(`/api/admin/snapshot-dual-order?gender=${day.gender}&date=${day.date}`).then(r => r.json())
      .then(j => { if (j.error) setErr(j.error); else setSaved(j.dual_ids ?? []) }).catch(e => setErr(String(e)))
  }, [day?.gender, day?.date])  // eslint-disable-line react-hooks/exhaustive-deps
  if (!day) return null
  if (err) return <Empty msg={err} />
  if (!saved) return <Empty msg="Loading…" />
  if (rows.length === 0) return <Empty msg="No duals today" />
  const here = new Set(rows.map(r => r.dual_meet_id))
  const byId = new Map(rows.map(r => [r.dual_meet_id, r]))
  const shown = [...saved.filter(id => here.has(id)), ...rows.map(r => r.dual_meet_id).filter(id => !saved.includes(id))]
  const move = (i: number, d: number) => {
    const j = i + d
    if (j < 0 || j >= shown.length) return
    const next = [...shown]; [next[i], next[j]] = [next[j], next[i]]
    // this list's places in the day's order take the new order; the rest of the day stays put
    const slots = [...saved]
    let k = 0
    const merged = slots.map(id => (here.has(id) ? next[k++] : id))
    while (k < next.length) merged.push(next[k++])
    setSaved(merged)
    fetch('/api/admin/snapshot-dual-order', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gender: day.gender, date: day.date, dual_ids: merged }) })
      .then(r => r.json()).then(j => { if (j.error) setErr(j.error) }).catch(e => setErr(String(e)))
  }
  return (
    <Table lead headers={['Rank', 'Dual', 'Result', `Team ${RATING_SHORT}`]}>
      {shown.map((id, i) => { const r = byId.get(id)!; return (
        <TR key={id} pickKey={id}>
          <td data-skip className="w-10 px-1 py-1 align-middle whitespace-nowrap">
            <button onClick={() => move(i, -1)} disabled={i === 0} className="px-0.5 text-xs text-slate-500 disabled:opacity-20" title="Move up">▲</button>
            <button onClick={() => move(i, 1)} disabled={i === shown.length - 1} className="px-0.5 text-xs text-slate-500 disabled:opacity-20" title="Move down">▼</button>
          </td>
          <TD mono>{i + 1}</TD>
          <TD>{dualLabel(r)}</TD>
          <TD>{r.result ?? '—'}</TD>
          <TD mono>{r.combined.toFixed(2)}</TD>
        </TR>
      ) })}
    </Table>
  )
}

// ── Team upsets ───────────────────────────────────────────────────────────────

function TeamUpsetTable({ rows }: { rows: TeamUpsetRow[] }) {
  if (rows.length === 0) return <Empty msg="No ranked team upsets today" />
  return (
    <Table headers={['Winner', 'Rank', 'Loser', 'Rank', 'Score', 'Rank Gap']}>
      {rows.map((r, i) => (
        <TR key={i} pickKey={`${r.winner_school_id}-${r.loser_school_id}`}>
          <TD>{r.winner_school_name}</TD>
          <TD mono>#{r.winner_rank}</TD>
          <TD>{r.loser_school_name}</TD>
          <TD mono>#{r.loser_rank}</TD>
          <TD mono>{r.score}</TD>
          <TD mono>{r.rank_gap}</TD>
        </TR>
      ))}
    </Table>
  )
}

// ── Final bout wins ───────────────────────────────────────────────────────────

function FinalBoutTable({ rows }: { rows: FinalBoutRow[] }) {
  if (rows.length === 0) return <Empty msg="No clutch final-bout wins today" />
  return (
    <Table headers={['Winner', 'Loser', 'Score', 'Last Wt', 'Last Winner', 'Result']}>
      {rows.map((r, i) => (
        <TR key={i} pickKey={r.dual_meet_id}>
          <TD>{r.winning_school}</TD>
          <TD>{r.losing_school}</TD>
          <TD mono>{r.score}</TD>
          <TD mono>{r.last_weight_class}</TD>
          <TD>{r.last_winner_name}</TD>
          <TD>{r.last_result_type}</TD>
        </TR>
      ))}
    </Table>
  )
}

// ── Speed records ─────────────────────────────────────────────────────────────

function SpeedCard({ recs, label }: { recs: SpeedRecord[]; label: string }) {
  if (recs.length === 0) return <Empty msg={`No ${label} today`} />
  return (
    <Table headers={['#', 'Time', 'Wrestler', 'School', 'Opponent', 'Wt']}>
      {recs.map((rec, i) => (
        <TR key={i} pickKey={`${rec.wrestler_id ?? rec.wrestler_name}-${rec.fall_time_sec}`}>
          <TD mono>{i + 1}</TD>
          <TD mono>
            <span className="font-bold">{fmtTime(rec.fall_time_sec)}</span>
            {rec.season_high && <span className="ml-1 text-[10px] bg-yellow-100 text-yellow-700 px-1 rounded">SH</span>}
          </TD>
          <TD>{rec.wrestler_name}</TD>
          <TD>{rec.school_name}</TD>
          <TD>{rec.opponent_name}</TD>
          <TD mono>{rec.weight_class}</TD>
        </TR>
      ))}
    </Table>
  )
}

// ── Team stoppage rows ────────────────────────────────────────────────────────

function StoppageTable({ rows, label }: { rows: TeamStoppageRow[]; label: string }) {
  if (rows.length === 0) return <Empty msg={`No ${label} today`} />
  return (
    <Table headers={['School', 'Count', 'Avg Time']}>
      {rows.map(r => (
        <TR key={r.school_id} pickKey={String(r.school_id)}>
          <TD>{r.school_name}</TD>
          <TD mono>{r.count}</TD>
          <TD mono>{r.avg_time_sec != null ? fmtTime(r.avg_time_sec) : '—'}</TD>
        </TR>
      ))}
    </Table>
  )
}

function BonusPctTable({ rows }: { rows: TeamBonusPctRow[] }) {
  if (rows.length === 0) return <Empty />
  return (
    <Table headers={['School', 'Bonus%', 'Bonus', 'Bouts', 'Pins', 'Techs']}>
      {rows.map(r => (
        <TR key={r.school_id} pickKey={String(r.school_id)}>
          <TD>{r.school_name}</TD>
          <TD mono>{pct(r.bonus_pct)}</TD>
          <TD mono>{r.bonus_wins}</TD>
          <TD mono>{r.total_bouts}</TD>
          <TD mono>{r.pins}</TD>
          <TD mono>{r.techs}</TD>
        </TR>
      ))}
    </Table>
  )
}

// ── Score / margin ────────────────────────────────────────────────────────────

function ScoreCard({ row, label }: { row: TeamScoreRow | null; label: string }) {
  if (!row) return <Empty msg={`No data for ${label}`} />
  return (<PickCard>
    <div data-card className="text-sm text-slate-700 flex flex-wrap gap-4">
      <div><span className="text-slate-400 text-xs">School</span><br />{row.school_name}</div>
      <div><span className="text-slate-400 text-xs">Score</span><br /><span className="font-mono font-bold text-lg">{row.score}</span></div>
      {row.opponent && <div><span className="text-slate-400 text-xs">Opponent</span><br />{row.opponent}</div>}
      <div><span className="text-slate-400 text-xs">Final</span><br /><span className="font-mono">{row.meet_score}</span></div>
    </div>
  </PickCard>)
}

function MarginCard({ row }: { row: TeamMarginRow | null }) {
  if (!row) return <Empty />
  return (<PickCard>
    <div data-card className="text-sm text-slate-700 flex flex-wrap gap-4">
      <div><span className="text-slate-400 text-xs">Winner</span><br />{row.winner_school}</div>
      <div>
        <span className="text-slate-400 text-xs">Margin</span><br />
        <span className="font-mono font-bold text-lg">{row.margin}</span>
        {row.season_high && <span className="ml-1 text-[10px] bg-yellow-100 text-yellow-700 px-1 rounded">SH</span>}
      </div>
      <div><span className="text-slate-400 text-xs">Loser</span><br />{row.loser_school}</div>
      <div><span className="text-slate-400 text-xs">Score</span><br /><span className="font-mono">{row.score}</span></div>
    </div>
  </PickCard>)
}

// ── First wins ────────────────────────────────────────────────────────────────

function FirstWinsTable({ rows, showStar }: { rows: FirstWinRow[]; showStar?: boolean }) {
  if (rows.length === 0) return <Empty />
  return (
    <Table headers={['Wrestler', 'School', 'Wt', 'Opponent', `Opp ${RATING_SHORT}`, 'Result']}>
      {rows.map((r, i) => (
        <TR key={i} pickKey={r.wrestler_id}>
          {/* ★ = his first match ever; beside the name (as its own cell it pushed every column one to the right) */}
          <TD>{r.wrestler_name}{showStar && r.truly_first_match && <span className="ml-1 text-xs text-yellow-500" title="First match ever">★</span>}</TD>
          <TD>{r.school_name}</TD>
          <TD mono>{r.weight_class}</TD>
          <TD>{r.opponent_name}</TD>
          <TD mono>{r.opponent_hammer.toFixed(1)}</TD>
          <TD>{r.result_type}</TD>
        </TR>
      ))}
    </Table>
  )
}

// ── Dual mat times ────────────────────────────────────────────────────────────

function DualTimeTable({ rows }: { rows: DualMatTimeRow[] }) {
  if (rows.length === 0) return <Empty msg="No dual meets today" />
  return (
    <Table headers={['School 1', 'School 2', 'Mat Time', 'Bouts', 'Allotted', 'Pct Used']}>
      {rows.map((r, i) => (
        <TR key={i} pickKey={r.dual_meet_id}>
          <TD>{r.school1}</TD>
          <TD>{r.school2}</TD>
          <TD mono>
            {fmtTime(r.total_seconds)}
            {r.season_high && <span className="ml-1 text-[10px] bg-yellow-100 text-yellow-700 px-1 rounded">SH</span>}
          </TD>
          <TD mono>{r.bout_count}</TD>
          <TD mono>{fmtTime(r.allotted_seconds)}</TD>
          <TD mono>{pct(r.total_seconds / r.allotted_seconds)}</TD>
        </TR>
      ))}
    </Table>
  )
}

// ── Tournaments tab ───────────────────────────────────────────────────────────

function TournamentsPanel({ data }: { data: TournamentsData }) {
  return (
    <div className="space-y-4">
      <Panel title={`Top Champions by Combined Opponent ${RATING_SHORT}`} badge="Top 10">
        {data.top_champs.length === 0
          ? <Empty msg="No tournament data today" />
          : <Table headers={['Tournament', 'Wt', 'Champion', 'School', `Opp ${RATING_SHORT}`]}>
              {data.top_champs.map((r, i) => (
                <TR key={i} pickKey={`${r.tournament_id}-${r.wrestler_id ?? i}`}>
                  <TD>{r.tournament_name}</TD>
                  <TD mono>{r.weight_class}</TD>
                  <TD>{r.wrestler_name}</TD>
                  <TD>{r.school_name}</TD>
                  <TD mono>{r.combined_opp_hammer.toFixed(1)}</TD>
                </TR>
              ))}
            </Table>
        }
      </Panel>

      <Panel title="Lowest Seeds to Win (Champions)">
        {data.lowest_seed_wins.length === 0
          ? <Empty msg="No seeded champions today" />
          : <Table headers={['Tournament', 'Wt', 'Wrestler', 'School', 'Seed']}>
              {data.lowest_seed_wins.map((r, i) => (
                <TR key={i} pickKey={`${r.tournament_id}-${r.wrestler_id ?? i}-${i}`}>
                  <TD>{r.tournament_name}</TD>
                  <TD mono>{r.weight_class}</TD>
                  <TD>{r.wrestler_name}</TD>
                  <TD>{r.school_name}</TD>
                  <TD mono>#{r.seed}</TD>
                </TR>
              ))}
            </Table>
        }
      </Panel>

      <Panel title="Total Mat Time by Tournament">
        {data.mat_times.length === 0
          ? <Empty msg="No tournament mat time data" />
          : <Table headers={['Tournament', 'Total Time', 'Bouts', 'Avg / Bout']}>
              {data.mat_times.sort((a, b) => a.total_seconds - b.total_seconds).map((r, i) => (
                <TR key={i} pickKey={r.tournament_id}>
                  <TD>{r.tournament_name}</TD>
                  <TD mono>{fmtTime(r.total_seconds)}</TD>
                  <TD mono>{r.bout_count}</TD>
                  <TD mono>{fmtTime(r.avg_seconds)}</TD>
                </TR>
              ))}
            </Table>
        }
      </Panel>

      <Panel title={`Biggest Upset (by ${RATING_SHORT} Gap)`} badge="rated winner">
        <TourUpset u={data.biggest_upset} />
      </Panel>
      <Panel title={`Biggest Upset by an Unrated Winner`} badge={`winner's ${RATING_SHORT} was 0`}>
        <TourUpset u={data.biggest_upset_unrated ?? null} />
      </Panel>
    </div>
  )
}

// ── Section data panels ───────────────────────────────────────────────────────

function SectionPanel({ data, highs }: { data: SectionData; highs: SeasonHighsBundle | null }) {
  const sh = highs?.scalar ?? {}
  const th = highs?.team ?? { pins: [], techs: [], combined: [], bonus_pct: [] }

  return (
    <div className="space-y-4">
      {/* Streaks */}
      <Panel title="Active Streaks — Pins"
        seasonContent={<ScalarHighCard stat={sh['longest_pin_streak'] as ScalarHigh | undefined} />}>
        <StreakTable rows={data.streaks.pin} label="pin" />
      </Panel>
      <Panel title="Active Streaks — Techs"
        seasonContent={<ScalarHighCard stat={sh['longest_tech_streak'] as ScalarHigh | undefined} />}>
        <StreakTable rows={data.streaks.tech} label="tech" />
      </Panel>
      <Panel title="Active Streaks — Bonus Wins"
        seasonContent={<ScalarHighCard stat={sh['longest_bonus_streak'] as ScalarHigh | undefined} />}>
        <StreakTable rows={data.streaks.bonus} label="bonus" />
      </Panel>
      <Panel title="Active Streaks — Wins"
        seasonContent={<ScalarHighCard stat={sh['longest_win_streak'] as ScalarHigh | undefined} />}>
        <StreakTable rows={data.streaks.win} label="win" />
      </Panel>

      <Panel title="Snapped Streaks — Pins">
        <SnappedTable rows={data.snapped.pin} label="pin" />
      </Panel>
      <Panel title="Snapped Streaks — Techs">
        <SnappedTable rows={data.snapped.tech} label="tech" />
      </Panel>
      <Panel title="Snapped Streaks — Bonus Wins">
        <SnappedTable rows={data.snapped.bonus} label="bonus" />
      </Panel>

      {/* Top rated matches */}
      <Panel title="Top 10 Highest-Rated Matches" badge={`by combined ${RATING_SHORT}`}>
        <RatedMatchTable rows={data.top_rated_matches} />
      </Panel>
      <Panel title="Top 10 Highest-Rated Upsets" badge={`by loser ${RATING_SHORT}`}>
        <RatedMatchTable rows={data.top_rated_upsets} />
      </Panel>
      <Panel title={`Top 10 Upsets by ${RATING_SHORT} Gap`} badge="all winners">
        <UpsetByGapTable rows={data.top_upsets_by_gap} />
      </Panel>
      <Panel title="Top 10 Upsets by Unrated Winners" badge={`winner's ${RATING_SHORT} was 0`}>
        <UpsetByGapTable rows={data.top_upsets_by_gap_unrated ?? []} />
      </Panel>

      {/* Rankings */}
      <Panel title="Top 25 Teams">
        <Top25Table rows={data.top25_teams} />
      </Panel>

      {/* Team upsets */}
      <Panel title="Team Upsets" badge="higher-ranked team lost">
        <TeamUpsetTable rows={data.team_upsets} />
      </Panel>

      {/* the day's best duals: by the two teams' team WRR, and in Kyle's own order (Kyle 2026-12-08) */}
      <Panel title="Highest-Rated Duals" badge={`combined team ${RATING_SHORT}`}>
        {data.rated_duals ? <RatedDualTable rows={data.rated_duals.slice(0, 10)} /> : <Empty msg="Rebuild this day to see it" />}
      </Panel>
      <Panel title="My Top Duals" badge="your order">
        {data.rated_duals ? <MyTopDuals rows={data.rated_duals} /> : <Empty msg="Rebuild this day to see it" />}
      </Panel>

      {/* Final bout victories */}
      <Panel title="Final Bout Victories" badge="≤6pt margin duals">
        <FinalBoutTable rows={data.final_bout_wins} />
      </Panel>

      {/* Speed */}
      <Panel title="Fastest Pin" badge="Top 3"
        seasonContent={<ScalarHighCard stat={sh['fastest_pin'] as ScalarHigh | undefined} fmt={fmtTime} />}>
        <SpeedCard recs={data.fastest_pin} label="pins" />
      </Panel>
      <Panel title="Fastest Tech Fall" badge="Top 3"
        seasonContent={<ScalarHighCard stat={sh['fastest_tech'] as ScalarHigh | undefined} fmt={fmtTime} />}>
        <SpeedCard recs={data.fastest_tech} label="tech falls" />
      </Panel>

      {/* Team stoppages — season high uses per-school accumulator table */}
      <Panel title="Most Pins in a Match" badge="Top 3 teams"
        seasonContent={<TeamHighStoppageTable rows={th.pins.slice(0, 3)} />}>
        <StoppageTable rows={data.team_pins} label="pins" />
      </Panel>
      <Panel title="Most Tech Falls in a Match" badge="Top 3 teams"
        seasonContent={<TeamHighStoppageTable rows={th.techs.slice(0, 3)} />}>
        <StoppageTable rows={data.team_techs} label="tech falls" />
      </Panel>
      <Panel title="Most Combined Stoppages in a Match" badge="pins + techs"
        seasonContent={
          <Table headers={['School', 'Count', 'Pins', 'Techs', 'Avg Time', 'Date']}>
            {th.combined.slice(0, 3).map(r => (
              <TR key={r.school_id} pickKey={String(r.school_id)}>
                <TD>{r.school_name}</TD>
                <TD mono>{r.best_value}</TD>
                <TD mono>{r.pins ?? '—'}</TD>
                <TD mono>{r.techs ?? '—'}</TD>
                <TD mono>{r.avg_time_sec != null ? fmtTime(r.avg_time_sec) : '—'}</TD>
                <TD mono>{r.best_on}</TD>
              </TR>
            ))}
          </Table>
        }>
        <StoppageTable rows={data.team_combined_stops} label="stoppages" />
      </Panel>
      <Panel title="Highest Bonus Win %" badge="Top 3 teams"
        seasonContent={<TeamHighBonusPctTable rows={th.bonus_pct.slice(0, 3)} />}>
        <BonusPctTable rows={data.team_bonus_pct} />
      </Panel>

      {/* Scoring */}
      <Panel title="Most Points — Single Team"
        seasonContent={<ScalarHighCard stat={sh['most_points_single'] as ScalarHigh | undefined} />}>
        <ScoreCard row={data.most_points_single} label="single team" />
      </Panel>
      <Panel title="Most Points — Combined"
        seasonContent={<ScalarHighCard stat={sh['most_points_combined'] as ScalarHigh | undefined} />}>
        <ScoreCard row={data.most_points_combined} label="combined" />
      </Panel>
      <Panel title="Largest Margin of Victory"
        seasonContent={<ScalarHighCard stat={sh['largest_margin'] as ScalarHigh | undefined} />}>
        <MarginCard row={data.largest_margin} />
      </Panel>

      {/* First wins */}
      <Panel title="First Career Wins" badge="★ = first ever match too">
        <FirstWinsTable rows={data.first_career_wins} showStar />
      </Panel>
      <Panel title="First Career Match Wins" badge="0 wins AND 0 losses before today">
        <FirstWinsTable rows={data.first_career_matches} />
      </Panel>

      {/* Dual mat time */}
      <Panel title="Fastest Duals" badge="Top 3 by total mat time"
        seasonContent={<ScalarHighCard stat={sh['fastest_dual'] as ScalarHigh | undefined} fmt={fmtTime} />}>
        <DualTimeTable rows={data.fastest_duals} />
      </Panel>
    </div>
  )
}

// ── Main client component ─────────────────────────────────────────────────────

const TABS = [
  { id: 'state',       label: 'State' },
  { id: 'north_i',     label: 'North I' },
  { id: 'north_ii',    label: 'North II' },
  { id: 'central',     label: 'Central' },
  { id: 'south',       label: 'South' },
  { id: 'tournaments', label: 'Tournaments' },
] as const

type TabId = typeof TABS[number]['id']

type Season = { id: number; label: string }

// Daily (one day's report) and End of Season (the whole season, saved once it's over: Kyle 2026-11-11)
export function SnapshotClient({ seasons, gender }: { seasons: Season[]; gender: 'M' | 'F' }) {
  const [mode, setMode] = useState<'daily' | 'season'>('daily')
  return (
    <div>
      <div className="flex border-b border-slate-200 mb-4">
        {([['daily', 'Daily'], ['season', 'End of Season']] as const).map(([k, l]) => (
          <button key={k} onClick={() => setMode(k)}
            className={`px-4 py-2 text-sm font-semibold whitespace-nowrap transition-colors border-b-2 -mb-px ${mode === k ? 'border-blue-600 text-blue-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>
            {l}
          </button>
        ))}
      </div>
      {mode === 'daily' ? <DailySnapshot seasons={seasons} gender={gender} /> : <EndOfSeasonPanel seasons={seasons} gender={gender} />}
    </div>
  )
}

function DailySnapshot({ seasons, gender }: { seasons: Season[]; gender: 'M' | 'F' }) {
  const apiPath = gender === 'M' ? '/api/admin/snapshot' : '/api/admin/snapshot-girls'
  const today = new Date().toISOString().slice(0, 10)
  const [date, setDate] = useState(today)
  const [seasonId, setSeasonId] = useState<number>(seasons[0]?.id ?? 0)
  const [tab, setTab] = useState<TabId>('state')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [payload, setPayload] = useState<SnapshotPayload | null>(null)
  const [computedAt, setComputedAt] = useState<string | null>(null)
  const [seasonHighs, setSeasonHighs] = useState<SeasonHighsBundle | null>(null)

  const selectedSeason = seasons.find(s => s.id === seasonId)

  async function load() {
    setLoading(true); setError(null)
    const res = await fetch(`${apiPath}?date=${date}`)
    if (res.ok) {
      const data = await res.json()
      setPayload(data.payload)
      setComputedAt(data.computed_at)
      setSeasonHighs(data.season_highs ?? null)
    } else {
      setPayload(null)
      setComputedAt(null)
      setSeasonHighs(null)
      if (res.status !== 404) setError((await res.json()).error ?? 'Load failed')
    }
    setLoading(false)
  }

  async function compute() {
    if (!seasonId) { setError('Select a season first'); return }
    setLoading(true); setError(null)
    const res = await fetch(apiPath, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ date, season: selectedSeason?.label ?? '', seasonId }),
    })
    const json = await res.json()
    if (!res.ok) { setError(json.error ?? 'Compute failed'); setLoading(false); return }
    await load()
  }

  const sectionData = payload
    ? (tab === 'tournaments' ? null : payload[tab as Exclude<TabId, 'tournaments'>])
    : null

  return (
    <div>
      {/* Controls */}
      <div className="flex flex-wrap items-end gap-3 mb-6 p-4 bg-slate-50 border border-slate-200 rounded-lg">
        <div>
          <label className="block text-xs font-semibold text-slate-500 mb-1">Date</label>
          <input
            type="date"
            value={date}
            onChange={e => setDate(e.target.value)}
            className="border border-slate-300 rounded px-2 py-1.5 text-sm font-mono focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-500 mb-1">Season</label>
          <select
            value={seasonId}
            onChange={e => setSeasonId(Number(e.target.value))}
            className="border border-slate-300 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-blue-500"
          >
            {seasons.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="px-4 py-1.5 text-sm font-medium bg-slate-700 text-white rounded hover:bg-slate-600 disabled:opacity-50 transition-colors"
        >
          Load
        </button>
        <button
          onClick={compute}
          disabled={loading}
          className="px-4 py-1.5 text-sm font-medium bg-blue-600 text-white rounded hover:bg-blue-500 disabled:opacity-50 transition-colors"
        >
          {loading ? 'Computing…' : 'Compute & Save'}
        </button>
        {computedAt && (
          <p className="text-xs text-slate-400">Computed {new Date(computedAt).toLocaleString()}</p>
        )}
      </div>

      {error && (
        <div className="mb-4 px-4 py-3 bg-red-50 border border-red-200 text-red-700 text-sm rounded">
          {error}
        </div>
      )}

      {!payload && !loading && (
        <div className="text-slate-400 text-sm py-8 text-center">
          Select a date and click <strong>Load</strong> to view an existing snapshot, or <strong>Compute & Save</strong> to generate a new one.
        </div>
      )}

      {payload && (
        <div>
          <TotalsPanel totals={payload.totals && { date: payload.date, ...payload.totals }} />
          {/* Section tabs */}
          <div className="flex border-b border-slate-200 mb-4 overflow-x-auto">
            {TABS.map(t => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors border-b-2 -mb-px ${
                  tab === t.id
                    ? 'border-blue-600 text-blue-700'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {tab === 'tournaments' && <TournamentsPanel data={payload.tournaments} />}
          {tab !== 'tournaments' && sectionData && <DayCtx.Provider value={{ gender, date: payload.date }}><SectionPanel data={sectionData} highs={seasonHighs} /></DayCtx.Provider>}
        </div>
      )}

      {/* the day's dual predictions vs the results (Kyle 2026-12-07; also on the WRR Formula page's Dual Predictions tab) */}
      <div className="mt-8 border-t border-slate-200 pt-6">
        <h2 className="mb-3 text-base font-bold text-slate-900">Dual Predictions — {date}</h2>
        <DualPredictionsClient gender={gender} date={date} />
      </div>
    </div>
  )
}

/** Totals (Kyle 2026-12-08): the duals and how their matches ended, today and the season through today under it; each
 *  result with its share of the matches (src/lib/snapshot/totals.ts). On the Snap Shot page (every dual) and on each
 *  7 Things Daily Report tab (its schools' duals), where every line has its checkbox. */
/** the report's day: "Yesterday" when it is (Kyle 2026-12-08: the Snap Shot is yesterday's results), else its date */
function dayLabel(date?: string) {
  if (!date) return 'Day'
  const y = new Date(Date.parse(`${new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' })}T12:00:00Z`) - 864e5).toISOString().slice(0, 10)
  return date === y ? 'Yesterday' : new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
}

function TotalsPanel({ totals }: { totals: NonNullable<SnapshotPayload['totals']> | undefined }) {
  if (!totals) return <p className="mb-4 text-xs text-slate-400">Totals: click Compute &amp; Save to add them to this day.</p>
  const pct = (n: number, of: number) => (of ? ` (${((100 * n) / of).toFixed(1)}%)` : '')
  return (
    <Panel title="Totals">
      <Table headers={['', 'Duals', 'Matches', 'Dbl For.', 'Forfeits', 'Pins', 'Techs', 'MD', 'Dec']}>
        {([[dayLabel(totals.date), totals.day], ['Season', totals.season]] as const).map(([label, t]) => (
          // keyed by the row, not its numbers: a checked line follows the totals when they change (Kyle 2026-12-08: two Yesterday lines)
          <TR key={label} pickKey={label === 'Season' ? 'season' : 'day'}>
            <TD><b>{label}</b></TD>
            <TD mono>{t.duals}</TD>
            <TD mono>{t.matches}</TD>
            {/* weights nobody filled — the first result column (Kyle 2026-12-08); Matches counts them too, so every column is a share of the same total */}
            <TD mono>{t.doubleForfeits ?? '—'}{t.doubleForfeits != null ? pct(t.doubleForfeits, t.matches) : ''}</TD>
            {(['forfeits', 'pins', 'techs', 'majors', 'decisions'] as const).map(k => <TD key={k} mono>{t[k]}{pct(t[k], t.matches)}</TD>)}
          </TR>
        ))}
      </Table>
    </Panel>
  )
}

/** One tab's Snap Shot with a checkbox on every line (the 7 Things Hub's Daily Report tab) */
// The Snap Shot page and the 7 Things Daily Report are one tool (Kyle 2026-12-08: "if i ask for one to be blue, make
// both blue"): both draw Totals, the section, its Season Bests and the Tournaments from these same pieces.
export function PickableSection({ data, totals, highs, tournaments, picked, onToggle, onSeen, saved, weekly, onToggleWeekly, onUpdate, gender, date }: { data: SectionData; totals?: SnapshotPayload['totals']; highs?: SeasonHighsBundle | null; tournaments?: TournamentsData | null; picked: Set<string>; onToggle: (p: Pick, on: boolean) => void; onSeen?: (id: string) => void; saved?: (id: string) => Pick | undefined; weekly?: Set<string>; onToggleWeekly?: (p: Pick, on: boolean) => void; onUpdate?: (p: Pick) => void; gender: 'M' | 'F'; date: string }) {
  return (
    <DayCtx.Provider value={{ gender, date }}>
    <PickCtx.Provider value={{ picked, toggle: onToggle, seen: onSeen, saved, weekly, toggleWeekly: onToggleWeekly, update: onUpdate }}>
      <TotalsPanel totals={totals} />
      <SectionPanel data={data} highs={highs ?? null} />
      {tournaments && <><h3 className="mb-2 mt-6 text-sm font-bold uppercase tracking-wide text-slate-500">Tournaments</h3><TournamentsPanel data={tournaments} /></>}
    </PickCtx.Provider>
    </DayCtx.Provider>
  )
}

/** Ready-made panels with a checkbox on every line (the 7 Things Hub's Upcoming Week Snap Shot, Kyle 2026-12-08): each
 *  row keeps its key as its id, so a checked line stays checked when the Snap Shot is built again */
export function PickablePanels({ panels, picked, onToggle, onUpdate, saved }: {
  panels: { title: string; badge?: string; headers: string[]; rows: { key: string; cells: string[] }[] }[]
  picked: Set<string>; onToggle: (p: Pick, on: boolean) => void; onUpdate?: (p: Pick) => void; saved?: (id: string) => Pick | undefined
}) {
  return (
    <PickCtx.Provider value={{ picked, toggle: onToggle, update: onUpdate, saved }}>
      <div className="space-y-4">
        {panels.map(p => (
          <Panel key={p.title} title={p.title} badge={p.badge}>
            {p.rows.length === 0 ? <Empty msg="Nothing this week" /> : (
              <Table headers={p.headers}>
                {p.rows.map(r => (
                  <TR key={r.key} pickKey={r.key}>
                    {r.cells.map((c, i) => <TD key={i}>{c}</TD>)}
                  </TR>
                ))}
              </Table>
            )}
          </Panel>
        ))}
      </div>
    </PickCtx.Provider>
  )
}
