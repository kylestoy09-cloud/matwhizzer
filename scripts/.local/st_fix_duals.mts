// Kyle 2026-12-08: My Top Duals showed each dual twice (a moved line was checked again under a new id).
import { createClient } from '@supabase/supabase-js'
import { writeFileSync } from 'fs'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data: d } = await db.from('boys_seven_things').select('id, tabs, updated_at').eq('status', 'draft').single()
writeFileSync('docs/migrations/backups/20261208_boys_seven_things_draft_before_top_duals_dedupe.json', JSON.stringify(d, null, 2))
const { data: meets } = await db.from('dual_meets').select('id, team1:schools!team1_school_id(display_name), team2:schools!team2_school_id(display_name)').eq('meet_date', '2026-12-07').eq('season_id', 2027)
const idOf = (name: string) => (meets as any[]).find(m => m.team1?.display_name === name || m.team2?.display_name === name)?.id
const tabs = (d!.tabs as any[]).map(t => {
  if (t.key !== 'state') return t
  const mine = t.picks.filter((p: any) => p.panel === 'My Top Duals')
  const latest = new Map<string, any>(); for (const p of mine) latest.set(p.cells[1], p)   // last checked wins
  const fixed = [...latest.values()].map(p => {
    const dual = p.cells[1].includes('Kingsway') ? idOf('Kingsway') : idOf('Christian Brothers')
    if (!dual) throw new Error(`no dual for ${p.cells[1]}`)
    return { ...p, id: `My Top Duals|${dual}` }
  })
  console.log('My Top Duals picks', mine.length, '→', fixed.length, fixed.map(p => p.cells.slice(0, 2).join(' ')))
  return { ...t, picks: [...t.picks.filter((p: any) => p.panel !== 'My Top Duals'), ...fixed] }
})
const { error } = await db.from('boys_seven_things').update({ tabs }).eq('id', d!.id).eq('updated_at', d!.updated_at)
console.log(error?.message ?? 'saved')
