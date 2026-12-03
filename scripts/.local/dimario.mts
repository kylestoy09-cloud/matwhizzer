import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data: sc } = await db.from('schools').select('id, display_name').in('display_name', ['JFK-Iselin','John F. Kennedy','North Brunswick','North Brunswick Township','Perth Amboy','South River']); console.log(sc)
const { data: li } = await db.from('boys_schedule_listings').select('school_id, date_start, raw_name, event_id, level').ilike('raw_name', '%dimario%')
console.log(li)
const ev = [...new Set((li ?? []).map(l => l.event_id).filter(Boolean))]
const { data: e } = await db.from('boys_schedule_events').select('id, key, kind, name, date_start, status, reason, teams, other_teams, host_school_id, home_school_id, away_school_id, aliases').in('id', ev)
console.log(JSON.stringify(e, null, 1))
const dates = [...new Set((li ?? []).map(l => l.date_start))]
const ids = (sc ?? []).map(s => s.id)
const { data: same } = await db.from('boys_schedule_listings').select('school_id, date_start, raw_name, event_id').in('date_start', dates).in('school_id', ids)
console.log('those schools that day:', same)
