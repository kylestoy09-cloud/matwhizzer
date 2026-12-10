import { createClient } from '@supabase/supabase-js'
import { computeSnapshot } from '../../src/lib/snapshot/compute'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const p: any = (await computeSnapshot('2026-12-07', '2026-27', 2027, db as never)).payload
const show = (r: any) => `${r.winner_name} (${r.winner_hammer}) over ${r.loser_name} (${r.loser_hammer}) gap ${r.gap?.toFixed?.(1) ?? r.gap}`
console.log('GAP (rated winners):'); p.state.top_upsets_by_gap.forEach((r: any) => console.log('  ', show(r)))
console.log('UNRATED WINNERS:'); p.state.top_upsets_by_gap_unrated.forEach((r: any) => console.log('  ', show(r)))
