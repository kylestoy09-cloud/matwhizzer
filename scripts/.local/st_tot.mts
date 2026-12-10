import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
for (const t of ['boys_seven_things', 'girls_seven_things']) {
  const { data } = await db.from(t).select('tabs').eq('status', 'draft').maybeSingle()
  for (const tab of (data?.tabs ?? []) as any[]) for (const p of tab.picks.filter((p: any) => p.panel === 'Totals')) console.log(t, tab.key, JSON.stringify(p.headers), JSON.stringify(p.cells))
}
