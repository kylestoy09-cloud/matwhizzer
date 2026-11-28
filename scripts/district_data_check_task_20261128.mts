// Kyle 2026-11-28: "after we load schedules and rosters we need to make sure all district school have data". A
// preseason task right after Schedules Round 1, opening the Schedule Import (its Schools tab counts the district
// schools with a roster and a schedule). Later tasks move down one. Backup first; boys and girls rows.
import { createClient } from '@supabase/supabase-js'
import { writeFileSync } from 'fs'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data, error } = await db.from('admin_tasks').select('*').eq('dashboard', 'preseason')
if (error) throw error
writeFileSync('docs/migrations/backups/20261128_preseason_tasks_before_district_check.json', JSON.stringify(data, null, 1))
const ORDER: Record<string, number> = { school_data_review: 1, roster_import: 2, schedule_import: 3, district_data_check: 4, schedule_import_2: 5, tournament_schedule: 6, coaches_import: 7, transfers: 8 }
for (const g of ['M', 'F']) {
  if (!(data ?? []).some(t => t.gender === g && t.process_key === 'district_data_check')) {
    const { error: e } = await db.from('admin_tasks').insert({ dashboard: 'preseason', group_type: 'process', gender: g, process_key: 'district_data_check', title: 'District Schools: Every One Has a Roster and Schedule', description: 'Schedule Import → Schools: every school on the NJSIAA district list has a roster and a schedule (follow up the rest)', workspace_tool: 'schedule_import', order_index: 4 })
    if (e) throw e
  }
}
const { data: all } = await db.from('admin_tasks').select('*').eq('dashboard', 'preseason')
for (const t of all ?? []) if (ORDER[t.process_key] && t.order_index !== ORDER[t.process_key]) { const { error: e } = await db.from('admin_tasks').update({ order_index: ORDER[t.process_key] }).eq('id', t.id); if (e) throw e }
console.table((await db.from('admin_tasks').select('gender, order_index, title').eq('dashboard', 'preseason').eq('gender', 'M').order('order_index')).data)
