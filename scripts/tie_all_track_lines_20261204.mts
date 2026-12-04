// Kyle 2026-12-04: "why aren't we linking confirmed info?" — the 11/28 tie (scripts/tie_pool_to_wrestlers_20261128.mts)
// skipped stored Track lines the rollover had already marked graduated, so those seniors' profiles had no grade and
// stayed active (Isaias Perez). Now every unlinked stored Track line with exactly ONE active NJ profile of that name at
// the same school, grades a year apart at most, is tied to it (as the 11/28 rule, any status); the profile takes the
// line's grade (a graduated line: Sr, class of last season, inactive — as the rest of that class). Lines 2+ grades off
// the profile go to the roster grade review (status wrestler_matched), and the 8 2026-27 roster lines whose grade isn't
// one year past last season's go to the Roster Import review (status review). Backups first.
import { createClient } from '@supabase/supabase-js'
import { writeFileSync } from 'fs'
import { fetchAllRows } from '@/lib/fetchAllRows'
import { schoolIdsOfWrestlers } from '@/lib/hubSchools'
import { personKey } from '@/lib/trackIntake/rosters'
const APPLY = process.argv.includes('--apply')
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
const N: Record<string, number> = { Fr: 9, So: 10, Jr: 11, Sr: 12 }
const SEASON = 2027, now = new Date().toISOString(), WHO = 'claude (for Kyle): same name at the same school, any status (2026-12-04)'
const backup: Record<string, unknown[]> = { lines: [], wrestlers: [], review_pool: [], review_roster: [] }
const plan: { g: string; line: any; w: any }[] = [], review: { line: any; w: any }[] = []
for (const g of ['M', 'F']) {
  const pool = (await fetchAllRows<any>((f, t) => db.from('roster_grade_import').select('*').eq('gender', g).is('wrestler_id', null).not('school_id', 'is', null).order('id').range(f, t))).data
  const ws = (await fetchAllRows<any>((f, t) => db.from('wrestlers').select('id, first_name, last_name, grade, graduation_year, is_active').eq('gender', g).eq('is_oos', false).eq('is_active', true).order('id').range(f, t))).data
  const byKey = new Map<string, any[]>(); for (const w of ws) { const k = personKey(`${w.first_name} ${w.last_name}`); byKey.set(k, [...(byKey.get(k) ?? []), w]) }
  const cands = pool.filter(p => byKey.has(personKey(`${p.first_name_raw} ${p.last_name_raw}`)))
  const sch = await schoolIdsOfWrestlers(db as never, [...new Set(cands.flatMap(p => byKey.get(personKey(`${p.first_name_raw} ${p.last_name_raw}`))!.map(w => w.id)))])
  for (const p of cands) {
    const here = byKey.get(personKey(`${p.first_name_raw} ${p.last_name_raw}`))!.filter(w => sch.get(w.id) === p.school_id)
    if (here.length !== 1) continue
    const w = here[0]
    if (w.grade && p.grade && Math.abs(N[w.grade] - N[p.grade]) > 1) { review.push({ line: p, w }); continue }
    plan.push({ g, line: p, w })
  }
}
// the 2026-27 roster lines whose grade isn't one year past last season's Track grade (boys)
const lines27 = (await fetchAllRows<any>((f, t) => db.from('boys_season_rosters').select('*').eq('season_id', SEASON).eq('status', 'confirmed').not('wrestler_id', 'is', null).order('id').range(f, t))).data
const prev = new Map<string, string>()
for (let i = 0; i < lines27.length; i += 300) { const { data } = await db.from('roster_grade_import').select('wrestler_id, grade').eq('season_id', SEASON - 1).in('wrestler_id', lines27.slice(i, i + 300).map(l => l.wrestler_id)); for (const r of data ?? []) prev.set(r.wrestler_id, r.grade) }
const odd = lines27.filter(l => prev.has(l.wrestler_id) && N[l.grade] && N[prev.get(l.wrestler_id)!] && N[l.grade] !== N[prev.get(l.wrestler_id)!] + 1)
const retire = plan.filter(x => x.line.status === 'graduated')
console.log(`tie ${plan.length} (retire ${retire.length} graduated seniors, grade filled on ${plan.filter(x => !x.w.grade).length}) · to the roster grade review ${review.length} · to the Roster Import review ${odd.length}`)
if (!APPLY) process.exit(0)
backup.lines = plan.map(x => x.line); backup.review_pool = review.map(x => x.line); backup.review_roster = odd
const wIds = [...new Set([...plan, ...review].map(x => x.w.id))]
for (let i = 0; i < wIds.length; i += 200) backup.wrestlers.push(...((await db.from('wrestlers').select('*').in('id', wIds.slice(i, i + 200))).data ?? []))
writeFileSync('docs/migrations/backups/tie_all_track_lines_before_20261204_${Date.now()}.json', JSON.stringify(backup, null, 1))
let tied = 0, graded = 0, retired = 0
for (const x of plan) {
  const e1 = (await db.from('roster_grade_import').update({ status: x.line.status === 'graduated' ? 'graduated' : 'confirmed', wrestler_id: x.w.id, confirmed_by: WHO, confirmed_at: now }).eq('id', x.line.id).is('wrestler_id', null)).error
  if (e1) throw e1; tied++
  // the line's grade: a graduated line is last season's senior; another is this season's grade
  const patch: Record<string, unknown> = x.line.status === 'graduated'
    ? { grade: 'Sr', graduation_year: SEASON - 1, is_active: false }
    : x.line.grade && N[x.line.grade] ? { grade: x.line.grade, graduation_year: SEASON + (12 - N[x.line.grade]) } : {}
  if (!Object.keys(patch).length) continue
  if (x.line.status !== 'graduated' && x.w.grade) continue   // a grade on file stays (within a year of Track's)
  const e2 = (await db.from('wrestlers').update({ ...patch, grade_confirmed_at: now, grade_confirmed_source: 'roster_upload' }).eq('id', x.w.id)).error
  if (e2) throw e2
  if (x.line.status === 'graduated') retired++; else graded++
}
for (const x of review) { const e = (await db.from('roster_grade_import').update({ status: 'wrestler_matched', wrestler_id: x.w.id }).eq('id', x.line.id).is('wrestler_id', null)).error; if (e) throw e }
for (const l of odd) { const e = (await db.from('boys_season_rosters').update({ status: 'review', review_reason: `Grade: last season ${prev.get(l.wrestler_id)} on Track, now ${l.grade} — the same kid?` }).eq('id', l.id)).error; if (e) throw e }
console.log(`applied: tied ${tied}, graded ${graded}, retired ${retired}, roster grade review ${review.length}, Roster Import review ${odd.length}`)
