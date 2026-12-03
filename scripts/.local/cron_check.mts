import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data: s } = await db.from('seasons').select('id, year_label, start_date, gender').order('id', { ascending: false }).limit(6)
console.log(s)
const { data: l } = await db.from('admin_activity_log').select('created_at, admin_email, entity_type, entity_id, details').eq('action', 'job_run').order('created_at', { ascending: false }).limit(10)
console.log(JSON.stringify(l, null, 0))
