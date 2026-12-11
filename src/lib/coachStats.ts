// Coach area → Stats + Downloads (Kyle 2026-12-11: "they wil also need a stat page so they can analyze the stats - also
// give them the ability to download their roster, schedule, results, or entire season"). This season's duals of one
// school, every bout from its side, and each wrestler's numbers: the record from every bout, and the scoring stats
// (takedowns, escapes, ...) from the bouts scored with a log (dual_meet_matches.bout_actions; 20261211_bout_stats.sql).
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { getWorkingSeason } from '@/lib/season-context'
import type { Program } from '@/lib/auth/coachAccess'

type Act = { period: string | number; t: number | null; by: string | null; pts: number; label: string }
export type SeasonBout = {
  dual_id: string; date: string; opponent: string; weight: number
  wrestler: string | null; wrestler_id: string | null; opp_wrestler: string | null; opp_school: string
  result: 'W' | 'L' | '—'; how: string; score: string; team_points: number; opp_team_points: number; edited: boolean; logged: boolean
}
export type SeasonDual = { id: string; date: string; opponent: string; us: number | null; them: number | null; result: 'W' | 'L' | 'T' | '—'; how: string; edited: boolean }
export type WrestlerStats = {
  id: string; name: string; weights: number[]; bouts: number; w: number; l: number
  falls: number; tf: number; md: number; dec: number; forfeits: number; other: number; lost_by_fall: number
  logged: number; td: number; td_against: number; esc: number; rev: number; back: number; back_pts: number
  pen: number; pts_for: number; pts_against: number
  // first takedowns with a time (running clock or time estimates; Kyle 2026-12-11: AFTT / AFTTGU): bout seconds summed + how many
  ftd_sum: number; ftd_n: number; ftdgu_sum: number; ftdgu_n: number
}
/** a log action's time into the bout: full regulation periods before it plus its time in its own (null: no time) */
export const boutSecond = (a: { period: string | number; t: number | null }) => {
  if (a.t == null) return null
  const p = String(a.period)
  return (p === '1' || p === '2' || p === '3' ? (Number(p) - 1) * 120 : 360) + a.t
}
/** the averages (Kyle 2026-12-11): AFTT first takedown time, AFTTGU first takedown given up, ABP back points a bout;
 *  null = n/a (no bouts scored in that much depth) */
export const averages = (w: WrestlerStats) => ({
  aftt: w.ftd_n ? Math.round(w.ftd_sum / w.ftd_n) : null,
  afttgu: w.ftdgu_n ? Math.round(w.ftdgu_sum / w.ftdgu_n) : null,
  abp: w.logged ? Math.round((w.back_pts / w.logged) * 10) / 10 : null,
})
export const clock = (s: number | null) => (s == null ? 'n/a' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`)
export type PeriodPts = { period: string; us: number; them: number }

const PERIOD_ORDER = ['1', '2', '3', 'OT', 'TB1', 'TB2', 'UTB']
const fmt = (s: number | null) => (s == null ? '' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`)
const kind = (rt: string | null) => {
  const r = (rt ?? '').toLowerCase()
  if (r.startsWith('fall')) return 'fall'
  if (r.startsWith('tf')) return 'tf'
  if (r.startsWith('md')) return 'md'
  if (r.startsWith('for')) return 'for'
  if (r.startsWith('double')) return 'dff'
  if (r.startsWith('dec') || r.startsWith('sv') || r.startsWith('tb') || r.startsWith('utb')) return 'dec'
  return 'other'
}

