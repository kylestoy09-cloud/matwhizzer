// Kyle 2026-11-28: Najlah Orcel (girls, 235) wrestles for Lenape Valley-Hopatcong ("i'm going to say lenape"; "you
// literally can't play for two schools in one season"). Her 2025-26 December tournaments (Bloomfield Holiday 12/21,
// Lady Viking Jamboree 12/26) listed her under Parsippany Hills/Parsippany. Those 5 bouts and her Lady Viking placement
// (2nd) move to Lenape Valley-Hopatcong (62); her name link at Parsippany Hills (78) is removed; Track's 2025-26
// Parsippany Hills roster line for her is retired ('skipped', untied). Team scores are NOT touched (copied totals are
// the truth). Backup first.
//   npx tsx --env-file=.env.local scripts/najlah_orcel_lenape_20261128.mts [--apply]
import { createClient } from '@supabase/supabase-js'
import { writeFileSync } from 'fs'
import { logAdmin } from '../src/lib/adminLog'
const APPLY = process.argv.includes('--apply')
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const W = '8560ec1c-abc9-4ece-8029-8beffe4eae5f', FROM = 78, TO = 62
const b1 = (await db.from('tournament_bouts_girls').select('*').eq('wrestler1_id', W).eq('wrestler1_school_id', FROM)).data!
const b2 = (await db.from('tournament_bouts_girls').select('*').eq('wrestler2_id', W).eq('wrestler2_school_id', FROM)).data!
const pl = (await db.from('tournament_placements').select('*').eq('wrestler_id', W).eq('school_id', FROM)).data!
const al = (await db.from('wrestler_name_aliases').select('*').eq('wrestler_id', W).eq('school_id', FROM)).data!
const rl = (await db.from('roster_grade_import').select('*').eq('wrestler_id', W).eq('school_id', FROM)).data!
console.log({ bouts: b1.length + b2.length, placements: pl.length, aliases: al.length, rosterLines: rl.length })
if (b1.length + b2.length !== 5 || pl.length !== 1 || al.length !== 1 || rl.length !== 1) throw new Error('counts changed; stop')
if (!APPLY) process.exit(0)
writeFileSync('docs/migrations/backups/20261128_najlah_orcel_lenape.json', JSON.stringify({ b1, b2, pl, al, rl }, null, 1))
const ok = (r: { error: unknown }) => { if (r.error) throw r.error }
ok(await db.from('tournament_bouts_girls').update({ wrestler1_school_id: TO }).in('id', b1.map(b => b.id)))
ok(await db.from('tournament_bouts_girls').update({ wrestler2_school_id: TO }).in('id', b2.map(b => b.id)))
ok(await db.from('tournament_placements').update({ school_id: TO }).in('id', pl.map(p => p.id)))
ok(await db.from('wrestler_name_aliases').delete().in('id', al.map(a => a.id)))
ok(await db.from('roster_grade_import').update({ status: 'skipped', wrestler_id: null, confirmed_by: 'claude (for Kyle): Najlah Orcel wrestles for Lenape Valley-Hopatcong', updated_at: new Date().toISOString() }).in('id', rl.map(r => r.id)))
await logAdmin(db as never, { admin_email: 'kyle.stoy09@gmail.com', action: 'wrestler_school_corrected', details: { wrestler: W, from: FROM, to: TO, bouts: [...b1, ...b2].map(b => b.id), placements: pl.map(p => p.id), alias: al, rosterLine: rl.map(r => r.id) } })
console.log('applied')
