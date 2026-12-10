import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const ids = ['ec7ec4ed-926f-4090-90ee-09dd6a27851c','08b679c4-d9fe-4a61-be48-042cb83056db']
const { count: b } = await db.from('dual_meet_matches_girls').select('id',{count:'exact',head:true}).in('dual_meet_id', ids); console.log('bouts', b)
const { data: p } = await db.from('dual_predictions').select('dual_meet_id, season_id').in('dual_meet_id', ids); console.log('preds', JSON.stringify(p))
const { data: e, error } = await db.from('girls_schedule_events').select('*').eq('event_date','2026-12-07'); console.log('sched', error?.message, e?.length, JSON.stringify(e?.map((x:any)=>({id:x.id,season:x.season_id,dual:x.dual_meet_id,status:x.status}))))
