import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data } = await db.from('team_ranking_lists').select('school_ids, team_wrr').eq('week_id', 19).eq('list', 'State').single()
console.log(JSON.stringify(data!.school_ids).slice(0, 120), JSON.stringify(data!.team_wrr).slice(0, 200))
