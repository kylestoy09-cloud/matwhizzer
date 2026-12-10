// Kyle 2026-12-08: Kingsway–PPB (12/7) was wrestled from 126 (TrackWrestling's sheet), not 106 as the live card ran it.
import { createClient } from '@supabase/supabase-js'
import { writeFileSync } from 'fs'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const DUAL = '9e7dbba2-68bf-48cb-b6d1-9fd150569f92', CARD = 'be5d2dec-963c-4ecf-bf11-7985fc463c94'
const ORDER = [126, 132, 138, 144, 150, 157, 165, 175, 190, 215, 285, 106, 113, 120]
const { data: b } = await db.from('dual_meet_matches').select('id, weight_class, order_index').eq('dual_meet_id', DUAL)
const { data: lb } = await db.from('live_bouts').select('weight, order_index').eq('card_id', CARD)
writeFileSync('docs/migrations/backups/20261208_kingsway_ppb_bout_order_before.json', JSON.stringify({ dual_meet_matches: b, live_bouts: lb }, null, 2))
const base = Math.min(...b!.map(x => Number(x.order_index)))
console.log('order now (first→last):', [...b!].sort((x, y) => x.order_index - y.order_index).map(x => x.weight_class).join(' '), '· base', base)
for (const x of b!) { const i = ORDER.indexOf(Number(x.weight_class)); if (i < 0) throw new Error(`weight ${x.weight_class}`); const { error } = await db.from('dual_meet_matches').update({ order_index: base + i }).eq('id', x.id); if (error) throw error }
for (const x of lb!) { const i = ORDER.indexOf(Number(x.weight)); const { error } = await db.from('live_bouts').update({ order_index: base + i }).eq('card_id', CARD).eq('weight', x.weight); if (error) throw error }
const { data: a } = await db.from('dual_meet_matches').select('weight_class, order_index').eq('dual_meet_id', DUAL).order('order_index')
console.log('order after:', a!.map(x => x.weight_class).join(' '))
