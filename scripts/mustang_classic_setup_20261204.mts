// Kyle 2026-12-04: Mustang Classic (12/27) was pasted in Enter Tournament Schedule but the matcher tied it to this
// season's Mustang Invitational, so it was never set up. Set it up as last season's Mustang Classic continued — the same
// call the import makes (registry row, tournament with last season's settings, schedule event).
// Undo: delete the 2026-27 "Mustang Classic" from in_season_tournaments (and its registry row / schedule event).
import { createClient } from '@supabase/supabase-js'
import { applySlate } from '@/lib/tournamentSlate'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
const res = await applySlate(db, 'M', '2026-27', [{ event: { name: 'Mustang Classic', date_start: '2026-12-27', date_end: null, state: 'NJ', event_type: 'tournament' }, link: { kind: 'prior', id: '03d92371-5caa-49b0-ad77-d56c65007b13' } }])
console.log(JSON.stringify(res))
const { data } = await db.from('in_season_tournaments').select('id, name, start_date, prior_id, point_value').eq('season', '2026-27').eq('name', 'Mustang Classic'); console.log(JSON.stringify(data))
