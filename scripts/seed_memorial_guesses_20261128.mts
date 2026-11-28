// Kyle 2026-11-28: "you can guess to start and have the ones you think are marked already and i'll just scan and update".
// Marks (guessed = true) every tournament named for a person, by any edition's name; "Memorial" in the name is the
// confident ones, the rest may honor someone living (Kyle scans). Never over a row Kyle has set (guessed = false).
//   node --env-file=.env.local scripts/seed_memorial_guesses_20261128.mts [--apply]
import { createClient } from '@supabase/supabase-js'
import { readFileSync } from 'fs'
import { rootsOf, memorialTable } from '../src/lib/tournamentMemorials'
// the research drafts (data/memorials/research_2026-11-28.json): story + sources per honoree
const research = JSON.parse(readFileSync('data/memorials/research_2026-11-28.json', 'utf8')) as Record<'M' | 'F', Record<string, { story: string; sources: string }>>
const APPLY = process.argv.includes('--apply')
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const GUESS: Record<'M' | 'F', [RegExp, string | null][]> = {
  M: [
    [/Linn Crawn/i, 'Linn Crawn'], [/Pete Adams/i, 'Pete Adams'], [/Ricky I\b/i, 'Ricky I'], [/Ron Mazzola/i, 'Ron Mazzola'],
    [/SHP Alumni Memorial/i, null], [/West Memorial/i, null], [/George Jockish/i, 'George Jockish'], [/Bart Payne/i, 'Bart Payne'],
    [/Dan Allen/i, 'Dan Allen'], [/Doc Buchanan/i, 'Doc Buchanan'], [/Frank M\. Dawson/i, 'Frank M. Dawson Jr.'], [/Harry McLaughlin/i, 'Harry McLaughlin'],
    [/Howdy Duncan/i, 'Howdy Duncan'], [/John Goles/i, 'John Goles'], [/Vogeding/i, 'John and Betty Vogeding'], [/Marinelli/i, 'Marinelli'],
    [/Mike Dessino/i, 'Mike Dessino'], [/Robin Leff/i, 'Robin Leff'], [/Ronald Bond/i, 'Ronald Bond'], [/Sam Cali/i, 'Sam Cali'],
    [/Schulman/i, 'Schulman'], [/Tim Groves/i, 'Tim Groves'], [/Walter Woods/i, 'Walter Woods'], [/Pandy-Leh/i, 'Wendy Pandy-Leh'],
    [/Gary Vittorio/i, 'Gary Vittorio'],
  ],
  F: [[/Ron Mazzola/i, 'Ron Mazzola'], [/Howdy Duncan/i, 'Howdy Duncan'], [/Ralph Wetzel/i, 'Ralph Wetzel'], [/Sam Cali/i, 'Sam Cali']],
}
for (const g of ['M', 'F'] as const) {
  const T = g === 'F' ? 'in_season_tournaments_girls' : 'in_season_tournaments'
  const { data: eds, error } = await db.from(T).select('id, name, season').limit(10000)
  if (error) throw error
  const roots = await rootsOf(db as never, g)
  const { data: have, error: hErr } = await db.from(memorialTable(g)).select('root_id, guessed')
  if (hErr) throw hErr
  const kyle = new Set((have ?? []).filter(h => !h.guessed).map(h => h.root_id))
  const rows = new Map<string, { root_id: string; is_memorial: boolean; guessed: boolean; honoree: string | null; story: string | null; sources: string }>()
  for (const e of eds ?? []) for (const [re, honoree] of GUESS[g]) if (re.test(e.name)) {
    const root = roots.get(e.id) ?? e.id
    const r = honoree ? research[g][honoree] : undefined
    if (!kyle.has(root)) rows.set(root, { root_id: root, is_memorial: true, guessed: true, honoree, story: r?.story ?? null, sources: [/memorial/i.test(e.name) ? 'name says Memorial' : 'named for a person (a guess)', r?.sources].filter(Boolean).join(' · ') })
  }
  console.log(g, rows.size, [...rows.values()].map(r => r.honoree ?? '(no name)').join(', '))
  if (APPLY && rows.size) { const { error: e } = await db.from(memorialTable(g)).upsert([...rows.values()], { onConflict: 'root_id' }); if (e) throw e }
}
