// A school's scheduled events for a season (Kyle 2026-12-02, season turnover: "the school profile needs to show this
// season and the updated roster and schedules"): the events Kyle pushed in the Schedule Import that list the school —
// duals, tris / quads (with the school's own pairings from the review) and tournaments. The Schedule tab shows them
// beside the results and drops each one once its result is in (a dual: same date, same opponent; a tournament: its
// bouts). Server key: the schedule tables are service-role only.
import { createSupabaseAdmin } from '@/lib/supabase/service'

export type UpcomingSchool = { id: number; display_name: string; logo_url: string | null; header_background: string | null }
export type UpcomingEvent = {
  id: string
  kind: 'dual' | 'tri' | 'quad' | 'tournament' | 'dual_tournament' | 'jamboree'
  label: string                       // a tri / quad: its own name, else "<Host> Tri"; a tournament: its name
  date: string; dateEnd: string | null; time: string | null
  where: 'home' | 'away' | 'neutral' | null   // a dual: home / away; a tri / quad: home when the school hosts
  opponents: UpcomingSchool[]         // a dual: the other team; a tri / quad: the school's pairings
  others: string[]                    // teams not in our school list (out of state), as the schedule page shows them
  tournamentId: string | null
  cards: Record<number, string>       // opponent school id → its match card id (a dual: the event; a tri / quad: the pairing)
}

const KIND_WORD: Record<string, string> = { tri: 'Tri', quad: 'Quad' }

export async function loadSchoolUpcoming(schoolId: number, g: 'M' | 'F', seasonId: number): Promise<UpcomingEvent[]> {
  const side = g === 'F' ? 'girls' : 'boys'
  const db = createSupabaseAdmin()
  const { data: evs, error } = await db.from(`${side}_schedule_events`)
    .select('id, kind, name, title, date_start, date_end, meet_time, home_school_id, host_school_id, tournament_id, teams, other_teams')
    .eq('season_id', seasonId).eq('status', 'pushed').contains('teams', [schoolId])
    .order('date_start')
  if (error || !evs?.length) return []

  // the school's pairings inside its tris / quads (set in the review)
  const groupIds = evs.filter(e => e.kind === 'tri' || e.kind === 'quad').map(e => e.id)
  const pairs = new Map<string, number[]>()
  const pairCard = new Map<string, string>()   // `${event}|${opp}` → matchup id
  if (groupIds.length) {
    const { data: mu } = await db.from(`${side}_schedule_matchups`).select('id, event_id, school_a, school_b, status')
      .in('event_id', groupIds).or(`school_a.eq.${schoolId},school_b.eq.${schoolId}`)
    for (const m of mu ?? []) {
      const opp = m.school_a === schoolId ? m.school_b : m.school_a
      if (opp != null && m.status !== 'didnt_happen') { pairs.set(m.event_id, [...(pairs.get(m.event_id) ?? []), opp]); pairCard.set(`${m.event_id}|${opp}`, m.id) }
    }
  }

  const ids = new Set<number>()
  for (const e of evs) { for (const t of (e.teams ?? []) as number[]) ids.add(t); if (e.host_school_id) ids.add(e.host_school_id) }
  const schools = new Map<number, UpcomingSchool>()
  const all = [...ids]
  for (let i = 0; i < all.length; i += 300) {
    const { data: s } = await db.from('schools').select('id, display_name, logo_url, header_background').in('id', all.slice(i, i + 300))
    for (const r of s ?? []) schools.set(r.id, r as UpcomingSchool)
  }
  const sch = (id: number) => schools.get(id)

  return evs.map(e => {
    const teams = ((e.teams ?? []) as number[])
    const others = (e.other_teams ?? []) as string[]
    const base = { id: e.id, kind: e.kind, date: e.date_start, dateEnd: e.date_end, time: e.meet_time, others, tournamentId: e.tournament_id, cards: {} as Record<number, string> }
    if (e.kind === 'dual') {
      const opp = teams.filter(t => t !== schoolId).map(sch).filter((x): x is UpcomingSchool => !!x)
      const where = e.home_school_id == null ? 'neutral' : e.home_school_id === schoolId ? 'home' : 'away'
      for (const o of opp) base.cards[o.id] = e.id
      return { ...base, label: e.name, where, opponents: opp } as UpcomingEvent
    }
    if (e.kind === 'tri' || e.kind === 'quad') {
      const host = e.host_school_id ? sch(e.host_school_id) : undefined
      // a named tri / quad keeps its name; otherwise the host's (Kyle 2026-12-02: "the host team tri"); no host yet: TBD
      const label = e.title ?? (host ? `${host.display_name} ${KIND_WORD[e.kind]}` : `${KIND_WORD[e.kind]} · host TBD`)
      const opp = (pairs.get(e.id) ?? teams.filter(t => t !== schoolId)).map(sch).filter((x): x is UpcomingSchool => !!x)
      for (const o of opp) { const c = pairCard.get(`${e.id}|${o.id}`); if (c) base.cards[o.id] = c }
      return { ...base, label, where: e.host_school_id === schoolId ? 'home' : e.host_school_id ? 'away' : null, opponents: opp } as UpcomingEvent
    }
    return { ...base, label: e.name, where: null, opponents: [] } as UpcomingEvent
  })
}
