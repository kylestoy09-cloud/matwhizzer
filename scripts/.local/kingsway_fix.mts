// Kyle 2026-12-08: "just make the kingsway match reflect these results" — TrackWrestling's sheet for
// Kingsway Regional vs Point Pleasant Boro (12/07/2026), 38-32. Dual 9e7dbba2… (live-scored; home/team1 = Kingsway).
import { createClient } from '@supabase/supabase-js'
import { writeFileSync } from 'fs'
import { profileForRosterLine } from '../../src/lib/rosterProfile'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const DUAL = '9e7dbba2-68bf-48cb-b6d1-9fd150569f92', CARD = 'be5d2dec-963c-4ecf-bf11-7985fc463c94'
const apply = process.argv.includes('--apply')
const [{ data: m }, { data: b }, { data: lb }, { data: ld }, { data: dd }] = await Promise.all([
  db.from('dual_meets').select('*').eq('id', DUAL).single(),
  db.from('dual_meet_matches').select('*').eq('dual_meet_id', DUAL),
  db.from('live_bouts').select('*').eq('card_id', CARD),
  db.from('live_duals').select('*').eq('card_id', CARD).single(),
  db.from('dual_meet_deductions').select('*').eq('dual_meet_id', DUAL),
])
if (m.team1_school_id !== 260 || m.team2_school_id !== 224 || b!.length !== 14) throw new Error('not as expected — stop')
console.log('deductions now', dd?.length)
if (!apply) process.exit(0)
writeFileSync('docs/migrations/backups/20261208_kingsway_ppb_dual_before_track_fix.json', JSON.stringify({ dual_meets: m, dual_meet_matches: b, dual_meet_deductions: dd, live_duals: ld, live_bouts: lb }, null, 2))
const fleming = await profileForRosterLine(db as never, 'M', '1da1291b-2eca-4207-8f3f-369602b086e4')
if ('error' in fleming) throw new Error(fleming.error)
const PALMISANO = 'debd77cc-4294-48a2-889e-4dfe831fd77b'
const byW = (w: number) => b!.find(x => Number(x.weight_class) === w)!
const fix = async (w: number, patch: Record<string, unknown>) => {
  const { error } = await db.from('dual_meet_matches').update(patch).eq('id', byW(w).id); if (error) throw new Error(`${w}: ${error.message}`)
}
await fix(106, { fall_time_seconds: 240 })
await fix(126, { fall_time_seconds: 168 })
await fix(132, { fall_time_seconds: 180 })
await fix(138, { wrestler_a_id: PALMISANO, wrestler_b_id: fleming.id, winner_id: PALMISANO, result_type: 'Fall', result_detail: null, fall_time_seconds: 23, team1_points: 6, team2_points: 0, is_double_forfeit: false, is_forfeit_win: false, winner_score: null, loser_score: null })
await fix(165, { result_type: 'Dec', result_detail: '8-6', fall_time_seconds: null, team1_points: 3, team2_points: 0, winner_score: 8, loser_score: 6 })
await fix(175, { fall_time_seconds: 214 })
if (!dd?.length) { const { error } = await db.from('dual_meet_deductions').insert({ dual_meet_id: DUAL, label: 'Misconduct', team1_points: 0, team2_points: -1 }); if (error) throw error }
{ const { error } = await db.from('dual_meets').update({ team1_score: 38, team2_score: 32 }).eq('id', DUAL); if (error) throw error }
// the live card (its final view on the match card): away = 'a' = Point Pleasant Boro, home = 'b' = Kingsway
const live = async (w: number, patch: Record<string, unknown>) => { const { error } = await db.from('live_bouts').update(patch).eq('card_id', CARD).eq('weight', w); if (error) throw new Error(`live ${w}: ${error.message}`) }
await live(106, { fall_time_seconds: 240 }); await live(126, { fall_time_seconds: 168 }); await live(132, { fall_time_seconds: 180 }); await live(175, { fall_time_seconds: 214 })
await live(138, { home_wrestler_id: PALMISANO, away_wrestler_id: fleming.id, home_open: false, away_open: false, winner: 'b', result_type: 'FALL', fall_time_seconds: 23, winner_score: null, loser_score: null, home_points: 6, away_points: 0 })
await live(165, { result_type: 'DEC', winner_score: 8, loser_score: 6, fall_time_seconds: null, home_points: 3, away_points: 0 })
{ const { error } = await db.from('live_duals').update({ home_score: 38, away_score: 32 }).eq('card_id', CARD); if (error) throw error }
const { data: after } = await db.from('dual_meet_matches').select('team1_points, team2_points').eq('dual_meet_id', DUAL)
console.log('bout points', after!.reduce((n, x) => n + Number(x.team1_points), 0), '-', after!.reduce((n, x) => n + Number(x.team2_points), 0), '· deduction PPB -1 · final 38-32 · Fleming profile', fleming.id)
