// The preseason rankings' drop-down on every ranked wrestler (Kyle 2026-12-10):
//   upperclassmen — last season's record, the last loss and where it was, District / Region / State (the place if he
//     placed, else the round he went out in), and the two best off-season finishes since last season
//   freshmen — the two best middle school finishes and the two best off-season finishes since then
// Off-season and middle school finishes come from the hubs (a prospect linked to the wrestler), ranked by the hub's
// placement score (src/lib/offseasonScore.ts). Public: the hubs' results only show here as finishes.
import type { SupabaseClient } from '@supabase/supabase-js'
import { getWorkingSeason } from '@/lib/season-context'
import { buildResume, cleanEventName } from '@/lib/h2hResume'
import { gradeAbbr } from '@/lib/personName'
import { resultText, roundLabel } from '@/lib/boutBracket'
import { medalLevelOf, type MedalLevel } from '@/lib/medals'
import { championRating, placementScore } from '@/lib/offseasonScore'

export type CardFinish = { place: string; event: string; division: string | null; when: string; weight: string | null }
export type PostLine = { level: 'District' | 'Region' | 'State'; text: string }
export type PreseasonCard =
  | { kind: 'fr'; ms: CardFinish[]; offseason: CardFinish[] }
  | { kind: 'hs'; season: string; record: string | null; lastLoss: { to: string; result: string; where: string } | null; post: PostLine[]; offseason: CardFinish[] }

