import { createClient } from '@supabase/supabase-js'
import { scoreOpenWeight } from '../../src/lib/liveDual'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const card = 'be5d2dec-963c-4ecf-bf11-7985fc463c94'
for (const w of [120, 138]) console.log(w, await scoreOpenWeight(card, w, db as never))
const { data } = await db.from('live_duals').select('away_score, home_score, status').eq('card_id', card).single(); console.log(data)
const { data: b } = await db.from('live_bouts').select('weight, winner, result_type, away_points, home_points').eq('card_id', card).in('weight', [120, 138]); console.log(b)
