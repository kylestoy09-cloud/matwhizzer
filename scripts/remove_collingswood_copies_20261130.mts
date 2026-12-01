// Collingswood's 2025-26 Track roster was loaded on 2026-09-15 under College Achieve Paterson Charter (school 71);
// on 9/17 it was loaded again correctly (Collingswood 238), but the wrong copies stayed and the 2026-11-11 rollover
// carried them into the 2026-27 roster pool at College Achieve. Removes the 2026-27 College Achieve rows whose name is
// on Collingswood's page of the source document (not on College Achieve's) and that also have their correct Collingswood row. Everything else at
// College Achieve stays. Checks every reference first; backup in docs/migrations/backups/. Dry run unless --apply.
import { createClient } from '@supabase/supabase-js'
import { execFileSync } from 'child_process'
import { writeFileSync } from 'fs'
const apply = process.argv.includes('--apply')
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const DOC = '../Whizzer Upload/2025-26/2025-26 Boys Data/school rosters with grades 2026 class .rtf'
const text = execFileSync('textutil', ['-convert', 'txt', '-stdout', DOC], { encoding: 'utf8', maxBuffer: 64 << 20 })
const L = text.split('\n').map(l => l.trim())
const a = L.indexOf('Collingswood Roster'), b = L.findIndex((l, i) => i > a && / Roster$/.test(l) && l !== 'Collingswood Roster')
const n = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '')
const docNames = new Set(L.slice(a, b).filter(Boolean).map(n))
const { data: pool } = await db.from('roster_grade_import').select('*').eq('school_id', 71).eq('season_id', 2027).eq('gender', 'M')
// College Achieve's own page (a name on both pages stays)
const c = L.indexOf('College Achieve Paterson Charter Roster')
const caNames = new Set(L.slice(c, a).filter(Boolean).map(n))
// the correct Collingswood copy (any season, any status)
const { data: coll } = await db.from('roster_grade_import').select('first_name_raw, last_name_raw').eq('school_id', 238).eq('gender', 'M')
const collNames = new Set((coll ?? []).map(r => n(r.first_name_raw + r.last_name_raw)))
const drop = (pool ?? []).filter(r => { const k = n(r.first_name_raw + r.last_name_raw); return docNames.has(k) && !caNames.has(k) && collNames.has(k) })
const keep = (pool ?? []).filter(r => !drop.includes(r))
console.log(`College Achieve 2026-27 pool rows: ${pool?.length}; Collingswood copies: ${drop.length}; staying: ${keep.length} (${keep.map(r => `${r.first_name_raw} ${r.last_name_raw}`).join(', ')})`)
const by: Record<string, number> = {}; for (const r of drop) by[r.status] = (by[r.status] ?? 0) + 1; console.log('by status', JSON.stringify(by))
// references: anything pointing at these rows (wrestler links, season roster lines)
const ids = drop.map(r => r.id)
const refs: Record<string, number> = {}
for (const [t, c] of [['boys_season_rosters', 'pool_id'], ['girls_season_rosters', 'pool_id']] as const) {
  const r = await db.from(t).select('id', { count: 'exact', head: true }).in(c, ids); if (r.error) { console.log(t, c, JSON.stringify(r.error), r.status); throw new Error("ref check failed") }; refs[`${t}.${c}`] = r.count ?? 0
}
const linked = drop.filter(r => r.wrestler_id).length
console.log('references', JSON.stringify(refs), 'rows linked to a wrestler', linked)
if (Object.values(refs).some(x => x) || linked) { console.log('STOP: these rows are referenced'); process.exit(1) }
if (!apply) { console.log('dry run'); process.exit(0) }
writeFileSync('docs/migrations/backups/20261130_collingswood_copies_at_college_achieve.json', JSON.stringify(drop, null, 1))
const { data: del, error } = await db.from('roster_grade_import').delete().in('id', ids).select('id')
if (error) throw new Error(error.message)
console.log('deleted', del?.length)
