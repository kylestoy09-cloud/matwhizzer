import { createClient } from '@supabase/supabase-js'
import { writeFileSync } from 'fs'
import { replan } from '../src/lib/trackIntake/scheduleReplan'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const snap = async () => (await db.from('boys_schedule_events').select('id,key,kind,name,status,teams,host_school_id,reason').eq('season_id', 2027).limit(10000)).data!
const before = await snap()
writeFileSync('docs/migrations/backups/boys_schedule_events_before_ville_fix_20261202.json', JSON.stringify(before))
await replan(db, 'boys', { id: 2027, label: '2026-27' }, 'script:ville_fix_20261202')
const after = await snap()
const b = new Map(before.map(e => [e.id, e])), a = new Map(after.map(e => [e.id, e]))
for (const e of after) { const o = b.get(e.id); if (!o) console.log('NEW', e.status, e.name, e.reason); else if (JSON.stringify([o.teams, o.status, o.host_school_id, o.name]) !== JSON.stringify([e.teams, e.status, e.host_school_id, e.name])) console.log('CHANGED', o.status, '→', e.status, '|', o.name, '→', e.name, '|', e.reason) }
for (const e of before) if (!a.has(e.id)) console.log('GONE', e.status, e.name)
const c = (l: any[]) => l.reduce((m, e) => (m[e.status] = (m[e.status] ?? 0) + 1, m), {})
console.log('before', c(before), 'after', c(after))
