import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const rows: any[] = []
for (let f = 0; ; f += 1000) { const { data: d } = await db.from('wrestlers').select('origin, history_note, created_at').eq('gender', 'M').eq('is_oos', false).is('graduation_year', null).gte('created_at', '2026-11-17').lt('created_at', '2026-11-18').order('id').range(f, f + 999); rows.push(...(d ?? [])); if (!d || d.length < 1000) break }
const c: Record<string, number> = {}; for (const r of rows) c[`${r.origin} | ${String(r.history_note ?? '').slice(0, 60)}`] = (c[`${r.origin} | ${String(r.history_note ?? '').slice(0, 60)}`] ?? 0) + 1
console.log(rows.length, Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 8))
