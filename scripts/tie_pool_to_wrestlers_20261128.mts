// Kyle 2026-11-28: "nico larkin has two profiles that need to be merged" — his site profile (Freehold Borough, Jr) and a
// stored Track roster player "Nico Larkin" from last season's rosters (2026-09-15 load) never tied to it; this season
// Track lists "Nicholas Larkin". Same class (fixed together): stored roster players with exactly the name of ONE active
// wrestler of ours at the same school, grades a year apart at most, are tied to that wrestler (status 'confirmed',
// wrestler_id) — as the match-upload import does when it uses a roster grade. Nico's line this season is matched to his
// profile, and "Nicholas Larkin" saved as his name link at Freehold Borough. Backup first; nothing deleted.
//   node --env-file=.env.local scripts/tie_pool_to_wrestlers_20261128.mts [--apply]
import { createClient } from '@supabase/supabase-js'
import { writeFileSync } from 'fs'
import { fetchAllRows } from '../src/lib/fetchAllRows'
import { schoolIdsOfWrestlers } from '../src/lib/hubSchools'
import { personKey } from '../src/lib/trackIntake/rosters'
const APPLY = process.argv.includes('--apply')
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const N: Record<string, number> = { Fr: 9, So: 10, Jr: 11, Sr: 12 }
const ties: { pool: any; wrestler: any }[] = []
for (const g of ['M', 'F']) {
  const pool = (await fetchAllRows<any>((f, t) => db.from('roster_grade_import').select('*').eq('season_id', 2027).eq('gender', g).in('status', ['pending', 'school_matched', 'wrestler_matched', 'no_match']).is('wrestler_id', null).order('id').range(f, t))).data
  const ws = (await fetchAllRows<any>((f, t) => db.from('wrestlers').select('id, first_name, last_name, grade, gender').eq('gender', g).eq('is_active', true).order('id').range(f, t))).data
  const byKey = new Map<string, any[]>(); for (const w of ws) { const k = personKey(`${w.first_name} ${w.last_name}`); byKey.set(k, [...(byKey.get(k) ?? []), w]) }
  const cands = pool.filter(p => byKey.has(personKey(`${p.first_name_raw} ${p.last_name_raw}`)))
  const sch = await schoolIdsOfWrestlers(db as never, [...new Set(cands.flatMap(p => byKey.get(personKey(`${p.first_name_raw} ${p.last_name_raw}`))!.map(w => w.id)))])
  for (const p of cands) {
    const here = byKey.get(personKey(`${p.first_name_raw} ${p.last_name_raw}`))!.filter(w => sch.get(w.id) === p.school_id)
    if (here.length !== 1) continue
    const w = here[0]
    if (w.grade && p.grade && Math.abs(N[w.grade] - N[p.grade]) > 1) continue
    ties.push({ pool: p, wrestler: w })
  }
}
// Nico Larkin: his stored player is tied by the rule above (exact name at the same school); his line this season
const NICO = '841657b5-5587-4277-acad-319acf80b353', LINE = '12b86102-32fc-4db6-94fa-7d0ceb8130bc'
console.log('to tie', ties.length, 'Nico among them:', ties.some(t => t.wrestler.id === NICO))
if (!APPLY) process.exit(0)
const line = (await db.from('boys_season_rosters').select('*').eq('id', LINE)).data
writeFileSync('docs/migrations/backups/20261128_tie_pool_to_wrestlers.json', JSON.stringify({ ties: ties.map(t => t.pool), nicoLine: line }, null, 1))
const now = new Date().toISOString()
for (let i = 0; i < ties.length; i += 20) await Promise.all(ties.slice(i, i + 20).map(async t => {
  const { error } = await db.from('roster_grade_import').update({ status: 'confirmed', wrestler_id: t.wrestler.id, confirmed_by: 'claude (for Kyle): same name at the same school', confirmed_at: now }).eq('id', t.pool.id).is('wrestler_id', null)
  if (error) throw error
}))
const nicoPool = ties.find(t => t.wrestler.id === NICO)?.pool.id ?? null
let r = await db.from('boys_season_rosters').update({ match: 'wrestler', wrestler_id: NICO, pool_id: null, expected_grade: 'Jr', status: 'confirmed', review_reason: null, reviewed_at: now, reviewed_by: 'claude (for Kyle)' }).eq('id', LINE)
if (r.error) throw r.error
const { data: link } = await db.from('wrestler_name_aliases').select('wrestler_id').eq('school_id', 199).eq('raw_name', 'Nicholas Larkin')
if (!link?.length) { r = await db.from('wrestler_name_aliases').insert({ raw_name: 'Nicholas Larkin', school_id: 199, wrestler_id: NICO }); if (r.error) throw r.error }
console.log('tied', ties.length, 'nico pool', nicoPool, (await db.from('boys_season_rosters').select('name, match, wrestler_id, status').eq('id', LINE)).data, (await db.from('wrestler_name_aliases').select('raw_name, school_id').eq('wrestler_id', NICO)).data)
