import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data } = await db.from('dual_predictions').select('dual_meet_id, recorded_how, recorded_at').eq('gender', 'M').eq('match_date', '2026-12-07')
console.log(data?.length, 'Kingsway:', JSON.stringify(data?.find(r => r.dual_meet_id === '9e7dbba2-68bf-48cb-b6d1-9fd150569f92') ?? null))
