import { createClient } from '@supabase/supabase-js'
import { snapshotTotals } from '../../src/lib/snapshot/totals'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data: ms } = await db.from('dual_meets_girls').select('id, meet_date, meet_kind, team1:schools!team1_school_id(display_name), team2:schools!team2_school_id(display_name), team1_score, team2_score, created_at, season_id').eq('meet_date', '2026-12-07')
for (const m of ms as any[]) {
  const { data: b } = await db.from('dual_meet_matches_girls').select('weight_class, result_type, is_double_forfeit').eq('dual_meet_id', m.id).order('weight_class')
  console.log(m.team1?.display_name, 'vs', m.team2?.display_name, `${m.team1_score}-${m.team2_score}`, m.meet_kind, 'season', m.season_id, 'created', m.created_at.slice(0, 16), '· bouts', b!.length, '·', b!.map(x => x.weight_class).join(' '))
}
console.log(JSON.stringify((await snapshotTotals(db as never, 'F', 2027, '2026-12-07')).day))
