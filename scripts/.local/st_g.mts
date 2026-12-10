import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data } = await db.from('dual_meets_girls').select('id, created_at, schedule_source, team1_school_id, team2_school_id').eq('meet_date','2026-12-07'); console.log(JSON.stringify(data))
const { data: s } = await db.from('schools').select('id, display_name').in('id',[393,85,260,224]); console.log(JSON.stringify(s))
