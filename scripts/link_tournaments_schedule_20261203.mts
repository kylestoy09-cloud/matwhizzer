// Catch-up for the Tournament Hub ↔ schedule link (Kyle 2026-12-02; docs/migrations/20261203_tournament_schedule_link.sql):
// every tournament set up in the Hub for 2026-27 gets its schedule event (on the schedule), and the schedule lines feed
// those events (the re-sort, src/lib/trackIntake/scheduleReplan.ts). Dry run by default; --apply writes (events backed up).
//   npx tsx --tsconfig tsconfig.json --env-file=.env.local scripts/link_tournaments_schedule_20261203.mts [--apply]
import { createClient } from '@supabase/supabase-js'
import { writeFileSync } from 'fs'
import { replan } from '../src/lib/trackIntake/scheduleReplan'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const APPLY = process.argv.includes('--apply')
const SEASON = { id: 2027, label: '2026-27' }
const name = new Map(((await db.from('schools').select('id, display_name').limit(5000)).data ?? []).map(s => [s.id, s.display_name]))
const evs = async () => (await db.from('boys_schedule_events').select('id, key, kind, name, status, date_start, teams, tournament_id, aliases, reason').eq('season_id', SEASON.id).in('kind', ['tournament', 'dual_tournament']).limit(5000)).data ?? []
const { data: hubT } = await db.from('in_season_tournaments').select('id, name, start_date, prior_id').eq('season', SEASON.label).order('start_date')
const before = await evs()
const byT = new Map(before.filter(e => e.tournament_id).map(e => [e.tournament_id, e]))
console.log(`Hub ${SEASON.label} boys tournaments: ${hubT!.length}`)
const make = hubT!.filter(t => !byT.has(t.id)), have = hubT!.filter(t => byT.has(t.id))
console.log(`  already have a schedule event: ${have.length} → on the schedule (pushed): ${have.filter(t => byT.get(t.id)!.status !== 'pushed').map(t => `${t.name} (${byT.get(t.id)!.status})`).join('; ') || 'all already'}`)
console.log(`  get a schedule event now: ${make.length} → ${make.map(t => `${t.start_date} ${t.name}`).join('; ')}`)
console.log(`Schedule tournaments not linked to the Hub: ${before.filter(e => !e.tournament_id).length} (they wait for Kyle in the review)`)
if (!APPLY) { console.log('\nDry run. --apply to write.'); process.exit(0) }

const all = (await db.from('boys_schedule_events').select('*').eq('season_id', SEASON.id).limit(10000)).data
writeFileSync('docs/migrations/backups/boys_schedule_events_before_hub_link_20261203b.json', JSON.stringify(all))
await replan(db, 'boys', SEASON, 'script:link_tournaments_schedule_20261203')   // syncs the Hub first, then feeds the events
const after = await evs()
const aT = new Map(after.filter(e => e.tournament_id).map(e => [e.tournament_id, e]))
console.log(`\nAfter: Hub tournaments with a schedule event ${hubT!.filter(t => aT.has(t.id)).length}/${hubT!.length}; pushed ${[...aT.values()].filter(e => e.status === 'pushed').length}`)
for (const t of hubT!) { const e = aT.get(t.id); const b = byT.get(t.id); if (!e) { console.log('  NO EVENT', t.name); continue }
  const added = e.teams.filter((x: number) => !(b?.teams ?? []).includes(x)), lost = (b?.teams ?? []).filter((x: number) => !e.teams.includes(x))
  if (!b || added.length || lost.length || b.status !== e.status) console.log(`  ${t.start_date} ${t.name}: ${b ? b.status : 'new'} → ${e.status}, ${e.teams.length} teams${added.length ? ` (+${added.map((x: number) => name.get(x)).join(', ')})` : ''}${lost.length ? ` (−${lost.map((x: number) => name.get(x)).join(', ')})` : ''}`) }
const gone = before.filter(e => !after.some(a => a.id === e.id))
for (const e of gone) console.log(`  merged away / gone: ${e.date_start} ${e.name} (${e.status})`)
console.log(`Unlinked tournaments left for the review: ${after.filter(e => !e.tournament_id && e.status !== 'hidden').length}`)
