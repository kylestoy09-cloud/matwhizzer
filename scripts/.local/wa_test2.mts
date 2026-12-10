import { createClient } from '@supabase/supabase-js'
import { buildWeekAhead } from '../../src/lib/weekAhead'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const t0 = Date.now()
const w = await buildWeekAhead(db as never, 'M', '2026-12-14')
console.log('built in', Math.round((Date.now() - t0) / 1000), 's · tabs', w.tabs.map(t => `${t.label}(${t.panels.map(p => p.rows.length).join('/')})`).join(' '))
for (const t of [w.tabs[0], w.tabs[1]]) for (const p of t.panels) { console.log(`\n== ${p.title}  [${p.headers.join(' | ')}]`); for (const r of p.rows.slice(0, 3)) console.log('  ', r.cells.join(' | ').slice(0, 260)) }
