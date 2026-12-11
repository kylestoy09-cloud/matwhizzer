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
  | { kind: 'fr'; ms: CardFinish[]; offYear: number; offseason: CardFinish[] }
  // lastMatch (Kyle 2026-12-10, was the last loss): the last bout of his NJSIAA postseason — W/L, who, tournament · round
  | { kind: 'hs'; season: string; record: string | null; lastMatch: { won: boolean; vs: string; result: string; where: string } | null; post: PostLine[]; offYear: number; offseason: CardFinish[] }

const one = <T,>(x: T | T[] | null | undefined): T | null => (Array.isArray(x) ? x[0] ?? null : x ?? null)
const ord = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`
const label = (s: number) => `${s - 1}-${String(s).slice(2)}`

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
    // the off-season after last season (Kyle 2026-12-10: "2026 Off-Season", the same as upperclassmen)
    const offYear = season.id - 1
    const off = await hubFinishes(db, offPool, 'offseason', id, linked(g), `${offYear - 1}-12-31`)
    return { kind: 'fr', ms: top2(ms.list), offYear, offseason: top2(off.list) }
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
  const postBouts: { m: M; won: boolean; lv: number; opp: string; event: string }[] = []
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
    for (const b of mine) postBouts.push({ m: b.m, won: b.won, lv: LEVELS.findIndex(x => x[0] === lv), opp: (b.won ? b.m.loser_entry_id : b.m.winner_entry_id)!, event: where })
  }

  // the last match of his NJSIAA postseason: the latest level, the latest round
  let lastMatch: { won: boolean; vs: string; result: string; where: string } | null = null
  if (postBouts.length) {
    const L = postBouts.sort((a, b) => a.lv - b.lv || step(a.m) - step(b.m)).pop()!
    const { data: oe } = await db.from('tournament_entries').select('wrestler_id, school_id').eq('id', L.opp).maybeSingle()
    lastMatch = { won: L.won, vs: await who(db, oe?.wrestler_id as string | null, oe?.school_id as number | null), result: resultText(L.m.win_type, L.m.fall_time_seconds, L.m.winner_score, L.m.loser_score), where: `${L.event} · ${roundLabel(L.m.round ?? '')}` }
  }
  return { kind: 'hs', season: lastLabel, record, lastMatch, post, offYear: last, offseason: top2(off.list) }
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
