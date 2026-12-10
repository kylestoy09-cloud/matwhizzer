import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data, error } = await db.from('admin_activity_log').select('*').gte('created_at', '2026-12-08T12:40:00Z').order('created_at')
console.log(error?.message); for (const r of data ?? []) console.log(r.created_at, r.action, r.entity_type, r.entity_id, JSON.stringify(r.details).slice(0, 150))
