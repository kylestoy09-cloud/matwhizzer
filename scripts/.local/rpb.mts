import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
for (const [mt, bt] of [['dual_meets', 'dual_meet_matches'], ['dual_meets_girls', 'dual_meet_matches_girls']]) {
  const { data: ms } = await db.from(mt).select('id, meet_date, team1_school_id, team2_school_id, team1_score, team2_score, season_id').or('team1_school_id.eq.393,team2_school_id.eq.393').gte('meet_date', '2026-12-01')
  for (const m of ms ?? []) {
    const { data: b } = await db.from(bt).select('weight_class, result_type, is_double_forfeit, is_forfeit_win, fall_time_seconds, team1_points, team2_points').eq('dual_meet_id', m.id).order('weight_class')
    console.log(mt, m.meet_date, m.team1_school_id, 'vs', m.team2_school_id, `${m.team1_score}-${m.team2_score}`, 'bouts', b?.length)
    console.log('   ', b?.map(x => `${x.weight_class}:${x.is_double_forfeit ? 'DFF' : x.is_forfeit_win ? 'FF' : x.result_type}`).join(' '))
  }
}
