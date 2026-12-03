import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data } = await db.from('admin_activity_log').select('id, admin_email, action, entity_type, created_at').eq('admin_email', 'probe').eq('action', 'probe').eq('entity_type', 'probe')
console.log(data)
if (data?.length && data.length <= 2) { const { error } = await db.from('admin_activity_log').delete().in('id', data.map(r => r.id)); console.log('deleted', error ?? data.length) }
const { data: left } = await db.auth.admin.listUsers({ perPage: 1000 }); console.log('probe accounts left', left.users.filter(u => u.email?.startsWith('rls-probe')).length)
