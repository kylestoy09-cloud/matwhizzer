import { createClient } from '@supabase/supabase-js'
import { recordDualPredictions } from '../../src/lib/dualPredictions'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const r: any = await recordDualPredictions(db as never, 'M', { seasonId: 2027, dates: ['2026-12-07'], how: 'rebuild', redo: true, dryRun: true })
const { data: saved } = await db.from('dual_predictions').select('dual_meet_id, lineup_home, lineup_away, recorded_at').eq('gender', 'M').eq('match_date', '2026-12-07')
for (const x of r.rows) { const s = saved?.find(y => y.dual_meet_id === x.dual_meet_id); console.log(x.dual_meet_id.slice(0, 8), 'now', x.lineup_home, '-', x.lineup_away, '· saved', s ? `${s.lineup_home}-${s.lineup_away} (${s.recorded_at.slice(11, 16)})` : '—') }
