import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data: c } = await db.from('live_duals').select('*').order('created_at', { ascending: false }).limit(1).single()
console.log(JSON.stringify(c))
const { data: b } = await db.from('live_bouts').select('weight, away_wrestler_id, home_wrestler_id, away_open, home_open, winner, result_type, winner_score, loser_score, fall_time_seconds').eq('card_id', c.card_id ?? c.id).order('weight')
console.log(b?.filter(x => x.winner || x.result_type || x.away_open || x.home_open))
