// Middle School Hub overhaul (Kyle 2026-11-29): estimated class years for kids with none, from every result's
// division and season (src/lib/hubAgeBands.ts). Only empty or estimated class years are (re)written; each is marked
// class_year_estimated. (Rerun 2026-11-29 after the age table was corrected from measured grades.) Needs docs/migrations/20261129_ms_hub_class_estimate_sex.sql. Backup of the ids filled.
//   npx tsx --tsconfig tsconfig.json --env-file=.env.local scripts/ms_hub_class_estimates_20261129.mts [--apply]
import { createClient } from '@supabase/supabase-js'
import { writeFileSync } from 'fs'
import { fetchAllRows } from '../src/lib/fetchAllRows'
import { estimateClassYear } from '../src/lib/hubAgeBands'
import { logAdmin } from '../src/lib/adminLog'
const APPLY = process.argv.includes('--apply')
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const all = async (t: string, c: string) => { const r = await fetchAllRows<any>((f, to) => db.from(t).select(c).order('id').range(f, to)); if (r.error) throw new Error(`${t}: ${r.error.message}`); return r.data }
const ev = new Map((await all('mixed_hub_events', 'id, season')).map(e => [e.id, e.season]))
const res = new Map<number, { division: string | null; season: number }[]>()
const put = (id: number | null, division: string | null, e: number) => { const s = ev.get(e); if (id && s) (res.get(id) ?? res.set(id, []).get(id)!).push({ division, season: s }) }
for (const p of await all('mixed_hub_placements', 'id, event_id, division, prospect_id')) put(p.prospect_id, p.division, p.event_id)
for (const b of await all('mixed_hub_bouts', 'id, event_id, division, winner_prospect_id, loser_prospect_id')) { put(b.winner_prospect_id, b.division, b.event_id); put(b.loser_prospect_id, b.division, b.event_id) }
const empty = (await all('mixed_prospects', 'id, class_year, class_year_estimated')).filter(p => p.class_year == null || p.class_year_estimated)
const est = empty.map(p => ({ id: p.id, was: p.class_year as number | null, y: estimateClassYear(res.get(p.id) ?? []) }))
const clear = est.filter(x => x.y == null && x.was != null).map(x => x.id)   // an earlier estimate the new table can't make
const fill = est.filter((x): x is { id: number; was: number | null; y: number } => x.y != null && x.y !== x.was)
const by: Record<number, number> = {}; for (const f of fill) by[f.y] = (by[f.y] ?? 0) + 1
console.log('empty or estimated', empty.length, '→ (re)filled', fill.length, '| cleared', clear.length, by)
if (!APPLY) process.exit(0)
writeFileSync(`docs/migrations/backups/20261129_ms_hub_class_estimates_${Date.now()}.json`, JSON.stringify(est))
const groups = new Map<number, number[]>(); for (const f of fill) (groups.get(f.y) ?? groups.set(f.y, []).get(f.y)!).push(f.id)
for (const [y, ids] of groups) for (let i = 0; i < ids.length; i += 500) {
  const { error } = await db.from('mixed_prospects').update({ class_year: y, class_year_estimated: true }).in('id', ids.slice(i, i + 500)).or('class_year.is.null,class_year_estimated.eq.true')
  if (error) throw error
}
for (let i = 0; i < clear.length; i += 500) { const { error } = await db.from('mixed_prospects').update({ class_year: null, class_year_estimated: false }).in('id', clear.slice(i, i + 500)).eq('class_year_estimated', true); if (error) throw error }
await logAdmin(db as never, { admin_email: 'kyle.stoy09@gmail.com', action: 'ms_hub_class_estimates', details: { filled: fill.length, byClass: by } })
console.log('applied')
