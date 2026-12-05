// Team rankings (Kyle 2026-12-05): "rankings is driven off of team wrestler quality which is based on team wrr ... sorted
// by state, section, group". Team WRR = "the average of the top 14 wrestlers on the team": the 14 best ratings on the
// school's roster this season, added up and divided by 14 (a school with fewer than 14 rated counts the empty spots as 0).
// Roster: the season's confirmed Track roster, or last season's rolled over with the transfers (src/lib/rolledRoster.ts).
// Lists (boys): State; North I, North II, Central, South (a Non-Public school by its locale section, as Whiz Rank);
// Group 1–5 statewide (public schools); Non-Public A, Non-Public B. 25 each. Each list starts from Kyle's saved order,
// else the previous week's saved order, else team WRR; one set per ranking week (week 1 = the preseason edition);
// storage team_ranking_lists.
import type { SupabaseClient } from '@supabase/supabase-js'
import { seasonRosters } from '@/lib/rolledRoster'
import { schoolSections, WHIZ_SECTIONS, type Side } from '@/lib/whizRank'
import { getWorkingSeason } from '@/lib/season-context'
import type { createSupabaseAdmin } from '@/lib/supabase/service'

export const TEAM_TOP = 25
export const TEAM_LINEUP = 14
const seasonLabel = (id: number) => `${id - 1}-${String(id).slice(2)}`

export function teamLists(g: Side): string[] {
  if (g === 'F') return ['State', ...WHIZ_SECTIONS.F]
  return ['State', ...WHIZ_SECTIONS.M, 'Group 1', 'Group 2', 'Group 3', 'Group 4', 'Group 5', 'Non-Public A', 'Non-Public B']
}

export type TeamRow = {
  school_id: number; school: string; section: string | null; group: string | null
  team_wrr: number; rated: number; top: { wrestler_id: string; name: string; wrr: number; weight: string | null }[]
  rank: number | null; prev_rank: number | null; wrr_rank: number
}
export type TeamPeriod = { week_id: number; label: string; saved: string[] }

/** Each ranking week; `saved` = the lists saved for it */
export async function teamPeriods(db: SupabaseClient, g: Side): Promise<{ seasonId: number; periods: TeamPeriod[]; tableMissing: boolean }> {
  const season = await getWorkingSeason(g)
  const { data: weeks } = await db.from('individual_ranking_weeks').select('id, week_number, week_date').eq('season_id', season.id).eq('gender', g).order('week_number')
  const { data: saved, error } = await db.from('team_ranking_lists').select('week_id, list').eq('gender', g).eq('season_id', season.id)
  const by = new Map<number, string[]>()
  for (const r of saved ?? []) by.set(r.week_id, [...(by.get(r.week_id) ?? []), r.list])
  const fmt = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  return {
    seasonId: season.id, tableMissing: !!error && /team_ranking_lists/.test(error.message),
    // Kyle 2026-12-05: "week 1 will be the preseason edition" — no separate preseason list
    periods: (weeks ?? []).map(w => ({ week_id: w.id as number, label: `Wk ${w.week_number} · ${fmt(w.week_date as string)}${w.week_number === 1 ? ' (preseason)' : ''}`, saved: by.get(w.id as number) ?? [] })),
  }
}

/** Every NJ school's team WRR this season (with its top 14) */
async function allTeams(db: SupabaseClient, g: Side, seasonId: number) {
  const [rosters, sections, { data: schools }] = await Promise.all([
    seasonRosters(g, seasonId, null, db as ReturnType<typeof createSupabaseAdmin>),
    schoolSections(db, g),
    db.from('schools').select('id, display_name, section, classification').eq('is_nj', true),
  ])
  const ids = [...new Set([...rosters.values()].flatMap(r => [...r.wrestlers]))]
  const wrr = new Map<string, { v: number; weight: string | null }>()
  for (let i = 0; i < ids.length; i += 300) {
    const { data, error } = await db.from('wrestler_hammer_scores').select('wrestler_id, hammer_score, weight_class').eq('season', seasonLabel(seasonId)).eq('gender', g).in('wrestler_id', ids.slice(i, i + 300))
    if (error) throw new Error(`wrestler_hammer_scores: ${error.message}`)
    for (const r of data ?? []) wrr.set(r.wrestler_id as string, { v: Number(r.hammer_score) || 0, weight: r.weight_class as string | null })
  }
  const names = new Map<string, string>()
  for (let i = 0; i < ids.length; i += 300) {
    const { data } = await db.from('wrestlers').select('id, first_name, last_name, suffix').in('id', ids.slice(i, i + 300))
    for (const w of data ?? []) names.set(w.id as string, [w.first_name, w.last_name, w.suffix].filter(Boolean).join(' '))
  }
  const out: Omit<TeamRow, 'rank' | 'prev_rank' | 'wrr_rank'>[] = []
  for (const s of schools ?? []) {
    const r = rosters.get(s.id as number)
    if (!r) continue
    const top = [...r.wrestlers].filter(w => wrr.has(w)).map(w => ({ wrestler_id: w, name: names.get(w) ?? '—', wrr: wrr.get(w)!.v, weight: wrr.get(w)!.weight }))
      .sort((a, b) => b.wrr - a.wrr).slice(0, TEAM_LINEUP)
    const np = s.section === 'Non-Public'
    out.push({
      school_id: s.id as number, school: s.display_name as string, section: sections.get(s.id as number) ?? null,
      group: s.classification ? (np ? `Non-Public ${s.classification}` : `Group ${s.classification}`) : null,
      team_wrr: Math.round(top.reduce((a, t) => a + t.wrr, 0) / TEAM_LINEUP * 100) / 100, rated: top.length, top,
    })
  }
  return out
}