const one = <T,>(x: T | T[] | null | undefined): T | null => (Array.isArray(x) ? x[0] ?? null : x ?? null)
const ord = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`
const label = (s: number) => `${s - 1}-${String(s).slice(2)}`
const md = (d: string | null) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : '')

/** a hub's finishes for the wrestler's linked prospects: pool 'mixed' = Middle School, else the side's Off-Season hub */
async function hubFinishes(db: SupabaseClient, pool: 'boys' | 'girls' | 'mixed', hub: 'ms' | 'offseason', wrestlerId: string, prospectIds: number[], after?: string | null) {
  const { data: pr } = await db.from(`${pool}_prospects`).select('id').eq('wrestler_id', wrestlerId)
  const ids = [...new Set([...(pr ?? []).map(p => p.id as number), ...prospectIds])]
  if (!ids.length) return { list: [] as (CardFinish & { score: number; date: string })[], latest: null as string | null }
  const { data: pl } = await db.from(`${pool}_hub_placements`).select('event_id, division, place, weight').in('prospect_id', ids).limit(500)
  const evIds = [...new Set((pl ?? []).map(p => p.event_id as number))]
  const { data: evs } = evIds.length ? await db.from(`${pool}_hub_events`).select('id, tournament_id, season, start_date').in('id', evIds) : { data: [] }
  const tIds = [...new Set((evs ?? []).map(e => e.tournament_id as number))]
  const { data: ts } = tIds.length ? await db.from(`${pool}_hub_tournaments`).select('id, hub, name, champion_rating, division_ratings').in('id', tIds) : { data: [] }
  const ev = new Map((evs ?? []).map(e => [e.id as number, e])), tm = new Map((ts ?? []).map(t => [t.id as number, t]))
  const list: (CardFinish & { score: number; date: string })[] = []
  let latest: string | null = null
  for (const p of pl ?? []) {
    const e = ev.get(p.event_id as number), t = e ? tm.get(e.tournament_id as number) : undefined
    if (!e || !t || t.hub !== hub) continue
    const date = (e.start_date as string | null) ?? `${e.season}-01-01`
    if (!latest || date > latest) latest = date
    if (after && date <= after) continue
    list.push({ place: ord(p.place as number), event: t.name as string, division: (p.division as string | null) ?? null, when: hub === 'ms' ? label(e.season as number) : String(e.season), weight: (p.weight as string | null) ?? null,
      score: placementScore(championRating(t as Parameters<typeof championRating>[0], p.division as string | null), p.place as number), date })
  }
  // best two by score, then the better place, then the newer
  list.sort((a, b) => b.score - a.score || parseInt(a.place) - parseInt(b.place) || b.date.localeCompare(a.date))
  return { list, latest }
}
const top2 = (l: (CardFinish & { score: number; date: string })[]): CardFinish[] => l.slice(0, 2).map(({ place, event, division, when, weight }) => ({ place, event, division, when, weight }))

export async function preseasonCard(db: SupabaseClient, g: 'M' | 'F', id: string): Promise<PreseasonCard | null> {
  const season = await getWorkingSeason(g)
  const { data: w } = await db.from('wrestlers').select('id, graduation_year, gender').eq('id', id).maybeSingle()
  if (!w) return null
  const side = g === 'F' ? 'girls' : 'boys'
  // the roster line's hub links (a freshman's prospects are linked there)
  const { data: lines } = await db.from(`${side}_season_rosters`).select('prospect_id, prospect_pool, prospect_links').eq('wrestler_id', id).eq('season_id', season.id)
  const links = (lines ?? []).flatMap(l => (l.prospect_links as { id: number; pool: string }[] | null)?.length ? (l.prospect_links as { id: number; pool: string }[]) : l.prospect_id ? [{ id: l.prospect_id as number, pool: (l.prospect_pool as string | null) ?? 'X' }] : [])
  const linked = (pool: string) => links.filter(k => k.pool === pool).map(k => k.id)
  const offPool = g === 'F' ? 'girls' : 'boys'

  if (gradeAbbr(w.graduation_year as number | null, season.id) === 'Fr') {
    const ms = await hubFinishes(db, 'mixed', 'ms', id, linked('X'))
    const off = await hubFinishes(db, offPool, 'offseason', id, linked(g), ms.latest)   // since middle school
    return { kind: 'fr', ms: top2(ms.list), offseason: top2(off.list) }
  }

  const last = season.id - 1
  const lastLabel = label(last)
  const [resume, off] = await Promise.all([buildResume(db, id), hubFinishes(db, offPool, 'offseason', id, linked(g), `${last - 1}-12-31`)])   // the off-season after last season (calendar year)
  const s = resume?.seasons.find(x => x.season === last)
  const record = s && s.all.w + s.all.l > 0 ? `${s.all.w}-${s.all.l}` : null

  // NJSIAA postseason, last season: each entry's bouts → the place, or the round he went out in
  const { data: ents } = await db.from('tournament_entries').select('id, tournament:tournaments(name, tournament_type, season_id)').eq('wrestler_id', id)
  const entries = ((ents ?? []) as unknown as { id: string; tournament: { name: string; tournament_type: string; season_id: number } | null }[])
    .map(e => ({ id: e.id, t: one(e.tournament) })).filter(e => e.t && e.t.season_id === last && medalLevelOf(e.t.tournament_type))
  type M = { round: string | null; bracket_side: string | null; win_type: string | null; winner_score: number | null; loser_score: number | null; fall_time_seconds: number | null; winner_entry_id: string | null; loser_entry_id: string | null }
  const sel = 'round, bracket_side, win_type, winner_score, loser_score, fall_time_seconds, winner_entry_id, loser_entry_id'
  const eids = entries.map(e => e.id)
  const [{ data: wins }, { data: losses }] = eids.length ? await Promise.all([db.from('matches').select(sel).in('winner_entry_id', eids), db.from('matches').select(sel).in('loser_entry_id', eids)]) : [{ data: [] }, { data: [] }]
  const LEVELS: [MedalLevel, PostLine['level']][] = [['district', 'District'], ['region', 'Region'], ['state', 'State']]
  // the order bouts happen in: championship rounds, then the consolation rounds, then the placement bouts
  const step = (m: M) => { const r = m.round ?? ''; return /_Place$/.test(r) ? 300 : r === 'F' ? 250 : /^C(\d+)$/.test(r) ? 100 + Number(r.slice(1)) * 10 : ({ R1: 1, R2: 2, QF: 3, SF: 4 } as Record<string, number>)[r] ?? 0 }
  const post: PostLine[] = []
  const postLosses: { m: M; lv: number; ent: string; event: string }[] = []
  let reached = true
  for (const [lv, name] of LEVELS) {
    const e = entries.find(x => medalLevelOf(x.t!.tournament_type) === lv)
    if (!e) { post.push({ level: name, text: reached && lv !== 'district' ? 'Did not qualify' : '—' }); reached = false; continue }
    const mine = [...((wins ?? []) as M[]).filter(m => m.winner_entry_id === e.id && m.loser_entry_id).map(m => ({ m, won: true })), ...((losses ?? []) as M[]).filter(m => m.loser_entry_id === e.id && m.winner_entry_id).map(m => ({ m, won: false }))]
    const fin = (r: string, side: string) => mine.find(b => b.m.round === r && (b.m.bracket_side === side || (side === 'championship' && !b.m.bracket_side)))
    let place: number | null = null
    const f = fin('F', 'championship'); if (f) place = f.won ? 1 : 2
    else for (const [r, p] of [['3rd_Place', 3], ['5th_Place', 5], ['7th_Place', 7]] as const) { const x = fin(r, 'consolation'); if (x) { place = x.won ? p : p + 1; break } }
    const lastBout = mine.slice().sort((a, b) => step(a.m) - step(b.m)).pop()
    const where = cleanEventName(e.t!.name)
    post.push({ level: name, text: place ? `${ord(place)} place · ${where}` : lastBout && !lastBout.won ? `Out in ${roundLabel(lastBout.m.round ?? '')} · ${where}` : mine.length ? where : `Entered · ${where}` })
    for (const b of mine) if (!b.won) postLosses.push({ m: b.m, lv: LEVELS.findIndex(x => x[0] === lv), ent: b.m.winner_entry_id!, event: where })
  }

  // the last loss: a postseason loss if he had one (the latest level, the latest round), else the latest dual / tournament loss
  let lastLoss: { to: string; result: string; where: string } | null = null
  if (postLosses.length) {
    const L = postLosses.sort((a, b) => a.lv - b.lv || step(a.m) - step(b.m)).pop()!
    const { data: oe } = await db.from('tournament_entries').select('wrestler_id, school_id').eq('id', L.ent).maybeSingle()
    lastLoss = { to: await who(db, oe?.wrestler_id as string | null, oe?.school_id as number | null), result: resultText(L.m.win_type, L.m.fall_time_seconds, L.m.winner_score, L.m.loser_score), where: `${L.event} · ${roundLabel(L.m.round ?? '')}` }
  } else {
    const girls = g === 'F'
    const [{ data: dl }, { data: tl }] = await Promise.all([
      db.from(girls ? 'dual_meet_matches_girls' : 'dual_meet_matches').select(`winner_id, wrestler_a_id, wrestler_b_id, school_a_id, school_b_id, result_type, winner_score, loser_score, fall_time_seconds, is_double_forfeit, meet:${girls ? 'dual_meets_girls' : 'dual_meets'}(season_id, meet_date, team1_school_id, team2_school_id)`).or(`wrestler_a_id.eq.${id},wrestler_b_id.eq.${id}`).not('winner_id', 'is', null).neq('winner_id', id),
      db.from(girls ? 'tournament_bouts_girls' : 'tournament_bouts').select(`winner, round, wrestler1_id, wrestler2_id, wrestler1_school_id, wrestler2_school_id, result_type, winner_score, loser_score, fall_time_seconds, event:${girls ? 'in_season_tournaments_girls' : 'in_season_tournaments'}!in_season_tournament_id(name, start_date, season)`).or(`wrestler1_id.eq.${id},wrestler2_id.eq.${id}`),
    ])
    type C = { date: string; opp: string | null; oppSchool: number | null; result: string; where: string }
    const cands: C[] = []
    for (const m of (dl ?? []) as unknown as { wrestler_a_id: string | null; wrestler_b_id: string | null; school_a_id: number | null; school_b_id: number | null; result_type: string | null; winner_score: number | null; loser_score: number | null; fall_time_seconds: number | null; is_double_forfeit: boolean; meet: { season_id: number; meet_date: string | null; team1_school_id: number | null; team2_school_id: number | null } | null }[]) {
      const meet = one(m.meet)
      if (!meet || meet.season_id !== last || m.is_double_forfeit) continue
      const meA = m.wrestler_a_id === id
      cands.push({ date: meet.meet_date ?? '', opp: meA ? m.wrestler_b_id : m.wrestler_a_id, oppSchool: meA ? m.school_b_id : m.school_a_id, result: resultText(m.result_type, m.fall_time_seconds, m.winner_score, m.loser_score), where: `Dual · ${md(meet.meet_date)}` })
    }
    for (const b of (tl ?? []) as unknown as { winner: number | null; round: string | null; wrestler1_id: string | null; wrestler2_id: string | null; wrestler1_school_id: number | null; wrestler2_school_id: number | null; result_type: string | null; winner_score: number | null; loser_score: number | null; fall_time_seconds: number | null; event: { name: string; start_date: string | null; season: string | null } | null }[]) {
      const ev = one(b.event)
      const sid = ev?.season ? parseInt(ev.season.split('-')[0], 10) + 1 : NaN
      const me1 = b.wrestler1_id === id
      if (!ev || sid !== last || b.winner == null || (me1 ? b.winner === 1 : b.winner === 2)) continue
      cands.push({ date: ev.start_date ?? '', opp: me1 ? b.wrestler2_id : b.wrestler1_id, oppSchool: me1 ? b.wrestler2_school_id : b.wrestler1_school_id, result: resultText(b.result_type, b.fall_time_seconds, b.winner_score, b.loser_score), where: `${cleanEventName(ev.name)}${b.round ? ` · ${roundLabel(b.round)}` : ''}` })
    }
    const L = cands.sort((a, b) => a.date.localeCompare(b.date)).pop()
    if (L) lastLoss = { to: await who(db, L.opp, L.oppSchool), result: L.result, where: L.where }
  }
  return { kind: 'hs', season: lastLabel, record, lastLoss, post, offseason: top2(off.list) }
}

/** "Name (School)" */
async function who(db: SupabaseClient, wid: string | null | undefined, sid: number | null | undefined) {
  const [{ data: w }, { data: s }] = await Promise.all([
    wid ? db.from('wrestlers').select('first_name, last_name').eq('id', wid).maybeSingle() : Promise.resolve({ data: null }),
    sid ? db.from('schools').select('display_name').eq('id', sid).maybeSingle() : Promise.resolve({ data: null }),
  ])
  const n = w ? `${w.first_name} ${w.last_name}`.trim() : 'Unknown'
  return s ? `${n} (${s.display_name})` : n
}
