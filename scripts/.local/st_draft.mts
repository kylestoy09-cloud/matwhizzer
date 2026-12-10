import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
for (const t of ['boys_seven_things','girls_seven_things']) {
  const { data, error } = await db.from(t).select('*').order('id', { ascending: false }).limit(3)
  if (error) { console.log(t, error.message); continue }
  for (const r of data!) console.log(t, r.id, r.kind, r.status, 'covers', r.covers_date, 'pub', r.publish_at, 'tabs', JSON.stringify((r.tabs??[]).map((x:any)=>({k:x.key,on:x.on,rep:x.report_on,picks:x.picks?.length,report:!!x.report}))))
}
