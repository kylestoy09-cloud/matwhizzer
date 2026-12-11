// Coach area → Schedule helpers (Kyle 2026-12-11; /api/coach/schedule)
import { createSupabaseAdmin } from '@/lib/supabase/service'

export type CoachEvent = {
  id: string; kind: string; name: string; title: string | null; date_start: string; date_end: string | null; meet_time: string | null
  home_school_id: number | null; away_school_id: number | null; host_school_id: number | null; teams: number[]; other_teams: string[]
  added_by_school: number | null
}

/** how the event reads from this school's side: "vs. Kingsway", "@ Kingsway", "Quad at Piscataway", a tournament's name */
export function eventLabel(e: CoachEvent, school: number, names: Map<number, string>) {
  const others = [...e.teams.filter(t => t !== school).map(t => names.get(t) ?? 'TBD'), ...e.other_teams]
  if (e.kind === 'dual') {
    const them = others[0] ?? 'TBD'
    return e.home_school_id === school ? `vs. ${them}` : e.home_school_id != null ? `@ ${them}` : `vs. ${them} (neutral)`
  }
  if (e.kind === 'tri' || e.kind === 'quad') {
    const word = e.kind === 'tri' ? 'Tri' : 'Quad'
    const at = e.host_school_id === school ? 'home' : e.host_school_id != null ? `at ${names.get(e.host_school_id) ?? 'TBD'}` : ''
    return `${e.title ?? word}${at ? ` (${at})` : ''}: ${others.join(', ')}`
  }
  return e.title ?? e.name
}

/** events another school's coach put on this school's schedule that this coach hasn't confirmed or disputed */
export async function eventsToCheck(schoolId: number, program: 'M' | 'F', seasonId: number) {
  const db = createSupabaseAdmin()
  const evT = program === 'F' ? 'girls_schedule_events' : 'boys_schedule_events'
  const { data: evs, error } = await db.from(evT).select('id, added_by_school').eq('season_id', seasonId).eq('status', 'pushed').contains('teams', [schoolId]).not('added_by_school', 'is', null).neq('added_by_school', schoolId)
  if (error || !evs?.length) return 0
  const { data: done } = await db.from('school_change_requests').select('event_id').eq('kind', 'schedule').eq('school_id', schoolId).eq('program', program).in('event_id', evs.map(e => e.id))
  const seen = new Set((done ?? []).map(d => d.event_id))
  return evs.filter(e => !seen.has(e.id)).length
}

/** the two schools of a match card (a dual event, or one pairing of a tri / quad); null when it isn't one */
export async function cardSchools(program: 'M' | 'F', card: string): Promise<number[] | null> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(card)) return null
  const side = program === 'F' ? 'girls' : 'boys'
  const db = createSupabaseAdmin()
  const { data: m } = await db.from(`${side}_schedule_matchups`).select('school_a, school_b').eq('id', card).maybeSingle()
  if (m) return [m.school_a, m.school_b]
  const { data: e } = await db.from(`${side}_schedule_events`).select('kind, teams').eq('id', card).maybeSingle()
  return e?.kind === 'dual' ? (e.teams as number[]) : null
}
