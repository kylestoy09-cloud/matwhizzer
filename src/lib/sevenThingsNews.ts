// A profile's News (Kyle 2026-12-09: "create a second tab called news. this is where tagged items from 7 things will go"):
// every 7 Things item that tags the wrestler (or school), from the editions that are out — newest first, each with its
// edition, tab and place, the item as the site shows it, and a link to the edition. Rows: {g}_seven_things_tags (rebuilt
// on every hub save); the item's words come from the edition itself, so an edit after publishing shows here too.
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { getWorkingSeason } from '@/lib/season-context'
import { rankingLists } from '@/lib/publicRankings'
import { linkTags, ordinals, plain, publicShape, table, type Edition, type Side } from '@/lib/sevenThingsShared'

export type NewsItem = { kind?: 'seven'; editionId: string; title: string; issue: number | null; date: string; tab: string; place: number; html: string; href: string }
// a weekly ranking edition he's on (Kyle 2026-12-09: "if a wrestler shows up on a weekly ranking edition, add that to the
// news as well. the line can just show 16th in the South's 157 rankings with a link to the entire south rankings")
export type RankNews = { kind: 'rank'; date: string; week: number; lines: { text: string; href: string }[]; team?: boolean }
export type ProfileNewsItem = (NewsItem & { kind?: 'seven' }) | RankNews

export async function sevenThingsNews(g: Side, kind: 'wrestler' | 'school', id: string | number): Promise<NewsItem[]> {
  const db = createSupabaseAdmin()
  const T = `${g === 'F' ? 'girls' : 'boys'}_seven_things_tags`
  const { data: rows, error } = await db.from(T).select('edition_id, tab_key, box').eq(kind === 'school' ? 'school_id' : 'wrestler_id', id)
  if (error || !rows?.length) return []
  const now = new Date()
  const { data: eds } = await db.from(table(g)).select('*').in('id', [...new Set(rows.map(r => r.edition_id as string))])
    .eq('status', 'scheduled').lte('publish_at', now.toISOString())
  const byId = new Map(((eds ?? []) as Edition[]).map(e => [e.id, e]))
  const side = g === 'F' ? 'girls' : 'boys'
  const out: NewsItem[] = []
  const seen = new Set<string>()
  for (const r of rows) {
    const e = byId.get(r.edition_id as string), key = `${r.edition_id}|${r.tab_key}|${r.box}`
    if (!e || seen.has(key)) continue
    seen.add(key)
    const t = e.tabs.find(x => x.key === r.tab_key && x.on)
    // box is the box's number in the hub, 1–7 (syncTagRows in src/lib/sevenThings.ts), not its index
    const box = Number(r.box) - 1, html = box >= 0 ? t?.things[box] : undefined
    if (!t || !html || !plain(html)) continue
    const pub = publicShape(e, g, now)
    // its number as the edition shows it: empty boxes don't show, so the filled ones are numbered in order
    // (a box with only a picture shows too, so it counts — Kyle 2026-12-18)
    const place = t.things.slice(0, box + 1).filter((x, i) => plain(x) || (t.photos?.[i]?.length ?? 0) > 0).length
    out.push({ editionId: e.id, title: pub.title, issue: pub.issue, date: pub.date, tab: t.label, place, html: ordinals(linkTags(html, t.tags?.[box], g)), href: `/${side}/insight/daily-report?date=${pub.date}` })
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || a.place - b.place)
}

