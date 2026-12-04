// Kyle 2026-12-04: "have the scale take them over" — the 23 in-state individual tournaments whose rating (carried from
// last season) differed from the scale get the scale's mark, then Update ratings applies the scale. Backed up first.
import { createClient } from '@supabase/supabase-js'
import { writeFileSync } from 'fs'
import { ratingReport, autoRate } from '@/lib/tournamentRating'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
const { rows } = await ratingReport('M', '2026-27', db as never, true)
const take = rows.filter(r => !r.oos && r.basis !== 'none' && r.rated != null && !r.auto && r.rated !== r.scale)
writeFileSync('docs/migrations/backups/tournament_ratings_before_scale_takeover_20261204.json', JSON.stringify(take.map(r => ({ registry_id: r.registry_id, tid: r.tid, name: r.name, rated: r.rated, scale: r.scale })), null, 1))
console.log('taking over', take.length)
const { error } = await db.from('tournament_registry').update({ point_value_auto: true }).in('id', take.map(r => r.registry_id))
if (error) throw error
const out = await autoRate('M', db as never)
console.log('updated', (out as any).set); for (const c of out.changed) console.log('  ', c); console.log('yours still differing:', out.yours.length)
