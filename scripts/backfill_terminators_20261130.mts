// Fills postseason_terminators for every season on file, both genders (src/lib/terminators.ts). Needs
// docs/migrations/20261130_postseason_terminators.sql. Safe to rerun (each season's rows are replaced).
import { createClient } from '@supabase/supabase-js'
import { refreshTerminators } from '../src/lib/terminators'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
for (const g of ['M', 'F'] as const) {
  const { data } = await db.from('tournaments').select('season_id').eq('gender', g).in('tournament_type', ['districts', 'regions', 'girls_regions', 'boys_state', 'girls_state']).limit(10000)
  const seasons = [...new Set((data ?? []).map(t => t.season_id as number))].sort()
  const t = Date.now()
  console.log(g, seasons.join(' '), await refreshTerminators(db as never, g, seasons), `${((Date.now() - t) / 1000).toFixed(0)}s`)
}
