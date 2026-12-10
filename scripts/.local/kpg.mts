import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data: m } = await db.from('dual_meets_girls').select('id, team1_score, team2_score').eq('meet_date', '2026-12-07').eq('team1_score', 12).single()
const { data: b } = await db.from('dual_meet_matches_girls').select('weight_class, result_type, team1_points, team2_points').eq('dual_meet_id', m!.id).order('weight_class')
console.log(b!.map(x => `${x.weight_class} ${x.result_type} ${x.team1_points}-${x.team2_points}`).join(' | '))
console.log('bout points', b!.reduce((n, x) => n + Number(x.team1_points), 0), '-', b!.reduce((n, x) => n + Number(x.team2_points), 0), '· final', m!.team1_score, '-', m!.team2_score)