async function savedOrder(db: SupabaseClient, g: Side, seasonId: number, weekId: number, list: string): Promise<number[] | null> {
  const { data } = await db.from('team_ranking_lists').select('school_ids').eq('gender', g).eq('season_id', seasonId).eq('week_id', weekId).eq('list', list).maybeSingle()
  return (data?.school_ids as number[] | undefined) ?? null
}

/** The week before this one (week 1, the preseason edition, has none) */
async function previousPeriod(db: SupabaseClient, g: Side, seasonId: number, weekId: number): Promise<number | null> {
  const { data: weeks } = await db.from('individual_ranking_weeks').select('id, week_number').eq('season_id', seasonId).eq('gender', g).order('week_number')
  const i = (weeks ?? []).findIndex(w => w.id === weekId)
  return i <= 0 ? null : (weeks![i - 1].id as number)
}

export async function teamBoard(db: SupabaseClient, g: Side, weekId: number, list: string) {
  const season = await getWorkingSeason(g)
  const teams = (await allTeams(db, g, season.id)).filter(t => list === 'State' || t.section === list || t.group === list)
    .sort((a, b) => b.team_wrr - a.team_wrr)
  const prevId = await previousPeriod(db, g, season.id, weekId)
  const [saved, prev] = await Promise.all([savedOrder(db, g, season.id, weekId, list), prevId == null ? null : savedOrder(db, g, season.id, prevId, list)])
  const base = saved ?? prev
  const pos = new Map((base ?? []).map((id, i) => [id, i]))
  const prevPos = new Map((prev ?? []).map((id, i) => [id, i + 1]))
  const wrrRank = new Map(teams.map((t, i) => [t.school_id, i + 1]))
  const ordered = [...teams].sort((a, b) => {
    const pa = pos.get(a.school_id), pb = pos.get(b.school_id)
    if (pa != null && pb != null) return pa - pb
    if (pa != null) return -1
    if (pb != null) return 1
    return b.team_wrr - a.team_wrr
  })
  const rows: TeamRow[] = ordered.map((t, i) => ({ ...t, rank: i < TEAM_TOP ? i + 1 : null, prev_rank: prevPos.get(t.school_id) ?? null, wrr_rank: wrrRank.get(t.school_id)! }))
  return { list, week_id: weekId, rows, source: saved ? 'saved' : prev ? 'previous week' : 'team WRR', saved: !!saved }
}

export async function saveTeamList(db: SupabaseClient, g: Side, weekId: number, list: string, order: number[], who: string | null) {
  if (!teamLists(g).includes(list)) throw new Error(`Unknown list ${list}`)
  const season = await getWorkingSeason(g)
  const ids = [...new Set(order.map(Number))].filter(Number.isFinite).slice(0, TEAM_TOP)
  const teams = new Map((await allTeams(db, g, season.id)).map(t => [t.school_id, t.team_wrr]))
  const { error } = await db.from('team_ranking_lists').upsert({
    gender: g, season_id: season.id, week_id: weekId, list, school_ids: ids,
    team_wrr: Object.fromEntries(ids.map(id => [id, teams.get(id) ?? null])), saved_by: who, saved_at: new Date().toISOString(),
  }, { onConflict: 'gender,season_id,week_id,list' })
  if (error) throw new Error(/team_ranking_lists/.test(error.message) ? 'Run docs/migrations/20261205_team_ranking_lists.sql first' : error.message)
  return { saved: ids.length }
}
