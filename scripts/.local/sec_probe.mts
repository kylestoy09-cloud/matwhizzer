import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
for (const [g, wk] of [['M', 19], ['F', 20]] as const) {
  const { data } = await db.from('individual_rankings').select('stage, stage_entity').eq('week_id', wk).eq('stage', 'section').not('manual_rank', 'is', null).limit(5000)
  const c: Record<string, number> = {}; for (const r of data ?? []) c[r.stage_entity] = (c[r.stage_entity] ?? 0) + 1
  const { data: l } = await db.from('team_ranking_lists').select('list').eq('gender', g).eq('week_id', wk)
  console.log(g, 'section boards', JSON.stringify(c), '· team lists', (l ?? []).map(x => x.list).join(', '))
}
