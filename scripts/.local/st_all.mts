import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
for (const t of ['boys_seven_things','girls_seven_things']) { const { data } = await db.from(t).select('id, kind, status, covers_date, created_at, updated_at, issue'); console.log(t, JSON.stringify(data)) }
