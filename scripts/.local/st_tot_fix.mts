// Kyle 2026-12-08: the Totals Yesterday line was in the boys draft twice (checked before and after the totals changed).
import { createClient } from '@supabase/supabase-js'
import { writeFileSync } from 'fs'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data: d } = await db.from('boys_seven_things').select('id, tabs, updated_at').eq('status', 'draft').single()
writeFileSync('docs/migrations/backups/20261208_boys_seven_things_draft_before_totals_dedupe.json', JSON.stringify(d, null, 2))
const tabs = (d!.tabs as any[]).map(t => {
  const tot = t.picks.filter((p: any) => p.panel === 'Totals')
  if (!tot.length) return t
  const last = new Map<string, any>(); for (const p of tot) last.set(p.cells[0] === 'Season' ? 'season' : 'day', p)
  const kept = [...last.entries()].map(([k, p]) => ({ ...p, id: `Totals|${k}` }))
  console.log(t.key, 'Totals picks', tot.length, '→', kept.length, kept.map(p => p.cells.slice(0, 3).join(' ')))
  return { ...t, picks: [...t.picks.filter((p: any) => p.panel !== 'Totals'), ...kept] }
})
const { error } = await db.from('boys_seven_things').update({ tabs }).eq('id', d!.id).eq('updated_at', d!.updated_at)
console.log(error?.message ?? 'saved')
