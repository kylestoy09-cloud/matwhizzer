import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data } = await db.from('boys_seven_things').select('tabs, updated_at').eq('status', 'draft').single()
console.log('updated', data!.updated_at)
const st = (data!.tabs as any[]).find(t => t.key === 'state')
for (const p of st.picks) console.log(p.id.startsWith(p.panel + '|' + p.cells.join('|')) ? 'TEXT-ID ' : 'FIXED-ID', p.panel, '|', p.cells.join(' · '))