const ordinal = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? 'th'}`
// "the South's", "the State's", "North I's", "Region 8's"
const whose = (list: string) => (['State', 'North', 'South', 'Central'].includes(list) ? `the ${list}'s` : `${list}'s`)
const LEVEL_ORDER = ['state', 'section', 'region', 'district']

/** the published weekly rankings (this season) a wrestler is on, top 25: a news item per week, a line per list he's on —
 *  State, his section, region, district; each weight and pound for pound — each linking to that whole list that week */
export async function rankingNews(g: Side, wrestlerId: string): Promise<RankNews[]> {
  const db = createSupabaseAdmin()
  const season = await getWorkingSeason(g)
  const { data: weeks } = await db.from('individual_ranking_weeks').select('id, week_number, published_at').eq('gender', g).eq('season_id', season.id).not('published_at', 'is', null)
  if (!weeks?.length) return []
  const { data: rows } = await db.from('individual_rankings').select('week_id, stage, stage_entity, weight_class, manual_rank').eq('wrestler_id', wrestlerId).eq('gender', g)
    .in('week_id', weeks.map(w => w.id as number)).in('stage', LEVEL_ORDER).not('manual_rank', 'is', null).lte('manual_rank', 25)
  const side = g === 'F' ? 'girls' : 'boys'
  const out: RankNews[] = []
  for (const w of weeks) {
    const mine = (rows ?? []).filter(r => r.week_id === w.id)
      .sort((a, b) => LEVEL_ORDER.indexOf(a.stage as string) - LEVEL_ORDER.indexOf(b.stage as string) || Number(a.weight_class) - Number(b.weight_class))
    if (!mine.length) continue
    out.push({
      kind: 'rank', week: w.week_number as number,
      date: new Date(w.published_at as string).toLocaleDateString('en-CA', { timeZone: 'America/New_York' }),
      lines: mine.map(r => {
        const stage = r.stage as string, ent = String(r.stage_entity)
        const list = stage === 'state' ? 'State' : stage === 'region' ? `Region ${ent}` : stage === 'district' ? `District ${ent}` : ent
        const level = stage === 'state' ? 'State' : stage === 'section' ? 'Section' : stage === 'region' ? 'Region' : 'District'
        const wt = Number(r.weight_class)
        return {
          text: `${ordinal(Number(r.manual_rank))} in ${whose(list)} ${wt ? wt : 'pound-for-pound'} rankings`,
          href: `/${side}/insight/rankings?tab=season&week=${w.id}&level=${level}&list=${encodeURIComponent(list)}&wt=${wt}`,
        }
      }),
    })
  }
  return out
}

/** the profile's News: 7 Things items and weekly rankings together, newest first */
export async function profileNews(g: Side, wrestlerId: string): Promise<ProfileNewsItem[]> {
  const [seven, ranks] = await Promise.all([sevenThingsNews(g, 'wrestler', wrestlerId).catch(() => []), rankingNews(g, wrestlerId).catch(() => [])])
  // a 7 Things item and a ranking week on the same day: the 7 Things first
  return [...seven, ...ranks].sort((a, b) => b.date.localeCompare(a.date) || (a.kind === 'rank' ? 1 : 0) - (b.kind === 'rank' ? 1 : 0))
}

/** a school's weekly team rankings (Kyle 2026-12-09: "the only rankings schools get are team rankings"): a news item per
 *  published week it's in the top 25 of, a line per list — State, its section and (boys) its group, as the public Season
 *  tab lists them */
export async function teamRankingNews(g: Side, schoolId: number): Promise<RankNews[]> {
  const db = createSupabaseAdmin()
  const season = await getWorkingSeason(g)
  const { data: weeks } = await db.from('individual_ranking_weeks').select('id, week_number, published_at').eq('gender', g).eq('season_id', season.id).not('published_at', 'is', null)
  if (!weeks?.length) return []
  const order = rankingLists(g).team   // State, the sections, and the boys' groups (Kyle 2026-12-09)
  const { data: lists } = await db.from('team_ranking_lists').select('week_id, list, school_ids').eq('gender', g).eq('season_id', season.id).in('week_id', weeks.map(w => w.id as number)).in('list', order)
  const side = g === 'F' ? 'girls' : 'boys'
  const out: RankNews[] = []
  for (const w of weeks) {
    const lines = (lists ?? []).filter(l => l.week_id === w.id).sort((a, b) => order.indexOf(a.list as string) - order.indexOf(b.list as string)).flatMap(l => {
      const at = ((l.school_ids ?? []) as number[]).slice(0, 25).indexOf(schoolId)
      return at < 0 ? [] : [{ text: `${ordinal(at + 1)} in ${whose(l.list as string)} team rankings`, href: `/${side}/insight/rankings?tab=season&week=${w.id}&kind=team&list=${encodeURIComponent(l.list as string)}` }]
    })
    if (lines.length) out.push({ kind: 'rank', team: true, week: w.week_number as number, date: new Date(w.published_at as string).toLocaleDateString('en-CA', { timeZone: 'America/New_York' }), lines })
  }
  return out
}

/** a school profile's News: the 7 Things items that tag the school and its weekly team rankings, newest first. tagId: the
 *  school the page is (tags link there); rankId: the program the rankings list (a co-op's lead school) */
export async function schoolNews(g: Side, tagId: number, rankId: number): Promise<ProfileNewsItem[]> {
  const [seven, ranks] = await Promise.all([sevenThingsNews(g, 'school', tagId).catch(() => []), teamRankingNews(g, rankId).catch(() => [])])
  return [...seven, ...ranks].sort((a, b) => b.date.localeCompare(a.date) || (a.kind === 'rank' ? 1 : 0) - (b.kind === 'rank' ? 1 : 0))
}
