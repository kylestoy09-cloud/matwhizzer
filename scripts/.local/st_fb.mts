import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data } = await db.from('boys_seven_things').select('tabs, updated_at').eq('status', 'draft').single()
console.log('updated', data!.updated_at)
for (const t of data!.tabs as any[]) { for (const p of t.picks.filter((p: any) => /Final Bout/i.test(p.panel))) console.log(t.key, p.id, '|', p.cells.join(' · '))
  if (t.report) console.log(t.key, 'COMPLETED REPORT', t.report.completed_at, t.report.tables.map((x: any) => `${x.panel}(${x.rows.length})`).join(', ')) }
