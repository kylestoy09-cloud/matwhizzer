import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
for (const t of ['dual_meets','dual_meets_girls']) for (const d of ['2026-12-07','2026-12-08']) {
  const { count } = await db.from(t).select('id', { count: 'exact', head: true }).eq('meet_date', d).not('team1_score','is',null)
  console.log(t, d, 'scored', count)
}
for (const g of ['M','F']) {
  const { count } = await db.from('wrestler_match_score_log').select('wrestler_id', { count: 'exact', head: true }).eq('match_date','2026-12-07').eq('gender',g)
  console.log('score log', g, count)
}
