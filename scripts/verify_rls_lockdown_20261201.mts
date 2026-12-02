// Proves docs/migrations/20261201_close_open_rls_and_functions.sql worked, as a stranger would try it: a throwaway
// account (made here with the server key, confirmed, no email sent) signs in and tries to make itself admin, write the
// admin tables, read other accounts, and run the admin functions; then the settings writes a real fan makes must
// still work. The throwaway account is deleted at the end (it has no data). Anonymous checks run too.
import { createClient } from '@supabase/supabase-js'
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!, ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const admin = createClient(URL, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const email = `rls-probe-${Date.now()}@example.com`, password = crypto.randomUUID()
const { data: cu, error: ce } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { username: `probe${Date.now() % 1e6}` } })
if (ce) throw ce
const uid = cu.user!.id
const results: [string, boolean, string][] = []
const expect = (label: string, ok: boolean, info = '') => results.push([label, ok, info])
try {
  const fan = createClient(URL, ANON); const { error: se } = await fan.auth.signInWithPassword({ email, password }); if (se) throw se
  const anon = createClient(URL, ANON)
  // must FAIL
  await fan.from('app_users').update({ role: 'admin' }).eq('id', uid)
  const { data: role } = await admin.from('app_users').select('role').eq('id', uid).maybeSingle()
  expect('account cannot make itself admin', role?.role !== 'admin', `role=${role?.role}`)
  for (const t of ['admin_tasks', 'admin_chat_messages', 'admin_season_config', 'admin_tool_registry', 'admin_build_health_tasks']) {
    const { data } = await fan.from(t).select('*').limit(1)
    expect(`account cannot read ${t}`, !data?.length)
  }
  const { error: ie } = await fan.from('admin_chat_messages').insert({ user_email: 'rls-probe', content: 'rls-probe' } as never)
  expect('account cannot write admin_chat_messages', !!ie, ie?.code)
  const { error: sn } = await fan.from('school_names').insert({ abbreviation: 'ZZRLSPROBE', school_name: 'rls-probe' } as never)
  expect('account cannot write school_names', !!sn, sn?.code)
  const { data: others } = await fan.from('users').select('id').neq('id', uid).limit(1)
  expect('account cannot read other users', !others?.length)
  const { data: anonUsers } = await anon.from('users').select('id').limit(1)
  expect('anon cannot read users', !anonUsers?.length)
  const { error: tt } = await fan.from('users').update({ truth_score: 999 } as never).eq('id', uid)
  expect('account cannot set truth_score', !!tt, tt?.code)
  for (const [fn, args] of [['log_admin_activity', { p_admin_email: 'probe', p_action: 'probe', p_entity_type: 'probe' }], ['admin_list_tables', {}],
    ['publish_import_queue_dual_meet', { p_queue_id: '00000000-0000-0000-0000-000000000000', p_admin_email: 'probe' }]] as const) {
    const a = await anon.rpc(fn, args as never), f = await fan.rpc(fn, args as never)
    expect(`anon + account cannot run ${fn}`, !!a.error && !!f.error, `${a.error?.code}/${f.error?.code}`)
  }
  const { error: bp } = await anon.from('bracket_picks').insert({ tournament_id: 1, weight_class_id: 1, visitor_id: 'probe' } as never)
  expect('anon cannot write bracket_picks directly', !!bp, bp?.code)
  // must still WORK (what the settings page and follow buttons do; the header reads its own role for the Admin Panel link)
  const { data: myRole } = await fan.from('app_users').select('role').eq('id', uid).maybeSingle()
  expect('account reads its own role (header Admin Panel link)', myRole?.role === 'fan', `role=${myRole?.role}`)
  const { data: own } = await fan.from('users').select('username, followed_school_ids').eq('id', uid).maybeSingle()
  expect('account reads own users row', !!own)
  const { error: up } = await fan.from('users').update({ followed_school_ids: [1], wrestling_preference: 'boys' } as never).eq('id', uid)
  expect('account updates own follows / preference', !up, up?.message)
  const { data: pub } = await anon.from('schools').select('id').limit(1)
  expect('public school reads still work', !!pub?.length)
  const { data: ps } = await anon.from('playoff_seeds').select('*').limit(1)
  expect('public playoff_seeds read still works', !!ps?.length)
} finally {
  await admin.from('admin_chat_messages').delete().eq('user_email', 'rls-probe'); await admin.from('school_names').delete().eq('abbreviation', 'ZZRLSPROBE')
  await admin.from('users').delete().eq('id', uid); await admin.from('app_users').delete().eq('id', uid)
  await admin.auth.admin.deleteUser(uid)
}
for (const [l, ok, i] of results) console.log(ok ? ' ok  ' : ' FAIL', l, i)
console.log(results.every(r => r[1]) ? 'ALL GOOD' : 'PROBLEMS')
