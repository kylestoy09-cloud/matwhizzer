import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data, error } = await db.from('season_gender_state').select('*').in('season_id',[2026,2027]); console.log(error?.message, JSON.stringify(data))
const { data: d2 } = await db.from('dual_meets_girls').select('meet_date, season_id').gte('meet_date','2026-11-01').order('meet_date'); console.log(JSON.stringify(d2))
const { count } = await db.from('dual_meets_girls').select('id',{count:'exact',head:true}).eq('season_id',2027); console.log('girls 2027 duals', count)
