// Kyle 2026-12-07: "west essex newark academy was a bunk match because cba wrestled west essex - 2 push 3 push 4 push"
import { createClient } from '@supabase/supabase-js'
import { logAdmin } from '../../src/lib/adminLog'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const who = 'claude for Kyle (2026-12-07)', now = new Date().toISOString()
const { data: evs } = await db.from('boys_schedule_events').select('id, name, date_start, status, teams').eq('season_id', 2027)
  .in('date_start', ['2026-12-07', '2026-12-16', '2027-01-20', '2027-01-29']).eq('kind', 'dual')
const pick = (d: string, a: number, b: number) => evs!.find(e => e.date_start === d && (e.teams as number[]).includes(a) && (e.teams as number[]).includes(b))
const bunk = evs!.find(e => e.date_start === '2026-12-07' && (e.teams as number[]).includes(39) && !(e.teams as number[]).includes(197))
const push = [pick('2026-12-07', 39, 197), pick('2026-12-16', 253, 197), pick('2027-01-20', 197, 264), pick('2027-01-29', 600, 197)]
console.log('hide:', bunk?.name, bunk?.status, '| push:', push.map(e => `${e?.name} (${e?.status})`))
if (!bunk || push.some(e => !e)) throw new Error('not all found')
if (!process.argv.includes('--apply')) process.exit(0)
const h = { status: 'hidden', reason: null, decided_by: who, decided_at: now, updated_at: now }
let r = await db.from('boys_schedule_events').update(h).eq('id', bunk.id); if (r.error) throw r.error
await logAdmin(db as never, { admin_email: who, action: 'schedule_decide_boys', details: { id: bunk.id, ...h, why: 'bunk listing: West Essex wrestled CBA on 12/7' } })
for (const e of push) {
  const p = { status: 'pushed', reason: null, decided_by: who, decided_at: now, updated_at: now, pushed_at: now }
  r = await db.from('boys_schedule_events').update(p).eq('id', e!.id); if (r.error) throw r.error
  await logAdmin(db as never, { admin_email: who, action: 'schedule_decide_boys', details: { id: e!.id, ...p } })
}
const { data: after } = await db.from('boys_schedule_events').select('name, status').in('id', [bunk.id, ...push.map(e => e!.id)])
console.log(after)
