import { createClient } from '@supabase/supabase-js'
import { fetchAllRows } from '../../src/lib/fetchAllRows'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data: ev } = await fetchAllRows<any>((f, t) => db.from('boys_schedule_events').select('id, kind, status, teams, other_teams, home_school_id, away_school_id, out_of_state').eq('season_id', 2027).order('id').range(f, t))
const { data: li } = await fetchAllRows<any>((f, t) => db.from('boys_schedule_listings').select('school_id, event_id').eq('season_id', 2027).order('id').range(f, t))
const { data: loads } = await fetchAllRows<any>((f, t) => db.from('boys_schedule_loads').select('school_id').eq('season_id', 2027).order('id').range(f, t))
const loaded = new Set(loads.map((l: any) => l.school_id))
const by = new Map<string, Set<number>>(); for (const l of li) if (l.event_id) (by.get(l.event_id) ?? by.set(l.event_id, new Set()).get(l.event_id)!).add(l.school_id)
const out: Record<string, Record<string, number>> = {}
const add = (a: string, b: string) => { out[a] ??= {}; out[a][b] = (out[a][b] ?? 0) + 1 }
for (const e of ev) {
  if (e.status === 'hidden') continue
  const on = by.get(e.id) ?? new Set()
  const ours = (e.teams ?? []) as number[]
  const withSched = ours.filter(t => loaded.has(t))
  const confirmed = withSched.filter(t => on.has(t)).length
  const k = e.kind + '/' + (e.status === 'pushed' || e.status === 'ready' ? 'ready' : e.status)
  if (e.kind === 'tournament' || e.kind === 'jv') continue
  add(k, withSched.length === 0 ? 'no team has a schedule loaded' : confirmed === withSched.length ? `on every loaded team's schedule (${withSched.length})` : `on ${confirmed} of ${withSched.length} loaded teams' schedules`)
}
console.log('schools with a schedule loaded:', loaded.size)
console.log(out)
