// Kyle 2026-12-08: "lock in the daily challenge templates too" — each girls template takes its boys twin's placement, locked.
import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const pairs: [string, string][] = [['template-1', 'girls-template-1'], ['template-2', 'girls-template-2'], ['boys-generic', 'girls-generic'], ['boys-trivia', 'girls-trivia'], ['boys-brick', 'girls-brick'], ['boys-mat-1', 'girls-mat-1'], ['boys-mat-2', 'girls-mat-2']]
const { data } = await db.from('social_template_placements').select('template_key, placement, locked')
const by = new Map((data ?? []).map(r => [r.template_key, r]))
for (const [boys, girls] of pairs) {
  const b = by.get(boys)
  if (!b) { console.log(girls, '— no boys placement to copy'); continue }
  if (by.get(girls)) { console.log(girls, '— already placed, left as is'); continue }
  const { error } = await db.from('social_template_placements').insert({ template_key: girls, placement: b.placement, locked: true, updated_by: 'claude-code (copied from ' + boys + ')' })
  console.log(girls, error ? `error: ${error.message}` : `locked (from ${boys})`)
}
