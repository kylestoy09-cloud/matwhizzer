// Kyle 2026-12-08: girls 2026-27 → in-season and the public girls default (as boys 2026-27 is). Same writes as /api/admin/seasons set-stage + set-live.
import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const { data: before } = await db.from('season_gender_state').select('*').eq('gender', 'F'); console.log('before', JSON.stringify(before))
let r = await db.from('season_gender_state').update({ stage: 'season' }).eq('season_id', 2027).eq('gender', 'F'); if (r.error) throw r.error
r = await db.from('season_gender_state').update({ is_public_default: false }).eq('gender', 'F').neq('season_id', 2027); if (r.error) throw r.error
r = await db.from('season_gender_state').update({ is_public_default: true }).eq('season_id', 2027).eq('gender', 'F'); if (r.error) throw r.error
for (const [a, d] of [['set_stage', { seasonId: 2027, stage: 'season', gender: 'F' }], ['set_live', { seasonId: 2027, gender: 'F' }]] as const)
  await db.rpc('log_admin_activity', { p_admin_email: 'claude-code (for Kyle)', p_action: a, p_entity_type: 'season_gender_state', p_entity_id: '2027', p_details: d })
const { data: after } = await db.from('season_gender_state').select('*').eq('gender', 'F'); console.log('after', JSON.stringify(after))
