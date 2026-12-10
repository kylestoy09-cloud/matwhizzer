import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
for (const t of ['boys_season_rosters','girls_season_rosters']) { const { data } = await db.from(t).select('id').limit(1); console.log(t, JSON.stringify(data)) }
