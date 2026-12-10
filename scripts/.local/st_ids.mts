import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data } = await db.from('boys_seven_things').select('tabs').eq('status', 'draft').single()
const st = (data!.tabs as any[]).find(t => t.key === 'state')
for (const p of st.picks.slice(0, 30)) console.log(p.id.slice(0, 110))
