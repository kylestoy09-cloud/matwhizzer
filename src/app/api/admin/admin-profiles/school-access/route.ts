// User Profiles → Schools (Kyle 2026-12-11): the school level. A school account controls its school's programs
// (school_access); the account's level is app_users.role = 'school', which never passes the admin gate (every admin
// check is role = 'admin').
//   PUT { user_id, school_id, programs: ['M','F'] }  → the account becomes a school account for those programs
//                                                       (replaces its programs at that school)
//   POST { email, school_id, programs }               → invites a coach: creates the account (or uses the one that
//                                                       email already has), makes it a school account for those
//                                                       programs, and emails a set-your-password link (to /coach)
//   DELETE { user_id }                                → back to a user: its school access is removed
// An admin account can't be made a school account here (take its admin level away first).
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { logAdmin } from '@/lib/adminLog'
import { checkSuperAdmin } from '../_auth'
import { sendAuthEmail } from '@/lib/authEmail'

export const dynamic = 'force-dynamic'
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })

export async function PUT(req: NextRequest) {
  const me = await checkSuperAdmin()
  if (!me) return bad('Unauthorized', 401)
  const b = await req.json().catch(() => ({})) as { user_id?: string; school_id?: number; programs?: string[] }
  const schoolId = Number(b.school_id)
  const programs = [...new Set((b.programs ?? []).filter(p => p === 'M' || p === 'F'))]
  if (!b.user_id || !Number.isInteger(schoolId) || !programs.length) return bad('Pick an account, a school and at least one program')
  const db = createSupabaseAdmin()
  const { data: app, error: aErr } = await db.from('app_users').select('role').eq('id', b.user_id).maybeSingle()
  if (aErr || !app) return bad(aErr?.message ?? 'That account has no profile row')
  if (app.role === 'admin') return bad('That’s an admin account — make it a user first')
  const { data: sch } = await db.from('schools').select('id, display_name').eq('id', schoolId).maybeSingle()
  if (!sch) return bad('No such school')
  let r = await db.from('school_access').delete().eq('user_id', b.user_id).eq('school_id', schoolId)
  if (r.error) return bad(r.error.message, 500)
  r = await db.from('school_access').insert(programs.map(p => ({ user_id: b.user_id, school_id: schoolId, program: p, access: 'owner', granted_by: me.email ?? null })))
  if (r.error) return bad(r.error.message, 500)
  r = await db.from('app_users').update({ role: 'school' }).eq('id', b.user_id)
  if (r.error) return bad(r.error.message, 500)
  await logAdmin(db, { admin_email: me.email ?? null, action: 'school_account_set', entity_type: 'user', entity_id: b.user_id, details: { school_id: schoolId, school: sch.display_name, programs, role_before: app.role } })
  return NextResponse.json({ ok: true })
}

export async function DELETE(req: NextRequest) {
  const me = await checkSuperAdmin()
  if (!me) return bad('Unauthorized', 401)
  const { user_id } = await req.json().catch(() => ({})) as { user_id?: string }
  if (!user_id) return bad('user_id is required')
  const db = createSupabaseAdmin()
  const { data: app } = await db.from('app_users').select('role').eq('id', user_id).maybeSingle()
  if (app?.role !== 'school') return bad('That isn’t a school account')
  const { data: had } = await db.from('school_access').select('school_id, program, access').eq('user_id', user_id)
  let r = await db.from('school_access').delete().eq('user_id', user_id)
  if (r.error) return bad(r.error.message, 500)
  r = await db.from('app_users').update({ role: 'fan' }).eq('id', user_id)
  if (r.error) return bad(r.error.message, 500)
  await logAdmin(db, { admin_email: me.email ?? null, action: 'school_account_removed', entity_type: 'user', entity_id: user_id, details: { access_before: had } })
  return NextResponse.json({ ok: true })
}

export async function POST(req: NextRequest) {
  const me = await checkSuperAdmin()
  if (!me) return bad('Unauthorized', 401)
  const b = await req.json().catch(() => ({})) as { email?: string; school_id?: number; programs?: string[] }
  const email = String(b.email ?? '').trim().toLowerCase()
  const schoolId = Number(b.school_id)
  const programs = [...new Set((b.programs ?? []).filter(p => p === 'M' || p === 'F'))]
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !Number.isInteger(schoolId) || !programs.length) return bad('An email, a school and at least one program')
  const db = createSupabaseAdmin()
  const { data: sch } = await db.from('schools').select('id, display_name').eq('id', schoolId).maybeSingle()
  if (!sch) return bad('No such school')
  // an account that already exists keeps its password: it's made a school account (no email); a new one is invited
  let userId: string | null = null
  for (let page = 1; !userId; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 })
    if (error) return bad(error.message, 500)
    userId = data.users.find(u => u.email?.toLowerCase() === email)?.id ?? null
    if (data.users.length < 1000) break
  }
  let invited = false
  if (!userId) {
    const team = programs.map(p => p === 'F' ? 'girls' : 'boys').join(' and ')
    const r = await sendAuthEmail({ type: 'invite', email, intro: `You've been set up with a Mat Whizzer coach account for ${sch.display_name} ${team} wrestling. Set your password to get started.` })
    if (r.error || !r.userId) return bad(r.error ?? 'Could not create the account', 500)
    userId = r.userId; invited = true
  }
  const { data: app } = await db.from('app_users').select('role').eq('id', userId).maybeSingle()
  if (app?.role === 'admin') return bad('That email is an admin account')
  let r = await db.from('app_users').upsert({ id: userId, role: 'school' }, { onConflict: 'id' })
  if (r.error) return bad(r.error.message, 500)
  r = await db.from('school_access').delete().eq('user_id', userId).eq('school_id', schoolId)
  if (r.error) return bad(r.error.message, 500)
  r = await db.from('school_access').insert(programs.map(p => ({ user_id: userId, school_id: schoolId, program: p, access: 'owner', granted_by: me.email ?? null })))
  if (r.error) return bad(r.error.message, 500)
  await logAdmin(db, { admin_email: me.email ?? null, action: 'school_account_invited', entity_type: 'user', entity_id: userId, details: { email, school_id: schoolId, school: sch.display_name, programs, invited } })
  return NextResponse.json({ ok: true, invited })
}
