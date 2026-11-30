// Kyle 2026-11-28 ("anthony rodriguez has two profiles at lakeland…" → "yeah"): 10 boys wrestlers were tied to last
// season's (2025-26) roster lines at TWO schools. In each case every bout that season is at one school, and the other
// school's line is a different kid: a profile with exactly that name already exists at that school and its grade fits.
// The stray line moves to that profile (wrestler_id), and a missing grade / class is filled from the line (grade a year
// on). Nothing deleted; backup first. The 5 profiles holding two kids' bouts and the 2 girls listed at two schools are
// left for Kyle.
//   npx tsx --env-file=.env.local scripts/retie_stray_roster_lines_20261128.mts [--apply]
import { createClient } from '@supabase/supabase-js'
import { writeFileSync } from 'fs'
import { logAdmin } from '../src/lib/adminLog'
const APPLY = process.argv.includes('--apply')
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
// [roster line, from profile (bouts elsewhere), to profile (same name at the line's school)]
const MOVES: [string, string, string][] = [
  ['cea39318-39a3-40be-a311-9a1f1cd5ce10', '541f9509-d7bf-496c-bf5a-99094489cd54', '2740b45d-c6d0-4661-a571-8ab64e9b82bb'], // Anthony Flores → Pemberton
  ['12268c00-8d61-477a-9ced-c0a6b1c6f468', '11ad2328-22b4-4452-87ff-20bb406d2629', '7e507f9d-cb49-46e3-9726-f06dad8eecdd'], // Aiden Brown → Scotch Plains-Fanwood
  ['17203b1f-348c-474e-b449-5dae2b56d330', 'ae0c487d-34bb-4150-bb52-797920075dcb', '531c8e60-16aa-4fcd-abe4-e128d35e5a97'], // Kevin Hernandez → Lyndhurst-NA
  ['1a0a2e91-2751-4e50-b576-bb2764ebd290', 'b2731464-9d88-4ddc-a645-d67a4a26e286', 'ce3511b1-94fe-4ae9-81e4-88513db19185'], // Ryan Kim → Fort Lee
  ['430d9cd1-e9d3-4d24-921e-d4d5c736ea8c', 'bc2c6a27-419a-4667-97a5-dfd29e652b38', '89411bde-18db-4e82-bc04-8e4f491e6f78'], // Joseph Paretti → Elmwood Park
  ['2b4a7944-bb95-4d57-8c51-753d184c66ca', '77d4fde3-0640-409e-9021-e3b3eb41ad47', '36ed56a4-af58-49d4-ba27-051244eca4e7'], // Anthony Rodriguez → Lakeland
  ['6fac6f23-e832-42ea-98cb-07eb4d0a735b', 'd5aa105b-3d09-4536-a43b-72b34b7fdd2b', '04674eee-d599-4be7-a12d-d72ac176f9d2'], // Youssef Adam → Raritan
  ['8b13ae29-e470-4787-b0f5-f17a54ca0972', 'b2cd53bd-6dd0-410a-88c3-22a668337707', '773f3915-8ec0-403e-a7d1-c01fd63a056a'], // Alexander Reyes → North Brunswick
  ['980aa464-c5b8-49e3-b557-b22bbd84b6f7', '234246be-d03a-4914-bd57-4b3008392891', 'cf1a48ab-01eb-479c-8e7a-be43aec30c6b'], // Aiden Gonzalez → Somerville
  ['ed769bf1-ed9d-44a5-a85b-b3e2bdff9f67', '69cab96d-2088-4561-b880-e56e2688a2c9', '914e2eb8-9a6e-4028-9d20-87b13d9e9d40'], // Christian Ramirez → Lakeland
]
const NEXT: Record<string, string | null> = { Fr: 'So', So: 'Jr', Jr: 'Sr', Sr: null }
const CLASS: Record<string, number> = { Fr: 2029, So: 2028, Jr: 2027, Sr: 2026 } // class year from a 2025-26 grade
const lines = (await db.from('roster_grade_import').select('*').in('id', MOVES.map(m => m[0]))).data!
const profiles = (await db.from('wrestlers').select('*').in('id', MOVES.map(m => m[2]))).data!
const plan = MOVES.map(([lid, from, to]) => {
  const l = lines.find(x => x.id === lid)!, p = profiles.find(x => x.id === to)!
  if (l.wrestler_id !== from || l.season_id !== 2026) throw new Error(`line ${lid} changed: ${l.wrestler_id} ${l.season_id}`)
  const fill: Record<string, unknown> = {}
  if (p.grade == null && NEXT[l.grade]) Object.assign(fill, { grade: NEXT[l.grade], grade_confirmed_source: 'roster_upload', grade_confirmed_at: new Date().toISOString() })
  if (p.graduation_year == null && CLASS[l.grade]) fill.graduation_year = CLASS[l.grade]
  return { l, p, fill }
})
for (const x of plan) console.log(`${x.l.first_name_raw} ${x.l.last_name_raw}`.padEnd(20), 'line', x.l.grade, x.l.weight_class, '→', x.p.id.slice(0, 8), 'grade', x.p.grade, Object.keys(x.fill).length ? 'fill ' + JSON.stringify({ grade: x.fill.grade, graduation_year: x.fill.graduation_year }) : '')
if (!APPLY) process.exit(0)
writeFileSync('docs/migrations/backups/20261128_retie_stray_roster_lines.json', JSON.stringify({ lines, profiles }, null, 1))
for (const x of plan) {
  let r = await db.from('roster_grade_import').update({ wrestler_id: x.p.id, confirmed_by: 'claude (for Kyle): stray line moved to the same-name profile at the school', updated_at: new Date().toISOString() }).eq('id', x.l.id).eq('wrestler_id', x.l.wrestler_id)
  if (r.error) throw r.error
  if (Object.keys(x.fill).length) { r = await db.from('wrestlers').update(x.fill).eq('id', x.p.id); if (r.error) throw r.error }
}
await logAdmin(db as never, { admin_email: 'kyle.stoy09@gmail.com', action: 'roster_lines_retied', details: { moves: plan.map(x => ({ line: x.l.id, from: x.l.wrestler_id, to: x.p.id, fill: x.fill })) } })
console.log('applied', plan.length)
