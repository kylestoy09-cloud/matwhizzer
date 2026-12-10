// Kyle 2026-12-08: report lines doubled when a checked line's numbers changed (it was saved under what it showed).
import { createClient } from '@supabase/supabase-js'
import { writeFileSync } from 'fs'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const apply = process.argv.includes('--apply')
for (const T of ['boys_seven_things', 'girls_seven_things']) {
  const { data: d } = await db.from(T).select('id, tabs, updated_at').eq('status', 'draft').maybeSingle()
  if (!d) continue
  if (apply) writeFileSync(`docs/migrations/backups/20261208_${T}_draft_before_report_dedupe.json`, JSON.stringify(d, null, 2))
  const shape = (p: any) => `${p.panel}|${p.cells.slice(1).map((c: string) => c.replace(/[\d.,%()–\-:]+/g, '#')).join('|')}`
  const tabs = (d.tabs as any[]).map(t => {
    const last = new Map<string, any>()
    for (const p of t.picks) last.set(shape(p), p)       // the last checked of each wins
    const kept = new Set(last.values())
    const gone = t.picks.filter((p: any) => !kept.has(p))
    for (const p of gone) console.log(T, t.key, 'drop', p.panel, '|', p.cells.join(' · '))
    return { ...t, picks: t.picks.filter((p: any) => kept.has(p)) }
  })
  if (apply) { const { error } = await db.from(T).update({ tabs }).eq('id', d.id).eq('updated_at', d.updated_at); console.log(T, error?.message ?? 'saved') }
}
