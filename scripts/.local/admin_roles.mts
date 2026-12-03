import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data: au } = await db.from('app_users').select('*')
const { data: { users } } = await db.auth.admin.listUsers({ perPage: 1000 })
const em = new Map(users.map(u => [u.id, u.email]))
const roles: Record<string, number> = {}
for (const a of au ?? []) roles[a.role] = (roles[a.role] ?? 0) + 1
console.log('app_users', au?.length, roles, 'auth users', users.length)
for (const a of (au ?? []).filter(a => a.role !== 'user' && a.role !== 'fan')) console.log(a.role, a.id, em.get(a.id)?.replace(/^(.).*@/, '$1***@'), a.updated_at ?? a.created_at)
const keys = Object.keys(au?.[0] ?? {}); console.log(keys)
const { data: sb } = await db.from('admin_chat_messages').select('*').order('created_at', { ascending: false }).limit(3); console.log('chat recent', sb?.map(m => [m.created_at, m.user_id ?? m.author ?? '']))
