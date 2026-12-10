// Class years for the history-only profiles (Kyle 2026-12-10: "let's do that on history"). The 12-08 fill
// (class year = last season on file, for careers ending 2022-23 or earlier) left out the 4,976 boys profiles that exist
// only through the history finishes (origin 'history'). They get the same rule: class year = the year of their last
// history finish (seasons are keyed by their ending year, so a 1962 State title → class of 1962). Only profiles with no
// class year are touched. Backup of every id first: docs/migrations/backups/20261210_history_class_year_ids.json.
// Run: npx tsx --env-file=.env.local scripts/fill_history_class_year_20261210.mts [--write]
import { createClient } from '@supabase/supabase-js'
import { writeFileSync } from 'node:fs'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const write = process.argv.includes('--write')

const pages = async <T,>(q: (f: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>) => {
  const out: T[] = []
  for (let f = 0; ; f += 1000) { const { data, error } = await q(f); if (error) throw new Error(error.message); const r = (data ?? []) as T[]; out.push(...r); if (r.length < 1000) break }
  return out
}
const ws = await pages<{ id: string; gender: string }>(f => db.from('wrestlers').select('id, gender').eq('origin', 'history').is('graduation_year', null).order('id').range(f, f + 999))
const ids = new Set(ws.map(w => w.id))
const fin = await pages<{ wrestler_id: string; year: number }>(f => db.from('history_finishes').select('wrestler_id, year').not('wrestler_id', 'is', null).order('id').range(f, f + 999))
const last = new Map<string, number>()
for (const h of fin) if (ids.has(h.wrestler_id)) last.set(h.wrestler_id, Math.max(last.get(h.wrestler_id) ?? 0, h.year))
// any bracket entry would mean more than history: none expected; checked so none is mis-dated
const withEntries = new Set<string>()
const idList = [...ids]
for (let i = 0; i < idList.length; i += 200) {
  const { data } = await db.from('tournament_entries').select('wrestler_id').in('wrestler_id', idList.slice(i, i + 200))
  for (const r of data ?? []) withEntries.add(r.wrestler_id as string)
}
const plan = [...last].filter(([id]) => !withEntries.has(id))
console.log(`history profiles with no class year: ${ids.size}; with a history finish: ${last.size}; with bracket entries too (left out): ${withEntries.size}; to fill: ${plan.length}; no finish (left out): ${ids.size - last.size}`)
const byDecade = new Map<string, number>(); for (const [, y] of plan) { const d = `${Math.floor(y / 10) * 10}s`; byDecade.set(d, (byDecade.get(d) ?? 0) + 1) }
console.log('by decade:', [...byDecade].sort().map(([d, n]) => `${d} ${n}`).join(', '))
if (!write) { console.log('dry run: add --write'); process.exit(0) }
writeFileSync('docs/migrations/backups/20261210_history_class_year_ids.json', JSON.stringify({ note: 'graduation_year was null for every id; set to the year of the last history finish', rows: plan.map(([id, year]) => ({ id, year })) }))
const byYear = new Map<number, string[]>(); for (const [id, y] of plan) byYear.set(y, [...(byYear.get(y) ?? []), id])
let done = 0
for (const [year, list] of byYear) for (let i = 0; i < list.length; i += 200) {
  const { error, count } = await db.from('wrestlers').update({ graduation_year: year }, { count: 'exact' }).in('id', list.slice(i, i + 200)).is('graduation_year', null)
  if (error) throw new Error(`${year}: ${error.message}`)
  done += count ?? 0
}
const { count: left } = await db.from('wrestlers').select('id', { count: 'exact', head: true }).eq('origin', 'history').is('graduation_year', null)
console.log(`written ${done}; history profiles still without a class year: ${left}`)
