'use client'
// Whiz Rank workbench (Kyle 2026-11-17): pick the week, weight and section; move wrestlers up and down; Save; Submit
// locks the weight/section. When every weight/section is submitted the week is ready and publishes Monday 8 AM.
// Each row opens to the wrestler's record for the week and recent bouts against expectation. API: /api/admin/whiz-rank

import { useAdminGender } from '@/components/admin/AdminGenderContext'
import { Fragment, useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { RATING_SHORT } from '@/lib/rating'

type Week = { id: number; week_number: number; week_date: string; publish_at: string | null; ready_at: string | null; published_at: string | null; submitted: string[]; notices: string[] }
type Finish = { district: number | null; region: number | null; state: number | null }
type Row = { wrestler_id: string; name: string; grade: string | null; school: string | null; whiz: number | null; prev_whiz: number | null; wrr: number; wrr_rank: number; parts: { postseason: number; tournament: number; match: number }; finish: Finish; offseason: { rank: number; score: number } | null; moved?: { from: number; dir: 'up' | 'down'; ranks: { list: string; rank: number }[] } | null; also?: { name: string; wrr: number; alert?: boolean; team_rank?: number | null }[]; placed?: { natural: string; move: string } | null }
type WeekLine = { grade: string | null; record: { wins: number; losses: number }; bouts: { date: string; opponent_id: string | null; opponent: string; won: boolean; weight: number | null; dir: 'up' | 'down' | null; opp_spot: number | null; state_spot: number | null; oos: boolean }[]; arrows: { up: { won: number; lost: number }; down: { won: number; lost: number } }; triangles: number[]; circle: 'green' | 'red' | null; wrr_last?: number | null; wrr_change?: number | null; lost_behind?: { opponent: string; state_spot: number | null }[] }
type Predict = { pred: Record<string, number> | null; weeks: number; accuracy: { week: number; miss: number }[] }
type Board = { predict?: Predict; report?: Record<string, WeekLine>; depth?: number; rows: Row[]; saved: boolean; submitted: boolean; source: string; unplaced: number; notices: { id: number; message: string; created_at: string }[]; week: { published_at: string | null } }
type Match = { date: string; opponent_id: string | null; opponent: string; opponent_school: string | null; opponent_whiz: { rank: number; weight: number; section: string } | null; opponent_wrr: number; expected: string; actual: string; vs: 'above' | 'below' | 'met'; score?: number; steps?: number; won?: boolean; event?: string | null }
type Detail = { record: { wins: number; losses: number; from: string; to: string }; notableWins: Match[]; notableLosses: Match[]; matches: Match[]; week?: Match[]; weekScore?: number; finishes?: { tournament: string; place: number; weight: number; date: string }[]; rating?: { now: number | null; last: number | null; change: number | null } }

const TOP = 25
// weight 0 is pound-for-pound (Kyle 2026-12-05: State and P4P boards)
const wl = (w: number | null) => (w === 0 ? 'P4P' : String(w ?? ''))
const th = 'px-2 py-1 text-left text-[11px] font-semibold uppercase text-slate-500 whitespace-nowrap'
const td = 'px-2 py-1 text-sm whitespace-nowrap'
const ord = (n: number | null) => (n == null ? '—' : n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`)
// the week at a glance (Kyle 2026-12-07; src/lib/whizWeekReport.ts): the week's grade, the circle by the WRR, triangles
// and up / down arrows by the name
const GRADE_COLOR: Record<string, string> = { A: 'bg-emerald-600', B: 'bg-emerald-500', 'B-': 'bg-lime-500', 'C+': 'bg-amber-400', C: 'bg-amber-400', 'C-': 'bg-orange-400', D: 'bg-red-400', F: 'bg-red-600' }
function Marks({ w }: { w?: WeekLine }) {
  if (!w) return null
  const a = (n: number, up: boolean, won: boolean) => n ? <span key={`${up}${won}`} title={`${won ? 'won' : 'lost'} ${n} at a ${up ? 'higher' : 'lower'} weight`} className={`ml-1 text-xs font-bold ${won ? 'text-emerald-600' : 'text-red-600'}`}>{up ? '▲' : '▼'}{n > 1 ? n : ''}</span> : null
  return <>
    {w.triangles.map(t => <span key={t} title="three who beat each other in a circle this season" className="ml-1 inline-flex h-4 w-4 items-center justify-center text-[9px] font-bold text-amber-800" style={{ clipPath: 'polygon(50% 0, 100% 100%, 0 100%)', background: '#fcd34d', paddingTop: 4 }}>{w.triangles.length > 1 || t > 1 ? t : ''}</span>)}
    {a(w.arrows.up.won, true, true)}{a(w.arrows.up.lost, true, false)}{a(w.arrows.down.won, false, true)}{a(w.arrows.down.lost, false, false)}
  </>
}
const fmtDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const fmtTime = (t: string | null) => (t ? new Date(t).toLocaleString('en-US', { timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—')

export function WhizRankWorkbench() {
  const { gender } = useAdminGender()
  const side = gender === 'F' ? 'girls' : 'boys'
  const [weeks, setWeeks] = useState<Week[]>([])
  const [weights, setWeights] = useState<number[]>([])
  const [mainLists, setMainLists] = useState<string[]>([])
  const [regionLists, setRegionLists] = useState<string[]>([])
  const [districtLists, setDistrictLists] = useState<string[]>([])
  // which lists the grid shows (Kyle 2026-12-06: regions and districts get their own boards)
  const [level, setLevel] = useState<'main' | 'regions' | 'districts'>('main')
  const [week, setWeek] = useState<number | null>(null)
  const [weight, setWeight] = useState<number | null>(null)
  const [section, setSection] = useState<string | null>(null)
  const [board, setBoard] = useState<Board | null>(null)
  const cut = board?.depth ?? TOP   // how deep this board ranks: State 100, the rest 25 (the site shows 25)
  const [order, setOrder] = useState<Row[]>([])
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [detail, setDetail] = useState<Record<string, Detail | 'loading'>>({})
  const [showAll, setShowAll] = useState(false)

  const loadWeeks = useCallback(async () => {
    const d = await (await fetch(`/api/admin/whiz-rank?gender=${gender}`)).json()
    if (d.error) { setMsg({ ok: false, text: d.error }); return }
    setWeeks(d.weeks); setWeights(d.weights); setMainLists(d.sections); setRegionLists(d.regions ?? []); setDistrictLists(d.districts ?? [])
    setWeek(w => w ?? (d.weeks.find((x: Week) => !x.published_at) ?? d.weeks[0])?.id ?? null)
    setWeight(w => w ?? d.weights[0]); setSection(s => (s && d.sections.includes(s) ? s : d.sections[0]))
  }, [gender])
  useEffect(() => { setWeek(null); setWeight(null); setSection(null); setBoard(null); loadWeeks() }, [gender, loadWeeks])

  const loadBoard = useCallback(async () => {
    if (!week || weight == null || !section) return
    setBusy(true); setOpen(null)
    try {
      const d = await (await fetch(`/api/admin/whiz-rank?gender=${gender}&week=${week}&weight=${weight}&section=${encodeURIComponent(section)}`)).json()
      if (d.error) { setMsg({ ok: false, text: d.error }); return }
      setBoard(d); setOrder(d.rows); setDirty(false)
    } finally { setBusy(false) }
  }, [gender, week, weight, section])
  useEffect(() => { loadBoard() }, [loadBoard])

  const locked = !!board?.submitted || !!board?.week.published_at
  const move = (i: number, to: number) => {
    if (locked || to < 0 || to >= order.length) return
    setOrder(o => { const n = [...o]; const [r] = n.splice(i, 1); n.splice(to, 0, r); return n })
    setDirty(true)
  }

  async function save(): Promise<boolean> {
    setBusy(true)
    try {
      const d = await (await fetch('/api/admin/whiz-rank', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gender, week, weight, section, order: order.slice(0, cut).map(r => r.wrestler_id) }) })).json()
      if (d.error) { setMsg({ ok: false, text: d.error }); return false }
      setDirty(false); setMsg({ ok: true, text: `${wl(weight)} ${section} saved.` })
      return true
    } finally { setBusy(false) }
  }

  async function submit(on: boolean) {
    if (on && (dirty || !board?.saved) && !(await save())) return
    setBusy(true)
    try {
      const d = await (await fetch('/api/admin/whiz-rank', { method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gender, week, weight, section, submitted: on }) })).json()
      if (d.error) { setMsg({ ok: false, text: d.error }); return }
      setMsg({ ok: true, text: on ? `${wl(weight)} ${section} submitted — ${d.done} of ${d.total}${d.ready ? '. Every board is in: the week is ready to publish.' : '.'}` : `${wl(weight)} ${section} reopened.` })
      await Promise.all([loadWeeks(), loadBoard()])
    } finally { setBusy(false) }
  }

  // submit every board of a weight or a section; a board never saved is saved in the order it shows first
  async function submitGroup(by: { weight?: number; section?: string; level?: boolean }) {
    const what = by.level ? `every board in the ${levelName}` : by.weight != null ? `${wl(by.weight)} in the ${levelName}` : `every weight in ${by.section}`
    if (!confirm(`Submit ${what}? Boards you haven't saved are saved in the order they show now (last week's, else ${RATING_SHORT}) and locked.`)) return
    if (dirty && !(await save())) return
    setBusy(true)
    try {
      const d = await (await fetch('/api/admin/whiz-rank', { method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gender, week, all: by.level ? 'level' : by.weight != null ? 'weight' : 'section', weight: by.weight, section: by.section, level }) })).json()
      if (d.error) { setMsg({ ok: false, text: d.error }); return }
      setMsg({ ok: true, text: `Submitted ${d.submitted} (${d.savedFromStart} saved in their starting order first)${d.already ? `; ${d.already} were already in` : ''}${d.total ? ` — ${d.done} of ${d.total}${d.ready ? '. Every board is in: the week is ready to publish.' : '.'}` : '.'}` })
      await Promise.all([loadWeeks(), loadBoard()])
    } finally { setBusy(false) }
  }

  async function toggle(r: Row) {
    if (open === r.wrestler_id) { setOpen(null); return }
    setOpen(r.wrestler_id)
    if (!detail[`${week}|${r.wrestler_id}`]) {
      setDetail(x => ({ ...x, [`${week}|${r.wrestler_id}`]: 'loading' }))
      const d = await (await fetch(`/api/admin/whiz-rank?gender=${gender}&week=${week}&wrestler=${r.wrestler_id}`)).json()
      setDetail(x => ({ ...x, [`${week}|${r.wrestler_id}`]: d.error ? { record: { wins: 0, losses: 0, from: '', to: '' }, notableWins: [], notableLosses: [], matches: [] } : d }))
    }
  }

  const wk = weeks.find(w => w.id === week)
  const sections = level === 'regions' ? regionLists : level === 'districts' ? districtLists : mainLists
  const total = weights.length * (mainLists.length + regionLists.length + districtLists.length)
  const levelName = level === 'regions' ? 'regions' : level === 'districts' ? 'districts' : 'State and sections'
  const isIn = (wt: number, s: string) => !!wk?.submitted.includes(`${wt}|${s}`)
  const hasNotice = (wt: number, s: string) => !!wk?.notices?.includes(`${wt}|${s}`)
  const shown = showAll ? order : order.slice(0, Math.max(cut + 15, 40))

  return (
    <div className="p-4 space-y-3">
      {msg && <div className={`border px-3 py-2 text-sm ${msg.ok ? 'border-green-200 bg-green-50 text-green-800' : 'border-red-200 bg-red-50 text-red-800'}`}>{msg.text} <button onClick={() => setMsg(null)} className="ml-2 text-xs underline">dismiss</button></div>}

      {/* weeks */}
      <div className="flex flex-wrap gap-1.5">
        {weeks.map(w => (
          <button key={w.id} onClick={() => setWeek(w.id)}
            className={`border px-2.5 py-1 text-xs font-medium ${w.id === week ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 text-slate-600 hover:bg-slate-50'}`}>
            Wk {w.week_number} · {fmtDay(w.week_date)}{w.published_at ? ' ✓' : w.ready_at ? ' ●' : ` ${w.submitted.length}/${total}`}
          </button>
        ))}
      </div>
      {wk && (
        <p className="text-xs text-slate-500">
          Publishes {fmtTime(wk.publish_at)} ET · {wk.published_at ? <strong className="text-emerald-700">Published</strong> : wk.ready_at ? <strong className="text-emerald-700">Ready — every board submitted</strong> : `${wk.submitted.length} of ${total} boards submitted`}
        </p>
      )}

      {/* State and sections / Regions / Districts */}
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        {([['main', 'State & sections', mainLists], ['regions', 'Regions', regionLists], ['districts', 'Districts', districtLists]] as const).filter(([, , l]) => l.length).map(([k, lab, l]) => (
          <button key={k} onClick={() => { setLevel(k); setSection(l[0]) }} className={`border px-2.5 py-1 font-semibold ${level === k ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 text-slate-600 hover:bg-slate-50'}`}>
            {lab} <span className="opacity-60">{wk ? wk.submitted.filter(x => l.includes(x.slice(x.indexOf('|') + 1))).length : 0}/{l.length * weights.length}</span>
          </button>
        ))}
        <button onClick={() => submitGroup({ level: true })} disabled={busy || !wk || !!wk.published_at || sections.every(s => weights.every(wt => isIn(wt, s)))} className="ml-2 border border-slate-400 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-30">Submit all {levelName}</button>
      </div>

      {/* weight × list grid: ✓ = submitted */}
      <div className="overflow-x-auto">
        <table className="text-xs">
          <tbody>
            {sections.map(s => (
              <tr key={s}>
                <td className="pr-2 font-semibold text-slate-600 whitespace-nowrap">{s}</td>
                {weights.map(wt => (
                  <td key={wt} className="p-0.5">
                    <button onClick={() => { setWeight(wt); setSection(s) }}
                      className={`w-11 border py-0.5 tabular-nums ${wt === weight && s === section ? 'border-slate-900 bg-slate-900 text-white' : isIn(wt, s) ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
                      {wl(wt)}{isIn(wt, s) ? '✓' : ''}{hasNotice(wt, s) && <span className="text-amber-600">!</span>}
                    </button>
                  </td>
                ))}
                <td className="pl-2"><button onClick={() => submitGroup({ section: s })} disabled={busy || !wk || !!wk.published_at || weights.every(wt => isIn(wt, s))} className="border border-slate-400 px-2 py-0.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-30 whitespace-nowrap">Submit all {s}</button></td>
              </tr>
            ))}
            {/* submit every section at a weight (Kyle 2026-12-05) */}
            <tr>
              <td className="pr-2 text-[10px] uppercase text-slate-400 whitespace-nowrap">Submit all</td>
              {weights.map(wt => (
                <td key={wt} className="p-0.5"><button onClick={() => submitGroup({ weight: wt })} disabled={busy || !wk || !!wk.published_at || sections.every(s => isIn(wt, s))} title={`Submit ${wl(wt)} in the ${levelName}`} className="w-11 border border-slate-400 py-0.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-30">{wl(wt)}</button></td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>

      {board && (
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-semibold text-slate-800">{wl(weight)} · {section}</h2>
          <span className="text-xs text-slate-400">Order from: {board.source}{dirty ? ' (unsaved changes)' : ''}</span>
          {(() => { const p = board.predict; if (!p) return null; const last = p.accuracy[p.accuracy.length - 1]
            return <span className="text-xs text-indigo-700">{p.pred ? `Pred: learned from ${p.weeks} week${p.weeks === 1 ? '' : 's'}${last ? ` · week ${last.week} missed by ${last.miss} spots on average` : ''}` : 'Pred: learning — predictions start once a week after week 1 is saved'}</span> })()}
          {board.unplaced > 0 && weight !== 0 && <span className="text-xs text-amber-700">{board.unplaced} rated at {weight} aren&apos;t on any section&apos;s board: no school on their rating, or a Non-Public school without a locale section</span>}
          <div className="ml-auto flex gap-2">
            {!locked && <button onClick={save} disabled={busy || !dirty} className="border border-slate-400 px-3 py-1 text-xs font-medium hover:bg-slate-50 disabled:opacity-40">Save</button>}
            {!board.week.published_at && (board.submitted
              ? <button onClick={() => submit(false)} disabled={busy} className="border border-slate-400 px-3 py-1 text-xs font-medium hover:bg-slate-50 disabled:opacity-40">Reopen</button>
              : <button onClick={() => submit(true)} disabled={busy} className="bg-slate-900 px-3 py-1 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-40">Submit {wl(weight)} {section}</button>)}
          </div>
        </div>
      )}

      {board && board.notices.length > 0 && (
        <div className="border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {board.notices.map(n => <p key={n.id}>{n.message}</p>)}
          <p className="mt-1 text-xs text-amber-700">Cleared when this board is submitted.</p>
        </div>
      )}

      {busy && !board ? <p className="text-sm text-slate-400">Loading…</p> : board && (
        <div className="overflow-x-auto border border-slate-200">
          <table className="min-w-full">
            <thead className="border-b border-slate-200 bg-slate-50"><tr>
              <th className={th}></th><th className={th}>Whiz</th><th className={th} title="Predicted spot, from how past weeks moved after results like this week's">Pred</th><th className={th}>Last Wk</th><th className={th}>Wrestler</th><th className={th}>School</th>
              <th className={th}>{RATING_SHORT} #</th><th className={th}>{RATING_SHORT}</th><th className={th} title="Change in the rating since the last ranking">Δ</th><th className={th} title="The week's grade (since the last ranking)">Wk</th><th className={th} title="Postseason part (0–50)">PS</th><th className={th} title="Tournament part (0–20)">Tour</th><th className={th} title="Match part (0–30)">Match</th><th className={th}>Dist</th><th className={th}>Reg</th><th className={th}>State</th><th className={th}>Off-Season</th><th className={th}></th>
            </tr></thead>
            <tbody>
              {shown.map((r, i) => {
                const d = detail[`${week}|${r.wrestler_id}`]
                return (
                  <Fragment key={r.wrestler_id}>
                    {i === cut && <tr><td colSpan={17} className="border-t-2 border-slate-900 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold uppercase text-slate-500">Not ranked</td></tr>}
                    <tr className={`border-t border-slate-100 ${i < cut ? '' : 'text-slate-500'} ${i === TOP && cut > TOP ? 'border-t-2 border-t-slate-400' : ''}`}>
                      <td className={`${td} text-slate-400`}>
                        {!locked && <>
                          <button onClick={() => move(i, i - 1)} className="px-1 hover:text-slate-900" title="Up">▲</button>
                          <button onClick={() => move(i, i + 1)} className="px-1 hover:text-slate-900" title="Down">▼</button>
                          <input type="number" min={1} max={order.length} placeholder="#" title="Move to"
                            onKeyDown={e => { if (e.key === 'Enter') { const n = Number((e.target as HTMLInputElement).value); if (n >= 1) move(i, n - 1); (e.target as HTMLInputElement).value = '' } }}
                            className="ml-1 w-10 border border-slate-200 px-1 text-xs" />
                        </>}
                      </td>
                      <td className={`${td} font-bold tabular-nums`}>{i < cut ? i + 1 : ''}</td>
                      <td className={`${td} tabular-nums text-indigo-700`}>{(() => { const p = board?.predict?.pred?.[r.wrestler_id]; return p == null ? <span className="text-slate-300">—</span> : <>{p}{p !== i + 1 && <span className="ml-0.5 text-[10px]">{p < i + 1 ? '▲' : '▼'}</span>}</> })()}</td>
                      <td className={`${td} tabular-nums text-slate-400`}>
                        {r.prev_whiz ?? '—'}
                        {i < cut && r.prev_whiz != null && r.prev_whiz !== i + 1 && <span className={`ml-1 text-[11px] ${r.prev_whiz > i + 1 ? 'text-emerald-600' : 'text-red-600'}`}>{r.prev_whiz > i + 1 ? `▲${r.prev_whiz - i - 1}` : `▼${i + 1 - r.prev_whiz}`}</span>}
                      </td>
                      <td className={td}><Link href={`/admin/${side}/wrestlers/${r.wrestler_id}`} className="font-medium text-slate-900 hover:underline">{r.name}</Link>{r.grade && <span className="ml-1 text-xs text-slate-400">{r.grade}</span>}<Marks w={board?.report?.[r.wrestler_id]} />{r.moved && <span title={`Ranked at ${r.moved.from} in the last ranking${r.moved.ranks.length ? `: ${r.moved.ranks.map(x => `#${x.rank} ${x.list}`).join(', ')}` : ''}`} className="ml-1.5 rounded border border-indigo-300 bg-indigo-50 px-1.5 text-[11px] font-bold text-indigo-800">{r.moved.dir === 'up' ? '▲ up' : '▼ down'} from {r.moved.from}</span>}{r.placed && <span title={`His own weight is ${r.placed.natural}; second on the team there, so moved ${r.placed.move}`} className="ml-1.5 rounded border border-sky-300 bg-sky-50 px-1.5 text-[11px] font-bold text-sky-800">moved {r.placed.move} from {r.placed.natural}</span>}{!!r.also?.some(x => x.alert) && <button onClick={() => toggle(r)} title={`Top 14 on the team but on the B team: ${r.also!.filter(x => x.alert).map(x => x.name).join(', ')}`} className="ml-1.5 rounded bg-amber-500 px-1.5 text-[11px] font-bold text-white">top-14 teammate on B team</button>}{(() => { const lb = board?.report?.[r.wrestler_id]?.lost_behind ?? []; return lb.length ? <button onClick={() => toggle(r)} title={`Lost to someone ranked behind: ${lb.map(x => `${x.opponent}${x.state_spot ? ` (#${x.state_spot} State)` : ' (not on the State board)'}`).join(', ')}`} className="ml-1.5 rounded bg-red-600 px-1.5 text-[11px] font-bold text-white">Lost to behind{lb.length > 1 ? ` ×${lb.length}` : ''}</button> : null })()}</td>
                      <td className={`${td} text-slate-600`}>{r.school ?? '—'}</td>
                      <td className={`${td} tabular-nums`}>{r.wrr_rank}</td>
                      <td className={`${td} tabular-nums`}>
                        {/* the circle: a WRR higher than someone ahead (green), lower than someone behind (red) — as the board now stands */}
                        {(() => { const above = shown.slice(0, i).some(x => r.wrr > x.wrr), below = shown.slice(i + 1).some(x => r.wrr < x.wrr); return above || below ? <span title={above ? 'WRR higher than someone ranked ahead' : 'WRR lower than someone ranked behind'} className={`mr-1 inline-block h-2.5 w-2.5 rounded-full ${above ? 'bg-emerald-500' : 'bg-red-500'}`} /> : null })()}
                        {r.wrr.toFixed(1)}
                      </td>
                      <td className={`${td} tabular-nums`}>{(() => { const c = board?.report?.[r.wrestler_id]?.wrr_change; return c == null ? <span className="text-slate-300">—</span> : <span title={`${RATING_SHORT} at the last ranking: ${(board?.report?.[r.wrestler_id]?.wrr_last ?? 0).toFixed(2)}`} className={c > 0 ? 'font-semibold text-emerald-700' : c < 0 ? 'font-semibold text-red-700' : 'text-slate-400'}>{c > 0 ? '+' : ''}{c.toFixed(2)}</span> })()}</td>
                      <td className={td}>{(() => { const w = board?.report?.[r.wrestler_id]; return w?.grade ? <span title={`${w.record.wins}-${w.record.losses} this week`} className={`inline-block min-w-[1.6rem] rounded px-1 text-center text-xs font-bold text-white ${GRADE_COLOR[w.grade] ?? 'bg-slate-400'}`}>{w.grade}</span> : <span className="text-slate-300">—</span> })()}</td>
                      <td className={`${td} tabular-nums text-slate-500`}>{r.parts.postseason.toFixed(1)}</td>
                      <td className={`${td} tabular-nums text-slate-500`}>{r.parts.tournament.toFixed(1)}</td>
                      <td className={`${td} tabular-nums text-slate-500`}>{r.parts.match.toFixed(1)}</td>
                      <td className={`${td} tabular-nums`}>{ord(r.finish.district)}</td>
                      <td className={`${td} tabular-nums`}>{ord(r.finish.region)}</td>
                      <td className={`${td} tabular-nums`}>{ord(r.finish.state)}</td>
                      <td className={`${td} tabular-nums`}>{r.offseason ? `#${r.offseason.rank}` : '—'}</td>
                      <td className={td}><button onClick={() => toggle(r)} className="text-xs text-slate-500 underline">{open === r.wrestler_id ? 'hide' : 'matches ▾'}</button></td>
                    </tr>
                    {open === r.wrestler_id && (
                      <tr><td colSpan={18} className="bg-slate-50 px-4 py-2">
                        {(() => { const w = board?.report?.[r.wrestler_id]; return w && (
                          <div className="mb-2 text-xs">
                            <p className="font-semibold text-slate-700">This week (since the last ranking): {w.record.wins}-{w.record.losses}{w.grade ? ` · grade ${w.grade}` : ''}</p>
                            {w.bouts.length === 0 ? <p className="text-slate-400">No bouts this week.</p> : (
                              <ul className="mt-0.5 space-y-0.5">{w.bouts.map((b, j) => (
                                <li key={j}>
                                  <span className={`font-bold ${b.won ? 'text-emerald-700' : 'text-red-700'}`}>{b.won ? 'W' : 'L'}</span> vs {b.opponent}
                                  <span className="text-slate-500"> · {b.oos ? 'out of state (not graded)' : `${b.opp_spot ? `#${b.opp_spot} on this board · ` : ''}${b.state_spot ? `#${b.state_spot} State` : 'not on the State board'}`} · {fmtDay(b.date)}{b.weight ? ` · at ${b.weight}` : ''}</span>
                                  {b.dir && <span className={`ml-1 font-bold ${b.won ? 'text-emerald-600' : 'text-red-600'}`}>{b.dir === 'up' ? '▲ up' : '▼ down'}</span>}
                                </li>
                              ))}</ul>
                            )}
                          </div>
                        ) })()}
                        {r.moved && <p className="mb-1.5 text-xs text-indigo-900"><span className="font-semibold">Moved {r.moved.dir} from {r.moved.from}.</span> Last ranking at {r.moved.from}: {r.moved.ranks.length ? r.moved.ranks.map(x => `#${x.rank} ${x.list}`).join(' · ') : 'not ranked'}</p>}
                        {!!r.also?.length && <p className="mb-1.5 text-xs text-slate-600"><span className="font-semibold">Teammates rated at this weight, left off (B team):</span> {r.also.map(x => `${x.name} (${RATING_SHORT} ${x.wrr.toFixed(1)}${x.team_rank ? `, No. ${x.team_rank} on the team` : ''}${x.alert ? ' — TOP 14, no open weight within two' : ''})`).join(', ')}</p>}
                        {!d || d === 'loading' ? <p className="text-xs text-slate-400">Loading…</p> : (
                          <div className="space-y-1.5">
                            {/* the week in full (Kyle 2026-12-14): rating change, record, tournament finishes, and each bout with its
                                result, WRR score, the opponent's WRR coming in, and how far above or below expected it was */}
                            <div className="border border-slate-200 bg-white p-2 text-xs">
                              <p className="font-semibold text-slate-800">
                                Since the last ranking ({fmtDay(d.record.from)} – {fmtDay(d.record.to)}): {d.record.wins}-{d.record.losses}
                                {d.rating && d.rating.change != null && <span className="ml-3 font-normal text-slate-600">{RATING_SHORT} {d.rating.last?.toFixed(2)} → {d.rating.now?.toFixed(2)} <b className={d.rating.change > 0 ? 'text-emerald-700' : d.rating.change < 0 ? 'text-red-700' : 'text-slate-500'}>({d.rating.change > 0 ? '+' : ''}{d.rating.change.toFixed(2)})</b></span>}
                                {d.week && d.week.length > 0 && <span className="ml-3 font-normal text-slate-600">average bout score <b>{((d.weekScore ?? 0) / d.week.length).toFixed(2)}</b></span>}
                              </p>
                              <p className="mt-0.5 text-slate-700"><span className="font-semibold">Tournaments:</span> {d.finishes?.length ? d.finishes.map((f, j) => <span key={j} className="mr-3">{ord(f.place)} at {f.weight} · {f.tournament}</span>) : <span className="text-slate-400">no placement on file this week</span>}</p>
                              {!d.week?.length ? <p className="mt-1 text-slate-400">No rated bouts this week.</p> : (
                                <table className="mt-1">
                                  <thead><tr>{['Date', 'Event', '', 'Result', 'Opponent', `Opp ${RATING_SHORT} coming in`, 'Expected', 'Against expected', `${RATING_SHORT} score`].map((h, j) => <th key={j} className="px-2 py-0.5 text-left font-semibold text-slate-500">{h}</th>)}</tr></thead>
                                  <tbody>
                                    {d.week.map((m, j) => (
                                      <tr key={j} className="border-t border-slate-200">
                                        <td className="px-2 py-0.5 tabular-nums text-slate-500">{fmtDay(m.date)}</td>
                                        <td className="px-2 py-0.5 text-slate-500">{m.event ?? '—'}</td>
                                        <td className={`px-2 py-0.5 font-bold ${m.won ? 'text-emerald-700' : 'text-red-700'}`}>{m.won ? 'W' : 'L'}</td>
                                        <td className="px-2 py-0.5 font-medium">{m.actual}</td>
                                        <td className="px-2 py-0.5">{m.opponent}{m.opponent_school && <span className="text-slate-400"> · {m.opponent_school}</span>}{m.opponent_whiz && <span className="text-slate-400"> · #{m.opponent_whiz.rank} {m.opponent_whiz.section}</span>}</td>
                                        <td className="px-2 py-0.5 tabular-nums">{m.opponent_wrr.toFixed(2)}</td>
                                        <td className="px-2 py-0.5 text-slate-500">{m.expected}</td>
                                        <td className={`px-2 py-0.5 font-semibold ${(m.steps ?? 0) > 0 ? 'text-emerald-600' : (m.steps ?? 0) < 0 ? 'text-red-600' : 'text-slate-400'}`}>{(m.steps ?? 0) > 0 ? `▲ better by ${m.steps} level${m.steps === 1 ? '' : 's'}` : (m.steps ?? 0) < 0 ? `▼ worse by ${-(m.steps ?? 0)} level${m.steps === -1 ? '' : 's'}` : '= as expected'}</td>
                                        <td className={`px-2 py-0.5 tabular-nums font-semibold ${(m.score ?? 0) > 0 ? 'text-emerald-700' : (m.score ?? 0) < 0 ? 'text-red-700' : 'text-slate-500'}`}>{(m.score ?? 0).toFixed(2)}</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              )}
                            </div>
                            {[['Notable wins', d.notableWins, 'text-emerald-700'], ['Notable losses', d.notableLosses, 'text-red-700']].map(([label, list, color]) => (
                              <div key={label as string} className="text-xs">
                                <span className={`font-semibold ${color}`}>{label as string} (last 20):</span>{' '}
                                {(list as Match[]).length === 0 ? <span className="text-slate-400">none</span> : (list as Match[]).map((m, j) => (
                                  <span key={j} className="mr-3">{m.actual} vs {m.opponent}{m.opponent_whiz ? ` (#${m.opponent_whiz.rank} ${m.opponent_whiz.section})` : ''} · {RATING_SHORT} {m.opponent_wrr.toFixed(1)} · {fmtDay(m.date)}</span>
                                ))}
                              </div>
                            ))}
                            {d.matches.length === 0 ? <p className="text-xs text-slate-400">No rated bouts yet.</p> : (
                              <table className="text-xs">
                                <thead><tr>{['Date', 'Opponent', 'Opp Whiz', `Opp ${RATING_SHORT}`, 'Expected', 'Actual', ''].map(h => <th key={h} className="px-2 py-0.5 text-left font-semibold text-slate-500">{h}</th>)}</tr></thead>
                                <tbody>
                                  {d.matches.map((m, j) => (
                                    <tr key={j} className="border-t border-slate-200">
                                      <td className="px-2 py-0.5 tabular-nums text-slate-500">{fmtDay(m.date)}</td>
                                      <td className="px-2 py-0.5">{m.opponent}{m.opponent_school && <span className="text-slate-400"> · {m.opponent_school}</span>}</td>
                                      <td className="px-2 py-0.5 tabular-nums">{m.opponent_whiz ? `#${m.opponent_whiz.rank} ${m.opponent_whiz.weight} ${m.opponent_whiz.section}` : '—'}</td>
                                      <td className="px-2 py-0.5 tabular-nums">{m.opponent_wrr.toFixed(1)}</td>
                                      <td className="px-2 py-0.5 text-slate-500">{m.expected}</td>
                                      <td className="px-2 py-0.5 font-medium">{m.actual}</td>
                                      <td className={`px-2 py-0.5 font-semibold ${m.vs === 'above' ? 'text-emerald-600' : m.vs === 'below' ? 'text-red-600' : 'text-slate-400'}`}>{m.vs === 'above' ? '▲ above' : m.vs === 'below' ? '▼ below' : '= as expected'}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            )}
                          </div>
                        )}
                      </td></tr>
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
          {order.length > shown.length && <button onClick={() => setShowAll(true)} className="w-full py-1.5 text-xs text-slate-500 hover:text-slate-800">Show all {order.length}</button>}
        </div>
      )}
    </div>
  )
}
