import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data: lc } = await db.from('live_duals').select('card_id, status, away_score, home_score, dual_meet_id, finalized_at').eq('card_id', 'be5d2dec-963c-4ecf-bf11-7985fc463c94').single(); console.log('live', lc)
const { data: dm } = await db.from('dual_meets').select('id, team1_school_id, team2_school_id, team1_score, team2_score, live_scored, created_at, status').eq('meet_date', '2026-12-07').or('team1_school_id.eq.260,team2_school_id.eq.260'); console.log('duals', dm)
const { data: pr } = await db.from('dual_predictions').select('dual_meet_id, lineup_home, lineup_away, actual_pred_home, actual_pred_away, recorded_how, recorded_at').eq('gender', 'M').eq('match_date', '2026-12-07'); console.log('preds', pr?.length, JSON.stringify(pr?.map(p => p.dual_meet_id)))
