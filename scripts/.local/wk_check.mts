import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
for (const t of ['boys_seven_things', 'girls_seven_things']) {
  const { data } = await db.from(t).select('id, status, covers_date, publish_at, updated_at, tabs').order('updated_at', { ascending: false })
  for (const e of data ?? []) { const w = (e.tabs as any[]).flatMap(x => x.picks.filter((p: any) => p.weekly).map((p: any) => `${x.key}: ${p.panel}`)); console.log(t, e.status, e.covers_date, 'pub', e.publish_at, 'upd', e.updated_at, '· W lines', w.length, JSON.stringify(w.slice(0, 4))) }
}
for (const t of ['boys_weekly_reports', 'girls_weekly_reports']) { const { data } = await db.from(t).select('week_start, status, published_at, picks'); console.log(t, JSON.stringify(data?.map(r => ({ w: r.week_start, s: r.status, n: (r.picks as any[]).length })))) }