export async function seasonStats(program: Program, school: number) {
  const db = createSupabaseAdmin()
  const side = program === 'F' ? 'girls' : 'boys'
  const T = program === 'F' ? { dm: 'dual_meets_girls', dmm: 'dual_meet_matches_girls' } : { dm: 'dual_meets', dmm: 'dual_meet_matches' }
  const season = await getWorkingSeason(program)
  const { data: dualRows } = await db.from(T.dm).select('*').eq('season_id', season.id).or(`team1_school_id.eq.${school},team2_school_id.eq.${school}`).order('meet_date')
  const duals = dualRows ?? []
  const ids = duals.map(d => d.id as string)
  const bouts: Record<string, unknown>[] = []
  for (let i = 0; i < ids.length; i += 100) {
    const { data } = await db.from(T.dmm).select('*').in('dual_meet_id', ids.slice(i, i + 100))
    bouts.push(...(data ?? []))
  }
  const wIds = [...new Set(bouts.flatMap(b => [b.wrestler_a_id, b.wrestler_b_id]).filter(Boolean))] as string[]
  const nm = new Map<string, string>()
  for (let i = 0; i < wIds.length; i += 300) {
    const { data } = await db.from('wrestlers').select('id, first_name, last_name').in('id', wIds.slice(i, i + 300))
    for (const w of data ?? []) nm.set(w.id, `${w.first_name ?? ''} ${w.last_name ?? ''}`.trim())
  }
  const schoolIds = [...new Set(duals.flatMap(d => [d.team1_school_id, d.team2_school_id]))]
  const { data: sch } = schoolIds.length ? await db.from(`${side}_schools`).select('school_id, display_name').in('school_id', schoolIds) : { data: [] }
  const sn = new Map((sch ?? []).map(s => [s.school_id as number, s.display_name as string]))
  const dualById = new Map(duals.map(d => [d.id as string, d]))

  const outDuals: SeasonDual[] = duals.map(d => {
    const mine1 = d.team1_school_id === school
    const us = mine1 ? d.team1_score : d.team2_score, them = mine1 ? d.team2_score : d.team1_score
    return {
      id: d.id, date: d.meet_date, opponent: sn.get(mine1 ? d.team2_school_id : d.team1_school_id) ?? 'TBD', us, them,
      result: us == null || them == null ? '—' : Number(us) > Number(them) ? 'W' : Number(us) < Number(them) ? 'L' : 'T',
      how: d.live_scored ? 'Scored live' : 'Imported', edited: !!d.edited_at,
    }
  })

  const stats = new Map<string, WrestlerStats>()
  const periods = new Map<string, PeriodPts>()
  const outBouts: SeasonBout[] = []
  for (const b of bouts) {
    const d = dualById.get(b.dual_meet_id as string)
    if (!d) continue
    const weAreA = b.school_a_id === school
    const me = (weAreA ? b.wrestler_a_id : b.wrestler_b_id) as string | null
    const them = (weAreA ? b.wrestler_b_id : b.wrestler_a_id) as string | null
    const usIs1 = d.team1_school_id === school
    const ourPts = Number((usIs1 ? b.team1_points : b.team2_points) ?? 0), theirPts = Number((usIs1 ? b.team2_points : b.team1_points) ?? 0)
    const k = kind(b.result_type as string | null)
    const won = !!b.winner_id && b.winner_id === me, lost = !!b.winner_id && !!me && b.winner_id !== me
    const acts = (Array.isArray(b.bout_actions) ? b.bout_actions : null) as Act[] | null
    const score = k === 'fall' ? fmt(b.fall_time_seconds as number | null) : b.winner_score != null ? `${b.winner_score}-${b.loser_score ?? ''}` : ''
    outBouts.push({
      dual_id: d.id, date: d.meet_date, opponent: sn.get(usIs1 ? d.team2_school_id : d.team1_school_id) ?? 'TBD', weight: Number(b.weight_class),
      wrestler: me ? nm.get(me) ?? null : null, wrestler_id: me, opp_wrestler: them ? nm.get(them) ?? null : null, opp_school: sn.get((weAreA ? b.school_b_id : b.school_a_id) as number) ?? 'TBD',
      result: won ? 'W' : lost ? 'L' : '—', how: String(b.result_type ?? ''), score, team_points: ourPts, opp_team_points: theirPts, edited: !!b.edited_at, logged: !!acts?.length,
    })
    if (!me || k === 'dff') continue
    const s = stats.get(me) ?? { id: me, name: nm.get(me) ?? '', weights: [], bouts: 0, w: 0, l: 0, falls: 0, tf: 0, md: 0, dec: 0, forfeits: 0, other: 0, lost_by_fall: 0, logged: 0, td: 0, td_against: 0, esc: 0, rev: 0, back: 0, back_pts: 0, pen: 0, pts_for: 0, pts_against: 0, ftd_sum: 0, ftd_n: 0, ftdgu_sum: 0, ftdgu_n: 0 }
    stats.set(me, s)
    if (!s.weights.includes(Number(b.weight_class))) s.weights.push(Number(b.weight_class))
    s.bouts++
    if (won) { s.w++; if (k === 'fall') s.falls++; else if (k === 'tf') s.tf++; else if (k === 'md') s.md++; else if (k === 'dec') s.dec++; else if (k === 'for') s.forfeits++; else s.other++ }
    if (lost) { s.l++; if (k === 'fall') s.lost_by_fall++ }
    if (!acts?.length) continue
    s.logged++
    // the first takedown each way, when the bout was scored with times (the log is in the order it happened)
    const firstMine = acts.find(a => a.label === 'Takedown' && a.by === me), firstTheirs = acts.find(a => a.label === 'Takedown' && a.by !== me)
    const tMine = firstMine ? boutSecond(firstMine) : null, tTheirs = firstTheirs ? boutSecond(firstTheirs) : null
    if (tMine != null) { s.ftd_sum += tMine; s.ftd_n++ }
    if (tTheirs != null) { s.ftdgu_sum += tTheirs; s.ftdgu_n++ }
    for (const a of acts) {
      const ours = a.by === me
      const p = String(a.period)
      const pp = periods.get(p) ?? { period: p, us: 0, them: 0 }
      periods.set(p, pp)
      if (ours) pp.us += a.pts; else pp.them += a.pts
      if (a.label.startsWith('Fall')) continue
      if (ours) {
        s.pts_for += a.pts
        if (a.label === 'Takedown') s.td++
        else if (a.label === 'Escape') s.esc++
        else if (a.label === 'Reversal') s.rev++
        else if (a.label.startsWith('Back Points')) { s.back++; s.back_pts += a.pts }
        else if (a.label === 'Stalling' || a.label === 'Penalty') s.pen += a.pts
      } else {
        s.pts_against += a.pts
        if (a.label === 'Takedown') s.td_against++
      }
    }
  }
  return {
    season: season.label,
    duals: outDuals,
    bouts: outBouts.sort((a, b) => a.date.localeCompare(b.date) || a.weight - b.weight),
    wrestlers: [...stats.values()].map(s => ({ ...s, weights: s.weights.sort((a, b) => a - b) })).sort((a, b) => (a.weights[0] ?? 0) - (b.weights[0] ?? 0) || b.bouts - a.bouts),
    periods: [...periods.values()].sort((a, b) => PERIOD_ORDER.indexOf(a.period) - PERIOD_ORDER.indexOf(b.period)),
  }
}
