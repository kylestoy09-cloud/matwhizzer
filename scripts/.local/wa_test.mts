import { createClient } from '@supabase/supabase-js'
import { buildWeekAhead } from '../../src/lib/weekAhead'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const t0 = Date.now()
const w = await buildWeekAhead(db as never, 'M', '2026-12-14')
console.log('built in', Math.round((Date.now() - t0) / 1000), 's ·', w.week, '→', w.end)
for (const p of w.panels) { console.log(`\n== ${p.title} (${p.rows.length})`); for (const r of p.rows.slice(0, 5)) console.log('  ', r.cells.join(' | ').slice(0, 230)) }
