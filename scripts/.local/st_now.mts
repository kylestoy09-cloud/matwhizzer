import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
for (const t of ['boys_seven_things','girls_seven_things']) { const { data } = await db.from(t).select('*').eq('status', 'draft')
  for (const r of data ?? []) console.log(t, r.id, 'updated', r.updated_at, JSON.stringify(r.tabs.map((x: any) => ({ k: x.key, on: x.on, things: (x.things ?? x.boxes ?? []).map((b: any) => String(b?.html ?? b ?? '').slice(0, 40)) })))) }
