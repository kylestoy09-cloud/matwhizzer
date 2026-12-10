import { createClient } from '@supabase/supabase-js'
import { searchWrestlers } from '../../src/lib/wrestlerSearch'
import { h2hEligibility } from '../../src/lib/h2hEligible'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
for (const g of ['M', 'F'] as const) {
  const ok = await h2hEligibility(g)
  let n = 0, total = 0
  for (let f = 0; ; f += 1000) { const { data } = await db.from('wrestlers').select('id, graduation_year').eq('gender', g).eq('is_oos', false).order('id').range(f, f + 999); for (const w of data ?? []) { total++; if (ok(w.id, w.graduation_year)) n++ } if (!data || data.length < 1000) break }
  console.log(g, 'eligible', n, 'of', total)
}
const ok = await h2hEligibility('M')
for (const q of ['Castellanos', 'Kuhn']) {
  const r = await searchWrestlers(db as never, q, 'M', { limit: 120, offset: 0 })
  console.log(q, '→ all-time', r.rows.length, '· H2H', r.rows.filter(x => ok(x.id, x.class_year)).map(x => `${x.first_name} ${x.last_name} (${x.class_year ?? '—'})`).join(', '))
}
