import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data } = await db.from('boys_seven_things').select('issue, status, publish_at, tabs').eq('id', '4fe87865-ef3c-49e7-ab04-84ccee4b766d').single()
const st = (data!.tabs as any[]).find(t => t.key === 'state')
console.log('No.', data!.issue, data!.status, 'goes out', data!.publish_at, '· State picks', st.picks.length, '· completed report', !!st.report)
