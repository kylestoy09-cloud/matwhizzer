import { createClient } from '@supabase/supabase-js'
import { computeSnapshot } from '../../src/lib/snapshot/compute'
import { computeSnapshotGirls } from '../../src/lib/snapshot/compute-girls'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const p: any = (await computeSnapshot('2026-12-07', '2026-27', 2027, db as never)).payload
for (const r of p.state.rated_duals) console.log(`${r.away_rank ? '#' + r.away_rank + ' ' : ''}${r.away_name} (${r.away_wrr}) @ ${r.home_rank ? '#' + r.home_rank + ' ' : ''}${r.home_name} (${r.home_wrr}) = ${r.combined} · ${r.result}`)
console.log('north_i', p.north_i.rated_duals.length)
const g: any = (await computeSnapshotGirls('2026-12-07', '2026-27', 2027, db as never)).payload
for (const r of g.state.rated_duals) console.log('girls', r.away_name, '@', r.home_name, r.combined, r.result)
