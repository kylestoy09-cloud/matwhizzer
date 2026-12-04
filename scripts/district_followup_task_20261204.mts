// Kyle 2026-12-04: the "District Schools: Every One Has a Roster and Schedule" task opens its follow-up list (the district
// schools still missing their own roster or schedule) instead of the whole Schedule Import. Boys + girls rows.
import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
const { data, error } = await db.from('admin_tasks').update({ workspace_tool: 'district_followup', description: 'The district schools still missing their own roster or schedule on TrackWrestling: search these during the week, then rescan with the Schedule Import.' })
  .eq('process_key', 'district_data_check').select('id, gender, workspace_tool')
console.log(error?.message ?? JSON.stringify(data))
// undo: update admin_tasks set workspace_tool = 'schedule_import' where process_key = 'district_data_check'
