// Team postseason (Kyle 2026-12-03: "team post season also needs to be included - those seeds need to be properly set -
// the results will be captured in the dual import though so that intelligence needs to exist").
//   The brackets: playoff_seeds (each section / group's seeds 1–8; NP-B has a 9th for the 8 v 9 prelim).
//   The dates: season_calendar's team playoff rows (event_type team_playoff_*) for the side.
//   A dual on a playoff date between two teams seeded in the same group is that group's playoff dual (round 1 when
//   the seeds add up to 9 — 1 v 8, 4 v 5, 3 v 6, 2 v 7; later the sectional semis and final); between two groups of
//   the same classification it's a state semifinal / final. The Dual Result Import marks these (is_playoff) itself.
import { createSupabaseAdmin } from '@/lib/supabase/service'

type Db = ReturnType<typeof createSupabaseAdmin>
export type Group = { key: string; section: string; classification: string; label: string; seeds: Map<number, number>; confirmed: number }

const groupLabel = (section: string, cls: string) => (section === 'Non-Public' ? `NP-${cls}` : `${section} G${cls}`)

export async function playoffGroups(g: 'M' | 'F', seasonId: number, db: Db = createSupabaseAdmin()): Promise<Map<string, Group>> {
  const { data } = await db.from('playoff_seeds').select('section, classification, seed, school_id, confirmed').eq('season_id', seasonId).eq('gender', g).limit(2000)
  const out = new Map<string, Group>()
  for (const r of data ?? []) {
    const key = `${r.section}|${r.classification}`
    const grp = out.get(key) ?? { key, section: r.section, classification: r.classification, label: groupLabel(r.section, r.classification), seeds: new Map(), confirmed: 0 }
    if (r.school_id != null) grp.seeds.set(r.seed, r.school_id)
    if (r.confirmed) grp.confirmed++
    out.set(key, grp)
  }
  return out
}

/** the side's team playoff dates (season_calendar) */
export async function playoffDates(g: 'M' | 'F', seasonId: number, db: Db = createSupabaseAdmin()): Promise<string[]> {
  const { data } = await db.from('season_calendar').select('event_date, event_type, gender').eq('season_id', seasonId).like('event_type', 'team_playoff%')
  return [...new Set((data ?? []).filter(r => r.gender == null || r.gender === g).map(r => r.event_date as string))].sort()
}

/** a dual between a and b: which playoff game it is, if any (on a playoff date) */
export function classifyPlayoff(groups: Map<string, Group>, a: number, b: number): { group: Group; round: string } | null {
  const where = (s: number) => { for (const grp of groups.values()) for (const [seed, id] of grp.seeds) if (id === s) return { grp, seed }; return null }
  const x = where(a), y = where(b)
  if (!x || !y) return null
  if (x.grp.key === y.grp.key) {
    const sum = x.seed + y.seed
    return { group: x.grp, round: sum === 17 ? 'prelim (8 v 9)' : sum === 9 ? `round 1 (${Math.min(x.seed, y.seed)} v ${Math.max(x.seed, y.seed)})` : `sectional semifinal / final (${Math.min(x.seed, y.seed)} v ${Math.max(x.seed, y.seed)})` }
  }
  if (x.grp.classification === y.grp.classification && (x.grp.section === 'Non-Public') === (y.grp.section === 'Non-Public')) return { group: x.grp, round: `state semifinal / final (${x.grp.label} v ${y.grp.label})` }
  return null
}

export type GroupResult = { label: string; key: string; seeds: { seed: number; school: string }[]; confirmed: number; games: { date: string; id: string; text: string; round: string; marked: boolean }[]; champion: string | null }

/** each bracket: its seeds and the playoff duals found so far (marked, or found by date + seeds) */
export async function teamResults(g: 'M' | 'F', seasonId: number, db: Db = createSupabaseAdmin()): Promise<{ dates: string[]; groups: GroupResult[] }> {
  const [groups, dates] = await Promise.all([playoffGroups(g, seasonId, db), playoffDates(g, seasonId, db)])
  const ids = [...new Set([...groups.values()].flatMap(x => [...x.seeds.values()]))]
  const { data: sch } = ids.length ? await db.from('schools').select('id, display_name').in('id', ids) : { data: [] }
  const nm = new Map((sch ?? []).map(s => [s.id as number, s.display_name as string]))
  const dm = g === 'F' ? 'dual_meets_girls' : 'dual_meets'
  const { data: meets } = await db.from(dm).select('id, meet_date, team1_school_id, team2_school_id, team1_score, team2_score, is_playoff').eq('season_id', seasonId).or(`is_playoff.eq.true${dates.length ? `,meet_date.in.(${dates.join(',')})` : ''}`).order('meet_date').limit(2000)
  const out: GroupResult[] = [...groups.values()].sort((a, b) => a.label.localeCompare(b.label)).map(grp => {
    const games = (meets ?? []).flatMap(m => {
      const c = m.team1_school_id && m.team2_school_id ? classifyPlayoff(groups, m.team1_school_id, m.team2_school_id) : null
      if (!c || c.group.key !== grp.key || c.round.startsWith('state')) return []
      const w = (m.team1_score ?? 0) >= (m.team2_score ?? 0) ? m.team1_school_id : m.team2_school_id
      return [{ date: m.meet_date, id: m.id, round: c.round, marked: !!m.is_playoff, winner: m.team1_score == null ? null : w,
        text: `${nm.get(m.team1_school_id) ?? '?'} ${m.team1_score ?? ''} – ${m.team2_score ?? ''} ${nm.get(m.team2_school_id) ?? '?'}` }]
    })
    // an 8-team section is 7 games (4 + 2 + 1; NP-B's prelim makes 8): its last is the final
    const last = games[games.length - 1]
    const done = games.length >= (grp.seeds.size > 8 ? 8 : 7)
    return { label: grp.label, key: grp.key, confirmed: grp.confirmed, seeds: [...grp.seeds].sort((a, b) => a[0] - b[0]).map(([seed, id]) => ({ seed, school: nm.get(id) ?? `school ${id}` })),
      games: games.map(({ winner: _w, ...x }) => x), champion: done && last?.winner ? nm.get(last.winner) ?? null : null }
  })
  return { dates, groups: out }
}
