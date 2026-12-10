import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const id = '9e7dbba2-68bf-48cb-b6d1-9fd150569f92'
const { data: m } = await db.from('dual_meets').select('*').eq('id', id).single(); console.log(JSON.stringify(m))
const { data: b } = await db.from('dual_meet_matches').select('*').eq('dual_meet_id', id).order('order_index')
const ids = [...new Set(b!.flatMap(x => [x.wrestler_a_id, x.wrestler_b_id, x.winner_id]).filter(Boolean))]
const { data: w } = await db.from('wrestlers').select('id, first_name, last_name').in('id', ids)
const nm = (i: string | null) => { const x = w!.find(y => y.id === i); return x ? `${x.first_name} ${x.last_name}` : (i ? '?' : '—') }
console.log(Object.keys(b![0]).join(','))
for (const x of b!) console.log(x.weight_class, '| A(home)', nm(x.wrestler_a_id), '| B(away)', nm(x.wrestler_b_id), '| win', nm(x.winner_id), '|', x.result_type, x.result_detail, x.fall_time_seconds, '| pts', x.team1_points, x.team2_points, x.is_forfeit_win ? 'FF' : '', x.is_double_forfeit ? 'DFF' : '')
