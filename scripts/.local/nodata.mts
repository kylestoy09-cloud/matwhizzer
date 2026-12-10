import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data } = await db.from('wrestlers').select('*').eq('gender', 'M').eq('is_oos', false).is('graduation_year', null).order('created_at').limit(1)
console.log(Object.keys(data![0]).join(','))
// group the no-class-year boys by when they were created (batch imports)
const rows: any[] = []
for (let f = 0; ; f += 1000) { const { data: d } = await db.from('wrestlers').select('id, created_at').eq('gender', 'M').eq('is_oos', false).is('graduation_year', null).order('id').range(f, f + 999); rows.push(...(d ?? [])); if (!d || d.length < 1000) break }
const byDay: Record<string, number> = {}; for (const r of rows) byDay[r.created_at.slice(0, 10)] = (byDay[r.created_at.slice(0, 10)] ?? 0) + 1
console.log(Object.entries(byDay).sort((a, b) => b[1] - a[1]).slice(0, 12))
