import { createClient } from '@supabase/supabase-js'
import { snapshotTotals } from '../../src/lib/snapshot/totals'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
console.log('boys', JSON.stringify(await snapshotTotals(db as never, 'M', 2027, '2026-12-07')))
console.log('girls', JSON.stringify(await snapshotTotals(db as never, 'F', 2027, '2026-12-07')))
const { data: m } = await db.from('dual_meets').select('id').eq('season_id', 2027).eq('meet_date', '2026-12-07')
const { data: b } = await db.from('dual_meet_matches').select('result_type, is_double_forfeit').in('dual_meet_id', m!.map(x => x.id))
const c: Record<string, number> = {}; for (const x of b!) { const k = `${x.result_type}${x.is_double_forfeit ? ' (dbl)' : ''}`; c[k] = (c[k] ?? 0) + 1 }; console.log('boys raw result types', c)
