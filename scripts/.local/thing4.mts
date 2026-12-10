import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data } = await db.from('boys_seven_things').select('tabs').eq('id', '4fe87865-ef3c-49e7-ab04-84ccee4b766d').single()
const st = (data!.tabs as any[]).find(t => t.on)
const written = st.things.filter((h: string) => h.replace(/<[^>]*>/g, '').trim())
written.forEach((h: string, i: number) => console.log(i + 1, h.slice(0, 260)))
