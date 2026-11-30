// Kyle 2026-11-29: "definitely merge burroughs". NJWH prints his 2006 state title (135, Winslow) as "Jordon Burroughs",
// so the 11/17 history profile import (scripts/create_history_profiles_20261117.mts) made a second profile holding only
// that title; his real profile showed 0 state titles. Moves the finish to Jordan (e23930ca) and deletes the Jordon
// profile (c77d8f3e). A delete blocked by a foreign key = it has other data: stop (nothing else is deleted).
import { createClient } from '@supabase/supabase-js'
import { writeFileSync } from 'fs'
import { logAdmin } from '../src/lib/adminLog'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const KEEP = 'e23930ca-b241-41a5-84df-5bdc0f4a36b7', DROP = 'c77d8f3e-4f10-4e2b-9d70-99470aacc8c8'
const w = (await db.from('wrestlers').select('*').eq('id', DROP)).data
const f = (await db.from('history_finishes').select('*').eq('wrestler_id', DROP)).data
if (!w?.length) throw new Error('Jordon profile already gone')
if (f?.length !== 1 || f[0].id !== 3975) throw new Error(`unexpected finishes on Jordon: ${JSON.stringify(f)}`)
writeFileSync('docs/migrations/backups/20261129_merge_jordan_burroughs.json', JSON.stringify({ wrestler: w, finishes: f }, null, 1))
const u = await db.from('history_finishes').update({ wrestler_id: KEEP }).eq('id', 3975).select('id'); if (u.error) throw u.error
const d = await db.from('wrestlers').delete().eq('id', DROP).select('id')
if (d.error) { await db.from('history_finishes').update({ wrestler_id: DROP }).eq('id', 3975); throw new Error(`delete blocked, finish moved back: ${d.error.message}`) }
await logAdmin(db, { admin_email: null, action: 'merge_history_profile', entity_type: 'wrestler', entity_id: KEEP, details: { dropped: DROP, finish: 3975, why: 'NJWH typo Jordon' } })
console.log('moved finish 3975 →', KEEP, '; deleted', d.data)
