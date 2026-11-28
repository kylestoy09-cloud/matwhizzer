// Kyle 2026-11-28 (second pass): "the preseason should have a different order, school data review - roster import and
// then schedule tournament coaches". Complete Transfers goes last: the Roster Import now logs transfers, and the task
// stays for the ones it can't see. Order only; backup first.
import { createClient } from '@supabase/supabase-js'
import { writeFileSync } from 'fs'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data, error } = await db.from('admin_tasks').select('*').eq('dashboard', 'preseason')
if (error) throw error
writeFileSync('docs/migrations/backups/20261128_preseason_task_order_b.json', JSON.stringify(data, null, 1))
const ORDER: Record<string, number> = { school_data_review: 1, roster_import: 2, schedule_import: 3, schedule_import_2: 4, tournament_schedule: 5, coaches_import: 6, transfers: 7 }
for (const t of data ?? []) if (ORDER[t.process_key] && t.order_index !== ORDER[t.process_key]) { const { error: e } = await db.from('admin_tasks').update({ order_index: ORDER[t.process_key] }).eq('id', t.id); if (e) throw e }
const { data: after } = await db.from('admin_tasks').select('gender, order_index, title').eq('dashboard', 'preseason').order('gender').order('order_index')
console.table(after)
