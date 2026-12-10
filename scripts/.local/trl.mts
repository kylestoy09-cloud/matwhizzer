import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data: w } = await db.from('individual_ranking_weeks').select('id, gender, season_id, week_number, week_date, published_at').not('published_at', 'is', null).order('published_at'); console.log(JSON.stringify(w))
const { data: l } = await db.from('team_ranking_lists').select('*').limit(1); console.log(Object.keys(l?.[0] ?? {}))
const { data: ls } = await db.from('team_ranking_lists').select('gender, week_id, list').in('week_id', (w ?? []).map(x => x.id)); console.log(JSON.stringify(ls))
