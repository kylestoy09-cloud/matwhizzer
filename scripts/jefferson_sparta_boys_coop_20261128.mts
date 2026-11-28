// Kyle 2026-11-28: "this is a new co-op, the girls already had it, but the boys are now merged too. make sparta inactive
// and make jefferson a combo… jefferson is school 4." Boys 2026-27: Jefferson (4) carries "Jefferson-Sparta" (as the
// girls do), Sparta (26) inactive merged into it; Jefferson's 2026-27 district / region from the NJSIAA alignment file
// (District 3, Region 1; the file had the co-op as id 372, which isn't a school). Backup first; nothing deleted.
import { createClient } from '@supabase/supabase-js'
import { writeFileSync } from 'fs'
import { makeCoop } from '../src/lib/coops'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const backup = {
  boys_schools: (await db.from('boys_schools').select('*').in('school_id', [4, 26])).data,
  season_names: (await db.from('school_season_names').select('*').in('school_id', [4, 26])).data,
  inactive: (await db.from('inactive_school_seasons').select('*').in('school_id', [4, 26])).data,
  districts: (await db.from('boys_school_districts').select('*').in('school_id', [4, 26])).data,
  regions: (await db.from('boys_school_regions').select('*').in('school_id', [4, 26])).data,
}
writeFileSync('docs/migrations/backups/20261128_jefferson_sparta_boys_before.json', JSON.stringify(backup, null, 1))
const err = await makeCoop(db as never, 'boys', 2027, 4, [26], 'Jefferson-Sparta', 'claude (for Kyle)')
if (err) throw new Error(err)
for (const [t, col, v] of [['boys_school_districts', 'district_id', 3], ['boys_school_regions', 'region_id', 1]] as const) {
  const { error } = await db.from(t).upsert({ school_id: 4, season_id: 2027, [col]: v }, { onConflict: 'school_id,season_id' })
  if (error) throw error
}
console.log({
  boys_schools: (await db.from('boys_schools').select('*').in('school_id', [4, 26])).data,
  names_2027: (await db.from('school_season_names').select('*').in('school_id', [4, 26]).eq('season_id', 2027)).data,
  inactive_2027: (await db.from('inactive_school_seasons').select('*').in('school_id', [4, 26]).eq('season_id', 2027)).data,
  district_2027: (await db.from('boys_school_districts').select('*').eq('school_id', 4).eq('season_id', 2027)).data,
  region_2027: (await db.from('boys_school_regions').select('*').eq('school_id', 4).eq('season_id', 2027)).data,
})
