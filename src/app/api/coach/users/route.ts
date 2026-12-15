// Coach area → Users (Kyle 2026-12-11: "give schools the ability to add other users to access that school - then give
// only the head coach the ability to turn those users on and off"). Who can open this program's coach area.
//   GET ?school&program        → { head: am I the head coach, users: [{ id, email, name, head, active, added_by, added_at }] }
//   POST { school, program, email } → adds a user (an invite if they have no account). Added by the head coach: on;
//                                     by anyone else: off until the head coach turns it on
//   PATCH { school, program, user_id, active } → on / off (head coach or admin; never a head coach)
import { schoolAccessGranted } from '@/lib/approvalMessages'
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { isHeadCoach, requireCoach, type Program } from '@/lib/auth/coachAccess'
import { EMAIL_RE, findOrInviteSchoolUser } from '@/lib/schoolAccountInvite'
import { logAdmin } from '@/lib/adminLog'

export const dynamic = 'force-dynamic'
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })
const missing = (m: string) => /active|added_by/.test(m) ? 'Run docs/migrations/20261211_school_users_outreach_todo.sql first' : m

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams
  const school = Number(p.get('school')), program = p.get('program') as Program
  const c = await requireCoach(school, program)
  if (!c) return bad('Unauthorized', 401)
  const db = createSupabaseAdmin()
  const { data: rows, error } = await db.from('school_access').select('user_id, access, active, added_by, granted_by, granted_at').eq('school_id', school).eq('program', program)
  if (error) return NextResponse.json({ head: isHeadCoach(c, school, program), users: [], needsMigration: true })
  const ids = (rows ?? []).map(r => r.user_id as string)
  const [{ data: prof }, ...auth] = await Promise.all([
    ids.length ? db.from('users').select('id, username').in('id', ids) : Promise.resolve({ data: [] as { id: string; username: string | null }[] }),
    ...ids.map(id => db.auth.admin.getUserById(id)),
  ])
  const email = new Map(ids.map((id, i) => [id, auth[i].data.user?.email ?? null]))
  const name = new Map((prof ?? []).map(u => [u.id as string, (u.username as string | null) ?? null]))
  return NextResponse.json({
    head: isHeadCoach(c, school, program), me: c.userId,
    users: (rows ?? []).map(r => ({ id: r.user_id, email: email.get(r.user_id) ?? null, name: name.get(r.user_id) ?? null, head: r.access === 'owner', active: r.active !== false, added_by: r.added_by ?? r.granted_by ?? null, added_at: r.granted_at }))
      .sort((a, b) => Number(b.head) - Number(a.head) || (a.email ?? '').localeCompare(b.email ?? '')),
  })
}

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}))
  const school = Number(b.school), program = (b.program ?? null) as Program | null
  const c = await requireCoach(school, program)
  if (!c || !program) return bad('Unauthorized', 401)
  const email = String(b.email ?? '').trim().toLowerCase()
  if (!EMAIL_RE.test(email)) return bad('That isn’t an email address')
  const db = createSupabaseAdmin()
  const { data: sch } = await db.from('schools').select('display_name').eq('id', school).maybeSingle()
  const head = isHeadCoach(c, school, program)
  const acct = await findOrInviteSchoolUser(db, email, `${c.email ?? 'Your coach'} added you to the Mat Whizzer School Profile for ${sch?.display_name ?? 'your school'} ${program === 'F' ? 'girls' : 'boys'} wrestling. Set your password to get started.${head ? '' : ' The head coach turns your access on.'}`)
  if ('error' in acct) return bad(acct.error)
  const { data: had } = await db.from('school_access').select('access').eq('user_id', acct.userId).eq('school_id', school).eq('program', program).maybeSingle()
  if (had) return bad(had.access === 'owner' ? 'That’s a head coach of this program already' : 'They already have access: turn them on below')
  const { error } = await db.from('school_access').insert({ user_id: acct.userId, school_id: school, program, access: 'scorer', active: head, added_by: c.email, granted_by: c.email })
  if (error) return bad(missing(error.message), 500)
  // an existing account the head coach added (and so switched on) is told by email; one waiting on the head coach isn't yet
  if (head) await schoolAccessGranted(db, { user_id: acct.userId, school: (sch?.display_name as string | undefined) ?? 'your school', programs: [program] }, c.email ?? null, !acct.invited)
  await logAdmin(db, { admin_email: c.email, action: 'coach_user_added', entity_type: 'user', entity_id: acct.userId, details: { email, school, program, active: head, invited: acct.invited } })
  return NextResponse.json({ ok: true, invited: acct.invited, active: head })
}

export async function PATCH(req: NextRequest) {
  const b = await req.json().catch(() => ({}))
  const school = Number(b.school), program = (b.program ?? null) as Program | null
  const c = await requireCoach(school, program)
  if (!c || !program) return bad('Unauthorized', 401)
  if (!isHeadCoach(c, school, program)) return bad('Only the head coach can turn users on and off', 403)
  const { data: row } = await createSupabaseAdmin().from('school_access').select('access, active').eq('user_id', String(b.user_id ?? '')).eq('school_id', school).eq('program', program).maybeSingle()
  if (!row) return bad('No such user')
  if (row.access === 'owner') return bad('A head coach stays on. Ask Mat Whizzer to change head coaches.')
  const db = createSupabaseAdmin()
  const { error } = await db.from('school_access').update({ active: !!b.active }).eq('user_id', b.user_id).eq('school_id', school).eq('program', program)
  if (error) return bad(missing(error.message), 500)
  await logAdmin(db, { admin_email: c.email, action: b.active ? 'coach_user_on' : 'coach_user_off', entity_type: 'user', entity_id: String(b.user_id), details: { school, program, before: row.active } })
  return NextResponse.json({ ok: true })
}
