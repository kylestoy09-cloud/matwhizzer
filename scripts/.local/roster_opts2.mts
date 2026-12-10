import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
for (const [t, sid] of [['boys_season_rosters', 37], ['boys_season_rosters', 153], ['girls_season_rosters', 224]] as const) {
  const { data } = await db.from(t).select('wrestler_id, status').eq('season_id', 2027).eq('school_id', sid)
  console.log(t, sid, 'Track roster lines', data!.length, '· with profile', data!.filter(d => d.wrestler_id).length, '· new (no profile)', data!.filter(d => !d.wrestler_id).length)
}
