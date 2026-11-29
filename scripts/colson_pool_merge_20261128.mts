// Kyle 2026-11-28: "terrence colson has two profiles that need to be merged". Not wrestler profiles (he has no varsity
// bout): two stored Track roster players from last season's rosters (2026-09-15 load), Bergenfield (40), both Jr —
// "Terrence / Colson" (157) and "Terrence Colson / Jr." (120: the suffix read as the last name). Keep the clean one; the
// other leaves the matching pool ('skipped'); this season's line "Terrence Colson Jr." is matched to the kept one.
// Also: the other 2026-27 pool rows with a suffix read as the whole last name are split again ("A B" / "Jr." →
// "A" / "B Jr."), so they match. Last season's confirmed rows (tied to wrestlers) are left as they are. Backup first.
import { createClient } from '@supabase/supabase-js'
import { writeFileSync } from 'fs'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const KEEP = '7d2ec8c0-9898-4f66-93a6-ea0e44b58c19', DROP = '73dfae6f-29bf-4076-a0bc-11779fa789b9', LINE = '70216886-aeeb-47e9-93dd-93516ab8f039'
const SUFFIX = ['Jr.', 'Jr', 'Sr.', 'Sr', 'II', 'III', 'IV', 'jr.', 'JR', 'JR.']
const { data: split, error } = await db.from('roster_grade_import').select('*').eq('season_id', 2027).in('last_name_raw', SUFFIX)
if (error) throw error
const backup = {
  pool: (await db.from('roster_grade_import').select('*').in('id', [KEEP, DROP])).data,
  line: (await db.from('boys_season_rosters').select('*').eq('id', LINE)).data,
  resplit: split,
}
writeFileSync('docs/migrations/backups/20261128_colson_pool_merge.json', JSON.stringify(backup, null, 1))
const now = new Date().toISOString()
let r = await db.from('roster_grade_import').update({ status: 'skipped' }).eq('id', DROP); if (r.error) throw r.error
r = await db.from('boys_season_rosters').update({ match: 'pool', pool_id: KEEP, wrestler_id: null, expected_grade: 'Jr', status: 'confirmed', review_reason: null, reviewed_at: now, reviewed_by: 'claude (for Kyle)' }).eq('id', LINE); if (r.error) throw r.error
for (const row of split ?? []) {
  if (row.id === DROP) continue
  const parts = String(row.first_name_raw).trim().split(/\s+/)
  if (parts.length < 2) continue
  const first = parts[0], last = `${parts.slice(1).join(' ')} ${row.last_name_raw}`
  const u = await db.from('roster_grade_import').update({ first_name_raw: first, last_name_raw: last }).eq('id', row.id); if (u.error) throw u.error
  console.log('re-split', `${row.first_name_raw} / ${row.last_name_raw}`, '→', `${first} / ${last}`)
}
console.log((await db.from('roster_grade_import').select('id, first_name_raw, last_name_raw, status').in('id', [KEEP, DROP])).data)
console.log((await db.from('boys_season_rosters').select('name, match, pool_id, status').eq('id', LINE)).data)
// Then (same day): a third copy, "Terrence / Colson Jr" at Waldwick (9), Jr, 157 — from last season's Waldwick roster;
// Waldwick's new roster (34 names) has no Colson. Marked 'skipped' too (backup: waldwickCopy in the same file).
