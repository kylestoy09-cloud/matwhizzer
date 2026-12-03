import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data: au } = await db.from('app_users').select('id, display_name, created_at, updated_at').eq('role', 'admin')
const { data: { users } } = await db.auth.admin.listUsers({ perPage: 1000 })
for (const a of au ?? []) { const u = users.find(x => x.id === a.id)!; console.log(a.display_name, '|', u.email?.replace(/^(.{2}).*@/, '$1***@'), '| joined', u.created_at?.slice(0,10), '| last sign-in', u.last_sign_in_at?.slice(0,10), '| row updated', a.updated_at?.slice(0,10)) }
