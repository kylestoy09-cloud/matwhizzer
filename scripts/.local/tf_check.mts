import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data, error } = await db.from('live_bouts').select('card_id, weight, result_type, winner, winner_score, loser_score, fall_time_seconds, updated_at').eq('result_type', 'TF').order('updated_at', { ascending: false }).limit(5)
console.log(error?.message, JSON.stringify(data, null, 1))
const { data: cards } = await db.from('live_duals').select('*').order('created_at', { ascending: false }).limit(3); console.log(JSON.stringify(cards?.map(c => ({ card: c.card_id ?? c.id, status: c.status, dual: c.dual_meet_id }))))
