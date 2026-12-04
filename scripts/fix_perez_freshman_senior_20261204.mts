// Kyle 2026-12-04: a 2026-27 freshman Isaias Perez (Central Regional) was matched on 11/28 to the profile of last season's
// senior Isaias Perez (Central Regional, 190, graduated), and the roster import set that profile's grade to Fr. Two kids.
// The freshman's roster line is unlinked (his own profile comes at his first varsity bout); the senior's profile is put
// back as a graduated senior like the rest of the class of 2026 (grade Sr, class of 2026, inactive) and tied to his
// graduated Track roster line. Backed up first.
import { createClient } from '@supabase/supabase-js'
import { writeFileSync } from 'fs'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
const W = '8e1b5546-43c0-4c10-8fd7-ae5709266af9'
const [{ data: w }, { data: line }, { data: grad }] = await Promise.all([
  db.from('wrestlers').select('*').eq('id', W).single(),
  db.from('boys_season_rosters').select('*').eq('season_id', 2027).eq('wrestler_id', W),
  db.from('roster_grade_import').select('*').eq('season_id', 2027).eq('school_id', 247).eq('status', 'graduated').ilike('first_name_raw', 'Isaias').ilike('last_name_raw', 'Perez'),
])
writeFileSync('docs/migrations/backups/perez_freshman_senior_before_fix_20261204.json', JSON.stringify({ wrestler: w, roster_line: line, graduated_line: grad }, null, 1))
const ok = (r: { error: { message: string } | null }, what: string) => { if (r.error) throw new Error(`${what}: ${r.error.message}`); console.log('ok', what) }
ok(await db.from('boys_season_rosters').update({ wrestler_id: null, match: 'new' }).eq('season_id', 2027).eq('wrestler_id', W), 'freshman roster line unlinked')
ok(await db.from('wrestlers').update({ grade: 'Sr', graduation_year: 2026, is_active: false, grade_confirmed_at: null, grade_confirmed_source: null }).eq('id', W), 'senior profile: Sr, class of 2026, inactive')
if (grad?.length === 1) ok(await db.from('roster_grade_import').update({ wrestler_id: W }).eq('id', grad[0].id), 'graduated Track line tied to his profile')
