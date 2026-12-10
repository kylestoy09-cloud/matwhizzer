import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data } = await db.from('boys_seven_things').select('tabs').eq('status', 'draft').single()
const st = (data!.tabs as any[]).find(t => t.key === 'state')
for (const p of st.picks.filter((p: any) => /Top 25|My Top|Tech Falls in a Match/.test(p.panel))) console.log(p.panel, '|', p.cells.join(' · '))
console.log('picks total', st.picks.length)
