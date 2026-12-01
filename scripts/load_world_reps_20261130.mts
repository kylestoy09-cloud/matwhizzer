// Load the US Men's Freestyle reps (History/us_mens_freestyle_worlds_olympics_1904_2026.csv) into boys_world_events /
// _entries and match each to an NJSIAA wrestler (src/lib/world/world.ts). Dry run lists the matches; --apply saves
// (needs docs/migrations/20261130_world_results.sql). A re-load keeps Kyle's decisions.
import { createClient } from '@supabase/supabase-js'
import { readFileSync } from 'fs'
import { readRepsCsv, worldPool, worldIndex, matchRep, saveReps } from '@/lib/world/world'

const FILE = '../History/us_mens_freestyle_worlds_olympics_1904_2026.csv'
const apply = process.argv.includes('--apply')
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const reps = readRepsCsv(readFileSync(FILE, 'utf8'))
console.log(`${reps.length} reps, ${new Set(reps.map(r => r.name)).size} people, ${new Set(reps.map(r => `${r.event}|${r.year}`)).size} events`)
if (apply) { console.log(await saveReps(db, reps, 'script', 'us_mens_freestyle_worlds_olympics_1904_2026.csv')); process.exit(0) }
const pool = await worldPool(db)
console.log(`NJSIAA postseason wrestlers in the pool: ${pool.length}`)
const idx = worldIndex(pool)
const byName = new Map<string, { years: string[]; m: ReturnType<typeof matchRep>[] }>()
for (const r of reps) {
  const m = matchRep(idx, r.name, r.year, r.weight)
  if (m.status === 'none') continue
  const x = byName.get(r.name) ?? { years: [], m: [] }
  x.years.push(`${r.year} ${r.event} ${r.weight} ${r.finish}`); x.m.push(m); byName.set(r.name, x)
}
for (const [name, x] of byName) {
  const st = [...new Set(x.m.map(m => m.status))].join('/')
  const c = [...new Map(x.m.flatMap(m => m.candidates).map(c => [c.wrestler_id, c])).values()]
  console.log(`\n${st.toUpperCase()}  ${name}: ${x.years.join('; ')}`)
  for (const k of c) console.log(`     → ${k.name} (${k.schools || 'school ?'}) ${k.hs}, ${k.gap}, ${k.why}`)
}
