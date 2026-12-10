import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data: e } = await db.from('boys_schedule_events').select('*').eq('kind', 'tournament').gte('date_start', '2026-12-08').order('date_start').limit(2); console.log('event cols', Object.keys(e?.[0] ?? {}).join(','), JSON.stringify(e?.map(x => [x.name, x.title, x.date_start, x.date_end, (x.teams ?? []).length, x.status])))
const { data: r } = await db.from('individual_rankings').select('*').eq('week_id', 19).eq('stage', 'state').not('manual_rank', 'is', null).limit(1); console.log('ranking cols', Object.keys(r?.[0] ?? {}).join(','))
const { data: h } = await db.from('wrestler_hammer_scores').select('weight_class, season').eq('gender', 'M').eq('season', '2026-27').limit(3); console.log('hammer weights', JSON.stringify(h))
const { count } = await db.from('boys_schedule_events').select('id', { count: 'exact', head: true }).eq('status', 'pushed').gte('date_start', '2026-12-14').lte('date_start', '2026-12-20'); console.log('pushed events Dec 14-20', count)
