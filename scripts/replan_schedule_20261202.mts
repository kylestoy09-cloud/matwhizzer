// Re-sort the boys Schedule Import with the event-builder rules (Kyle 2026-12-01): same name on several schedules that
// day = one event, a non-school name = the event's own name, a tri / quad missing from a team's schedule → review.
// Needs docs/migrations/20261202_schedule_event_builder.sql. Prints before / after counts.
import { createClient } from '@supabase/supabase-js'
import { replan } from '../src/lib/trackIntake/scheduleReplan'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const count = async () => { const { data } = await db.from('boys_schedule_events').select('status, kind, teams').eq('season_id', 2027).limit(10000); const c: Record<string, number> = {}; for (const e of data ?? []) c[e.status] = (c[e.status] ?? 0) + 1; return { ...c, oneTeamMultis: (data ?? []).filter(e => ['tri', 'quad'].includes(e.kind) && e.teams.length <= 1).length } }
console.log('before', await count())
await replan(db, 'boys', { id: 2027, label: '2026-27' }, 'script:replan_schedule_20261202')
console.log('after ', await count())
const { data: jd } = await db.from('boys_schedule_events').select('kind, status, title, name, teams').eq('season_id', 2027).ilike('title', '%dimario%')
console.log(jd)
