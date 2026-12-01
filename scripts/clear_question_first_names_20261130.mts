// Kyle 2026-11-30: "let's get rid of ? names". 40 NJ Wrestling History profiles (1939–1996) were made with first name
// "?" because NJWH printed only a surname. The "?" is cleared, so the profile reads as the name was printed (the surname).
// Needs docs/migrations/20261130_wrestler_name_history_surname_only.sql. "? JohnLibro" (1987 North Brunswick region
// champ) is left out: he is John Libro (state 5th that year), a merge, not a rename. "? Doug" (1980 Hunterdon Central)
// keeps the one name NJWH printed. Backup: docs/migrations/backups/20261130_question_first_names.json. Dry run unless --apply.
import { createClient } from '@supabase/supabase-js'
import { writeFileSync } from 'fs'
const apply = process.argv.includes('--apply')
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data: rows, error } = await db.from('wrestlers').select('id, first_name, last_name, gender, origin').eq('first_name', '?')
if (error) throw new Error(error.message)
console.log(`${rows!.length} profiles with first name "?"`)
const plan = rows!.filter(w => w.last_name !== 'JohnLibro').map(w => ({ ...w, to: { first_name: '', last_name: w.last_name } }))
console.log(`clearing ${plan.length} (JohnLibro left for a merge)`)
if (!apply) { console.log('dry run'); process.exit(0) }
writeFileSync('docs/migrations/backups/20261130_question_first_names.json', JSON.stringify(rows, null, 1))
let n = 0
for (const p of plan) { const { error: e } = await db.from('wrestlers').update(p.to).eq('id', p.id).eq('first_name', '?'); if (e) throw new Error(`${p.last_name}: ${e.message}`); n++ }
const { count } = await db.from('wrestlers').select('id', { count: 'exact', head: true }).eq('first_name', '?')
console.log(`updated ${n}; profiles still "?": ${count}`)
