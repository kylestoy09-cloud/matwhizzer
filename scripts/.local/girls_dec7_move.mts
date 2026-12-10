// Kyle 2026-12-08: the 2 girls duals of Dec 7 were imported into 2025-26 (archived); move them to 2026-27.
import { createClient } from '@supabase/supabase-js'
import { writeFileSync } from 'fs'
import { recordDualPredictions } from '../../src/lib/dualPredictions'
import { reconcileDays } from '../../src/lib/trackIntake/scheduleReplan'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const ids = ['ec7ec4ed-926f-4090-90ee-09dd6a27851c', '08b679c4-d9fe-4a61-be48-042cb83056db']
const apply = process.argv.includes('--apply')
const { data: meets } = await db.from('dual_meets_girls').select('*').in('id', ids)
const { data: preds } = await db.from('dual_predictions').select('*').eq('gender', 'F').in('dual_meet_id', ids)
console.log('meets', meets?.map(m => `${m.id} season ${m.season_id}`), 'preds', preds?.length)
if (meets?.length !== 2 || meets.some(m => m.season_id !== 2026)) throw new Error('not as expected — stop')
if (!apply) process.exit(0)
writeFileSync('docs/migrations/backups/20261208_girls_dec7_duals_before_season_move.json', JSON.stringify({ dual_meets_girls: meets, dual_predictions: preds }, null, 2))
const u = await db.from('dual_meets_girls').update({ season_id: 2027 }).in('id', ids).select('id, season_id')
if (u.error) throw u.error; console.log('moved', u.data)
const d = await db.from('dual_predictions').delete().eq('gender', 'F').in('dual_meet_id', ids).select('id')
if (d.error) throw d.error; console.log('predictions removed', d.data?.length)
console.log('re-recorded', JSON.stringify(await recordDualPredictions(db as never, 'F', { seasonId: 2027, dates: ['2026-12-07'], how: 'import' })))
const r = await reconcileDays(db as never, 'girls', 2027, ['2026-12-07'])
console.log('reconcile', r.wrestled, r.noResult.length, r.outside.length)
