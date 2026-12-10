import { createClient } from '@supabase/supabase-js'
import { computeSnapshot } from '../../src/lib/snapshot/compute'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const p: any = (await computeSnapshot('2026-12-07', '2026-27', 2027, db as never)).payload
console.log(JSON.stringify(p.state.final_bout_wins, null, 1))
