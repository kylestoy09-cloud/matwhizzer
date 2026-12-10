import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data } = await db.from('dual_meets_girls').select('id,season_id,team1_school_id,team2_school_id,team1_score,team2_score,status,meet_kind,is_complete').eq('meet_date','2026-12-07')
console.log(data)
for (const m of data ?? []) { const { count } = await db.from('dual_meet_bouts_girls').select('id',{count:'exact',head:true}).eq('dual_meet_id', m.id); console.log(m.id, 'bouts', count) }
