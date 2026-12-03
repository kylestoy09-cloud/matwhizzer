// Kyle 2026-12-03: "i caught some duals in tournament tables but the duals aren't listed in the tournament hub". Three
// pushed events were tournaments with no Hub record: a quad, a dual vs a PA school, and Minuteman Classic (never set up
// this season). Also Doc Buchanan (CA) and Howdy Duncan (DE) weren't marked out of state. Backs up every row first.
import { createClient } from '@supabase/supabase-js'
import { writeFileSync } from 'fs'
import { applySlate } from '@/lib/tournamentSlate'
import { mergeScheduleEvents } from '@/lib/tournamentSchedule'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
const QUAD = 'a5fd9b68-bc11-4b4b-a883-7ee2f7663675', DUAL = 'd30cf375-77dd-44bc-8bc0-2b468629149b', MINUTE = '013089de-6f8d-49ed-bdb2-53dcb6e7710d'
const OOS_B = ['34cac166-64d8-4b27-995e-193d3340d44b', '2d09cb17-98c4-4437-912c-4a7ff2268a95'], OOS_G = ['3cb4ae0d-a329-452a-a96c-6fbd3f52f023']
const REG = ['ec6f6055-079c-410a-a0ec-99f720dd3359', '75a675e5-9d49-4f3e-81c1-66b568aa2193']
const backup = {
  events: (await db.from('boys_schedule_events').select('*').in('id', [QUAD, DUAL, MINUTE])).data,
  tournaments: (await db.from('in_season_tournaments').select('*').in('id', OOS_B)).data,
  tournaments_girls: (await db.from('in_season_tournaments_girls').select('*').in('id', OOS_G)).data,
  registry: (await db.from('tournament_registry').select('*').in('id', REG)).data,
}
writeFileSync('docs/migrations/backups/schedule_unlinked_tournaments_and_oos_before_fix_20261203.json', JSON.stringify(backup, null, 1))
const now = new Date().toISOString(), who = 'claude (Kyle 2026-12-03)'
const ok = (r: { error: { message: string } | null }, what: string) => { if (r.error) throw new Error(`${what}: ${r.error.message}`); console.log('ok', what) }
ok(await db.from('boys_schedule_events').update({ kind: 'quad', kind_set_by: who, updated_at: now }).eq('id', QUAD), 'BR/Hackettstown/Vernon/Pennsville → quad')
ok(await db.from('boys_schedule_events').update({ kind: 'dual', other_teams: ['Mechanicsburg (PA)'], out_of_state: true, kind_set_by: who, updated_at: now }).eq('id', DUAL), 'Westfield vs Mechanicsburg (PA) → dual')
ok(await db.from('in_season_tournaments').update({ is_oos: true }).in('id', OOS_B), 'Doc Buchanan, Howdy Duncan → out of state')
ok(await db.from('in_season_tournaments_girls').update({ is_oos: true }).in('id', OOS_G), 'Howdy Duncan Ladies Classic → out of state')
ok(await db.from('tournament_registry').update({ state: 'CA' }).eq('id', REG[0]), 'Doc Buchanan registry state CA')
ok(await db.from('tournament_registry').update({ state: 'DE' }).eq('id', REG[1]), 'Howdy Duncan registry state DE')
// Minuteman Classic: last season's tournament set up for this season (as the Hub's "set up"), then this event's teams join it
const r = await applySlate(db, 'M', '2026-27', [{ event: { name: 'Minuteman Classic', date_start: '2027-01-02', date_end: null, state: 'NJ', event_type: 'tournament' }, link: { kind: 'prior', id: '3ccdf9d5-4826-4125-86f3-f92d41b12231' } }])
if (r.errors.length) throw new Error(r.errors.join('; '))
const { data: t } = await db.from('in_season_tournaments').select('id').eq('season', '2026-27').eq('prior_id', '3ccdf9d5-4826-4125-86f3-f92d41b12231').single()
const { data: hubEv } = await db.from('boys_schedule_events').select('id').eq('tournament_id', t!.id).maybeSingle()
console.log('Minuteman 2026-27', t!.id, 'its schedule event', hubEv?.id)
if (hubEv && hubEv.id !== MINUTE) { await mergeScheduleEvents(db as never, 'boys', hubEv.id, [MINUTE]); console.log('ok merged the unlinked event (19 teams) into it') }
else if (!hubEv) { ok(await db.from('boys_schedule_events').update({ tournament_id: t!.id, updated_at: now }).eq('id', MINUTE), 'linked the event to the Hub tournament') }
