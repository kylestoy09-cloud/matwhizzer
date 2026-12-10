import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
for (const g of ['M', 'F'] as const) {
  const T = g === 'F' ? 'girls_season_rosters' : 'boys_season_rosters'
  const c = async (q: any) => (await q).count
  const all = await c(db.from('wrestlers').select('id', { count: 'exact', head: true }).eq('gender', g).eq('is_oos', false))
  const inClass = await c(db.from('wrestlers').select('id', { count: 'exact', head: true }).eq('gender', g).eq('is_oos', false).gte('graduation_year', 2027).lte('graduation_year', 2030))
  const noYear = await c(db.from('wrestlers').select('id', { count: 'exact', head: true }).eq('gender', g).eq('is_oos', false).is('graduation_year', null))
  // roster kids this season with no class year
  const ids: string[] = []
  for (let f = 0; ; f += 1000) { const { data } = await db.from(T).select('wrestler_id').eq('season_id', 2027).not('wrestler_id', 'is', null).range(f, f + 999); ids.push(...(data ?? []).map(r => r.wrestler_id)); if (!data || data.length < 1000) break }
  let rosterNoYear = 0
  for (let i = 0; i < ids.length; i += 300) { const { count } = await db.from('wrestlers').select('id', { count: 'exact', head: true }).in('id', ids.slice(i, i + 300)).is('graduation_year', null); rosterNoYear += count ?? 0 }
  console.log(g, 'profiles', all, '· class of 2027–2030', inClass, '· no class year', noYear, '· 2026-27 roster profiles', new Set(ids).size, '(no class year among them:', rosterNoYear + ')')
}
