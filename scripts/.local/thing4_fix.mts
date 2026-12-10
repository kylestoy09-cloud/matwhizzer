// Kyle 2026-12-08: box 4 of boys No. 2 was saved highlighted and the editor couldn't take it off.
import { createClient } from '@supabase/supabase-js'
import { writeFileSync } from 'fs'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const ID = '4fe87865-ef3c-49e7-ab04-84ccee4b766d'
const { data: d } = await db.from('boys_seven_things').select('id, tabs, updated_at').eq('id', ID).single()
writeFileSync('docs/migrations/backups/20261208_boys_seven_things_no2_before_highlight_removal.json', JSON.stringify(d, null, 2))
let changed = 0
const tabs = (d!.tabs as any[]).map(t => ({ ...t, things: t.things.map((h: string) => { if (!/Justin Marcello/.test(h) || !/<mark>/.test(h)) return h; changed++; return h.replace(/<\/?mark>/g, '') }) }))
const { error } = await db.from('boys_seven_things').update({ tabs, updated_at: new Date().toISOString() }).eq('id', ID).eq('updated_at', d!.updated_at)
console.log(error?.message ?? `boxes changed: ${changed}`)
