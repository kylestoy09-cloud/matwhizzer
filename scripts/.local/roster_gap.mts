import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data: one } = await db.from('boys_season_rosters').select('*').eq('season_id', 2027).is('wrestler_id', null).limit(1); console.log('sample name', one![0].name)
// boys 2026-27 dual bouts → wrestler ids + school
const { data: meets } = await db.from('dual_meets').select('id').eq('season_id', 2027)
const ids = meets!.map(m => m.id); const kids = new Map<string, number>()
for (let i = 0; i < ids.length; i += 150) { const { data } = await db.from('dual_meet_matches').select('wrestler_a_id, school_a_id, wrestler_b_id, school_b_id').in('dual_meet_id', ids.slice(i, i + 150))
  for (const b of data ?? []) { if (b.wrestler_a_id) kids.set(b.wrestler_a_id, b.school_a_id); if (b.wrestler_b_id) kids.set(b.wrestler_b_id, b.school_b_id) } }
console.log('boys duals', ids.length, 'wrestlers in them', kids.size)
const list = [...kids.keys()]; const people: any[] = []
for (let i = 0; i < list.length; i += 150) { const { data } = await db.from('wrestlers').select('id, first_name, last_name, created_at').in('id', list.slice(i, i + 150)); people.push(...data!) }
const linked = new Set<string>()
for (let i = 0; i < list.length; i += 150) { const { data } = await db.from('boys_season_rosters').select('wrestler_id').eq('season_id', 2027).in('wrestler_id', list.slice(i, i + 150)); for (const r of data!) linked.add(r.wrestler_id) }
const unl = people.filter(p => !linked.has(p.id)); console.log('wrestled but not linked to a 2026-27 roster line', unl.length, 'created since Dec 1', unl.filter(p => p.created_at >= '2026-12-01').length)
let dup = 0; const ex: string[] = []
for (const p of unl) { const { data } = await db.from('boys_season_rosters').select('id, name').eq('season_id', 2027).eq('school_id', kids.get(p.id)).is('wrestler_id', null).or(`name.ilike.${p.first_name} ${p.last_name},name.ilike.${p.last_name}, ${p.first_name}`).limit(1)
  if (data?.length) { dup++; if (ex.length < 5) ex.push(`${p.first_name} ${p.last_name}`) } }
console.log('…of those, an unlinked roster line with the same name at the same school', dup, ex)
let schoolHasRoster = 0, lastOnly = 0; const ex2: string[] = []
for (const p of unl) {
  const sid = kids.get(p.id)
  const { count } = await db.from('boys_season_rosters').select('id', { count: 'exact', head: true }).eq('season_id', 2027).eq('school_id', sid)
  if (count) schoolHasRoster++
  const { data } = await db.from('boys_season_rosters').select('name, wrestler_id').eq('season_id', 2027).eq('school_id', sid).ilike('name', `%${p.last_name}%`).limit(3)
  if (data?.length) { lastOnly++; if (ex2.length < 8) ex2.push(`${p.first_name} ${p.last_name} ↔ ${data.map(d => d.name + (d.wrestler_id ? ' [linked]' : ' [no profile]')).join(' / ')}`) }
}
console.log('school has a 2026-27 roster', schoolHasRoster, '· same last name on it', lastOnly); console.log(ex2.join('\n'))
let exact = 0
const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '')
for (const p of unl) { const { data } = await db.from('boys_season_rosters').select('name').eq('season_id', 2027).eq('school_id', kids.get(p.id)).is('wrestler_id', null).ilike('name', `%${p.last_name}%`)
  if (data?.some(d => norm(d.name) === norm(`${p.first_name}${p.last_name}`))) exact++ }
console.log('EXACT same name, unlinked roster line, same school:', exact)
