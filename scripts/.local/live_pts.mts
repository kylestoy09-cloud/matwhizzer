import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const card = 'be5d2dec-963c-4ecf-bf11-7985fc463c94'
const { data: b } = await db.from('live_bouts').select('weight, winner, result_type, winner_score, loser_score, away_points, home_points, updated_at').eq('card_id', card).order('weight')
for (const x of b!) console.log(x.weight, x.winner, x.result_type, `${x.winner_score ?? ''}-${x.loser_score ?? ''}`, 'pts', x.away_points, x.home_points, x.updated_at)
const { data } = await db.from('live_duals').select('away_score, home_score').eq('card_id', card).single(); console.log(data)
