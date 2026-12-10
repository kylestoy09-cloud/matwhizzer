import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data } = await db.from('boys_seven_things').select('updated_at, tabs').eq('id', '4fe87865-ef3c-49e7-ab04-84ccee4b766d').single()
console.log('updated', data!.updated_at)
for (const t of data!.tabs as any[]) {
  for (const p of t.picks.filter((p: any) => p.panel === 'Totals')) console.log(t.key, p.id, JSON.stringify(p.headers), JSON.stringify(p.cells))
  if (t.report) console.log(t.key, 'COMPLETED REPORT at', t.report.completed_at)
}
