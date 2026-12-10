import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
for (const t of ['boys_season_rosters','girls_season_rosters']) {
  const c: Record<string, number> = {}
  let from = 0
  for (;;) { const { data } = await db.from(t).select('status, wrestler_id').eq('season_id', 2027).range(from, from + 999); if (!data?.length) break
    for (const r of data) { const k = `${r.status}|${r.wrestler_id ? 'profile' : 'no profile'}`; c[k] = (c[k] ?? 0) + 1 } from += 1000 }
  console.log(t, c)
}
