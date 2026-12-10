import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
for (const [f, l, sid] of [['Luciano', 'Palmisano', 260], ['Miles', 'Fleming', 224]] as const) {
  const { data: w } = await db.from('wrestlers').select('id, first_name, last_name, gender, graduation_year').ilike('last_name', l).ilike('first_name', f)
  const { data: r } = await db.from('boys_season_rosters').select('id, name, school_id, wrestler_id, weight, status').eq('season_id', 2027).ilike('name', `%${l}%`)
  console.log(f, l, 'profiles', JSON.stringify(w), 'roster', JSON.stringify(r))
}
const { data: d } = await db.from('dual_meet_deductions').select('*').limit(3); console.log('deductions sample', JSON.stringify(d))
