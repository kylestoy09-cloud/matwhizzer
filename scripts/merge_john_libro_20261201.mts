// "? JohnLibro" (1987 North Brunswick region champ) is John Libro (state 5th that year): one wrestler on two history
// profiles. Kyle 2026-12-01: "you can also merge john libro". Uses the same merge as the College review button
// (mergeNjProfiles: moves every row, keeps an undo for each step). Run with --go to apply; dry run by default.
import { createClient } from '@supabase/supabase-js'
import { mergeNjProfiles } from '../src/lib/profileMerge'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const keep = '687c092a-0cd3-4528-b6de-e8c24a0560d9', drop = 'a931dee5-ca64-46dd-ae30-6fb782c88962'
const go = process.argv.includes('--go')
const r = await mergeNjProfiles(db as any, { keep, drop, name: null, admin: 'script:merge_john_libro_20261201', dryRun: !go })
console.log(JSON.stringify(r, null, 1))
