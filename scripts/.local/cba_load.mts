// Kyle 2026-12-07: "can we update their schedule to include everything?" — CBA's 2026-27 schedule from its own site
// (letsgocolts.com/sport/wrestling/boys?tab=schedule), loaded as a schedule load (round 2) like any school's, then sorted.
import { createClient } from '@supabase/supabase-js'
import { writeFileSync } from 'fs'
import { replan } from '../../src/lib/trackIntake/scheduleReplan'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const season = { id: 2027, label: '2026-27' }, who = 'claude: CBA site (Kyle 2026-12-07)'
const apply = process.argv.includes('--apply')
const before = (await db.from('boys_schedule_events').select('*').eq('season_id', 2027).limit(10000)).data!
const lines = [
  ['2026-12-07', null, 'West Essex Regional, NJ @ Christian Brothers Academy, NJ', '4:00 p.m.'],
  ['2026-12-11', '2026-12-12', 'Ironman 2026, OH', '9:30 a.m.'],
  ['2026-12-16', null, 'Toms River East, NJ @ Christian Brothers Academy, NJ', '6:00 p.m.'],
  ['2026-12-19', null, 'Fab 50 Duals, NJ', '9:00 a.m.'],
  ['2026-12-29', '2026-12-30', 'Powerade, PA', '8:00 a.m.'],
  ['2027-01-02', null, 'Catholic Duals, NJ', '9:00 a.m.'],
  ['2027-01-06', null, 'Howell, NJ @ Christian Brothers Academy, NJ', '6:00 p.m.'],
  ['2027-01-14', null, 'Christian Brothers Academy, NJ @ Southern Regional, NJ', '6:30 p.m.'],
  ['2027-01-16', '2027-01-17', 'Escape the Rock, PA', '10:00 a.m.'],
  ['2027-01-20', null, 'Christian Brothers Academy, NJ @ Red Bank Catholic, NJ', '6:30 p.m.'],
  ['2027-01-29', null, 'Green Farms Academy, CT @ Christian Brothers Academy, NJ', '6:00 p.m.'],
] as const
const { data: have } = await db.from('boys_schedule_listings').select('*').eq('season_id', 2027).eq('school_id', 197)
const old = new Map((have ?? []).map(h => [`${h.date_start}|${h.raw_name}`, h]))
const now = new Date().toISOString()
const again = [], fresh = []
for (const [d, e, n, t] of lines) {
  const o = old.get(`${d}|${n}`)
  if (o) again.push({ ...o, meet_time: t, level: 'Varsity', date_end: e, last_seen: now })
  else fresh.push({ season_id: 2027, school_id: 197, date_start: d, date_end: e, raw_name: n, meet_time: t, level: 'Varsity', stream: null, first_round: 2 })
}
console.log('seen again', again.length, 'new lines', fresh.length, fresh.map(f => `${f.date_start} ${f.raw_name}`))
if (!apply) process.exit(0)
writeFileSync('docs/migrations/backups/20261207_boys_schedule_events_before_cba_load.json', JSON.stringify({ events: before, cbaListings: have }, null, 1))
let r = await db.from('boys_schedule_listings').upsert(again, { onConflict: 'id' }); if (r.error) throw r.error
r = await db.from('boys_schedule_listings').insert(fresh); if (r.error) throw r.error
r = await db.from('boys_schedule_loads').insert({ season_id: 2027, school_id: 197, track_team: 'Christian Brothers Academy (school site)', round: 2, lines: lines.length, varsity: lines.length, loaded_by: who }); if (r.error) throw r.error
await replan(db, 'boys', season, who)
const after = (await db.from('boys_schedule_events').select('*').eq('season_id', 2027).limit(10000)).data!
const b = new Map(before.map(e => [e.id, e]))
const changed = after.filter(e => !b.has(e.id) || b.get(e.id)!.status !== e.status || b.get(e.id)!.date_start !== e.date_start || JSON.stringify(b.get(e.id)!.teams) !== JSON.stringify(e.teams))
console.log('events before', before.length, 'after', after.length, 'new or changed', changed.length)
for (const e of changed) console.log(' ', b.has(e.id) ? 'CHANGED' : 'NEW', e.kind, e.status, e.date_start, e.name, b.has(e.id) ? `(was ${b.get(e.id)!.status} ${b.get(e.id)!.date_start} teams ${JSON.stringify(b.get(e.id)!.teams)})` : '', 'teams', JSON.stringify(e.teams), e.reason ?? '', e.venue_note ?? '')
const gone = before.filter(e => !after.some(a => a.id === e.id)); console.log('gone', gone.map(e => `${e.date_start} ${e.name}`))
