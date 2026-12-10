import { createClient } from '@supabase/supabase-js'
import { computeSnapshot } from '../../src/lib/snapshot/compute'
import { computeSnapshotGirls } from '../../src/lib/snapshot/compute-girls'
import { tabScope } from '../../src/lib/sevenThings'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const gs: any = await tabScope(db as never, 'M', 2027, 'group:3')
const b: any = (await computeSnapshot('2026-12-07', '2026-27', 2027, db as never, undefined, [gs.extra])).payload
for (const k of ['state', 'north_i', 'south']) console.log('boys', k, b[k].top25_teams.length, JSON.stringify(b[k].top25_teams.slice(0, 2)))
console.log('boys group 3', b.extra['group:3'].top25_teams.length, JSON.stringify(b.extra['group:3'].top25_teams[0]))
console.log('boys team upsets', b.state.team_upsets.length)
const g: any = (await computeSnapshotGirls('2026-12-07', '2026-27', 2027, db as never)).payload
console.log('girls state', g.state.top25_teams.length, JSON.stringify(g.state.top25_teams[0]))
