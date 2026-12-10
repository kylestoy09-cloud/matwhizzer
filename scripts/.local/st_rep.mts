import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
for (const t of ['boys_seven_things','girls_seven_things']) { const { data } = await db.from(t).select('id, status, kind, covers_date, updated_at, publish_at, tabs').order('updated_at', { ascending: false }).limit(2)
  for (const r of data ?? []) console.log(t, r.status, r.kind, r.covers_date, 'updated', r.updated_at, JSON.stringify(r.tabs.map((x: any) => ({ k: x.key, on: x.on, rep_on: x.report_on, picks: x.picks?.length, report: x.report ? x.report.tables.reduce((a: number, t: any) => a + t.rows.length, 0) + ' rows' : null, written: x.things.filter((h: string) => h.replace(/<[^>]*>/g, '').trim()).length })))) }
