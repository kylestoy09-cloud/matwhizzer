import { createClient } from '@supabase/supabase-js'
import { searchWrestlers } from '../../src/lib/wrestlerSearch'
import { h2hEligibility } from '../../src/lib/h2hEligible'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const a = await db.from('in_season_tournaments_girls').select('id', { count: 'exact', head: true })
console.log('in_season_tournaments_girls:', a.error ? `missing (${a.error.message.slice(0, 60)})` : `exists, ${a.count} rows`)
const { data: gb } = await db.from('tournament_bouts_girls').select('in_season_tournament_id').limit(1)
const id = gb?.[0]?.in_season_tournament_id
const inMain = await db.from('in_season_tournaments').select('id, season').eq('id', id).maybeSingle()
console.log('a girls bout\'s tournament is in in_season_tournaments:', !!inMain.data)
const ok = await h2hEligibility('M')
for (const q of ['Smith', 'Rodriguez', 'Johnson']) {
  const r = await searchWrestlers(db as never, q, 'M', { limit: 120, offset: 0 })
  const all = await searchWrestlers(db as never, q, 'M', { limit: 500, offset: 0 })
  const e120 = r.rows.filter(x => ok(x.id, x.class_year)).length, eAll = all.rows.filter(x => ok(x.id, x.class_year)).length
  console.log(q, 'total', all.total, '· eligible in first 120:', e120, '· eligible in all:', eAll)
}
