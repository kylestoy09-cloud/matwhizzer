// Kyle 2026-12-08: the Chris Owen Final Bout Victory (34–33) stayed in the report after the line left the Snap Shot.
import { createClient } from '@supabase/supabase-js'
import { writeFileSync } from 'fs'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data: d } = await db.from('boys_seven_things').select('id, tabs, updated_at').eq('status', 'draft').single()
writeFileSync('docs/migrations/backups/20261208_boys_seven_things_draft_before_final_bout_removal.json', JSON.stringify(d, null, 2))
const tabs = (d!.tabs as any[]).map(t => ({ ...t, picks: t.picks.filter((p: any) => !(p.panel === 'Final Bout Victories' && p.cells.includes('Chris Owen'))) }))
const before = (d!.tabs as any[]).reduce((n, t) => n + t.picks.length, 0), after = tabs.reduce((n, t) => n + t.picks.length, 0)
const { error } = await db.from('boys_seven_things').update({ tabs }).eq('id', d!.id).eq('updated_at', d!.updated_at)
console.log(error?.message ?? `saved: picks ${before} → ${after}`)
