import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data: line, error } = await db.from('boys_season_rosters').select('id, name, grade, school_id, wrestler_id').eq('season_id', 2027).is('wrestler_id', null).limit(1).maybeSingle()
console.log('line', error?.message, JSON.stringify(line))
const { data: w, error: e2 } = await db.from('wrestlers').select('gender, grade, grade_confirmed_at, grade_confirmed_source, is_stub, is_oos').not('grade', 'is', null).eq('grade_confirmed_source', 'roster_upload').limit(2)
console.log('wrestlers', e2?.message, JSON.stringify(w))
const { data: gr } = await db.from('boys_season_rosters').select('grade').eq('season_id', 2027).limit(2000); console.log('roster grades', [...new Set(gr!.map(x => x.grade))])
