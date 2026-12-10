import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data } = await db.from('social_template_placements').select('*').order('updated_at')
for (const r of data ?? []) console.log(r.template_key.padEnd(18), r.locked ? 'LOCKED' : 'unlocked', JSON.stringify(r.placement), r.updated_at)
console.log('rows', data?.length)
