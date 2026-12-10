import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
for (const t of ['boys_season_rosters', 'girls_season_rosters']) {
  const { data, count } = await db.from(t).select('name', { count: 'exact' }).eq('season_id', 2027).is('wrestler_id', null).or('name.ilike.%(%,name.ilike.%"%').limit(5)
  console.log(t, 'unlinked lines with a nickname in the name:', count, data?.map(r => r.name).join(' | '))
}
const { data: made } = await db.from('wrestlers').select('first_name, last_name, created_at').gte('created_at', '2026-12-08').or('last_name.ilike.%(%,first_name.ilike.%(%')
console.log('profiles made today with a parenthesis in the name:', made?.length, JSON.stringify(made))
