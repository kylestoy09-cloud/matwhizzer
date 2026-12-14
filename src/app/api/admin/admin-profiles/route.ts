import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { sendAuthEmail } from '@/lib/authEmail'
import { checkSuperAdmin } from './_auth'

export const dynamic = 'force-dynamic'

// GET /api/admin/admin-profiles?view=all|schools|everyone — admins (default), users, school accounts, or every account
// (User Profiles, Kyle 2026-12-11: three levels — admin, school, user; 'fan' or no role is a user)
export async function GET(req: NextRequest) {
  const user = await checkSuperAdmin()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const view = req.nextUrl.searchParams.get('view') // 'all' (users) | 'schools' | 'everyone' | null (admins)
  const db = createSupabaseAdmin()

  const query = db.from('app_users').select('id, role, display_name, created_at')
  const { data: appUsers, error: appErr } = view === 'all'
    ? await query.or('role.is.null,role.eq.fan')   // users: a missing role is a user too (code review 2026-12-07)
    : view === 'schools' ? await query.eq('role', 'school')
    : view === 'everyone' ? await query
    : await query.eq('role', 'admin')

  if (appErr) return NextResponse.json({ error: appErr.message }, { status: 500 })

  // Get auth user details (email) via admin API — every page (the default page is 50 accounts)
  const authUsers: { id: string; email?: string; last_sign_in_at?: string; created_at: string }[] = []
  for (let page = 1; ; page++) {
    const { data: authList, error: authErr } = await db.auth.admin.listUsers({ page, perPage: 1000 })
    if (authErr) return NextResponse.json({ error: authErr.message }, { status: 500 })
    authUsers.push(...authList.users)
    if (authList.users.length < 1000) break
  }
  const authMap = new Map(authUsers.map(u => [u.id, u]))
  // the username each person picked at sign-up (users table; Kyle 2026-12-14: the list showed emails with no names)
  const unames = new Map<string, string>()
  const allIds = (appUsers ?? []).map(a => a.id as string)
  for (let i = 0; i < allIds.length; i += 300) {
    const { data: us } = await db.from('users').select('id, username').in('id', allIds.slice(i, i + 300))
    for (const u of us ?? []) if (u.username?.trim()) unames.set(u.id as string, u.username.trim())
  }

  const profiles = (appUsers ?? []).map(au => {
    const auth = authMap.get(au.id)
    return {
      id: au.id,
      role: au.role,
      display_name: au.display_name ?? null,
      username: unames.get(au.id) ?? null,
      email: auth?.email ?? null,
      last_sign_in: auth?.last_sign_in_at ?? null,
      created_at: au.created_at,
    }
  })

  // school accounts: the school programs each controls
  if (view === 'schools' && profiles.length) {
    const { data: acc } = await db.from('school_access').select('user_id, school_id, program, access').in('user_id', profiles.map(p => p.id))
    const { data: sch } = await db.from('schools').select('id, display_name').in('id', [...new Set((acc ?? []).map(a => a.school_id))])
    const nm = new Map((sch ?? []).map(s => [s.id as number, s.display_name as string]))
    for (const p of profiles as (typeof profiles[number] & { access?: unknown[] })[])
      p.access = (acc ?? []).filter(a => a.user_id === p.id).map(a => ({ school_id: a.school_id, school: nm.get(a.school_id) ?? `#${a.school_id}`, program: a.program, access: a.access }))
  }

  // the All Users card (Kyle 2026-12-07): every account signed up, and how many in the last 7 days
  const weekAgo = Date.now() - 7 * 864e5
  // the Users card: the user accounts (not admins), all of them and the last 7 days' sign-ups
  // every account that isn't an admin, with or without a profile row
  const { data: adminRows } = view === 'all' ? await db.from('app_users').select('id').in('role', ['admin', 'school']) : { data: [] }
  const adminIds = new Set((adminRows ?? []).map(a => a.id as string))   // admins and school accounts aren't users
  const users = authUsers.filter(u => !adminIds.has(u.id))
  const stats = view === 'all' ? { total: users.length, last7: users.filter(u => Date.parse(u.created_at) >= weekAgo).length } : null

  return NextResponse.json({ profiles, stats })
}

// DELETE /api/admin/admin-profiles { id } — delete an account (Kyle 2026-12-07: "i created so many test emails i want to
// delete them"; double confirmed on the page). Never an admin, never yourself. The account's own records go with it
// (their plays, votes, fan scores, follows: ON DELETE CASCADE); a weekly prize claim keeps its row (SET NULL).
export async function DELETE(req: NextRequest) {
  const user = await checkSuperAdmin()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { id } = await req.json().catch(() => ({}))
  if (!id || typeof id !== 'string') return NextResponse.json({ error: 'id is required' }, { status: 400 })
  if (id === user.id) return NextResponse.json({ error: 'You can’t delete your own account' }, { status: 400 })
  const db = createSupabaseAdmin()
  // the role must be read for sure before an account goes (code review 2026-12-07): a failed read or no row = no delete
  const { data: app, error: appErr } = await db.from('app_users').select('role').eq('id', id).maybeSingle()
  if (appErr) return NextResponse.json({ error: `Couldn’t check the account’s role: ${appErr.message}` }, { status: 500 })
  if (!app) return NextResponse.json({ error: 'That account has no profile row — not deleted' }, { status: 400 })
  if (app.role === 'admin') return NextResponse.json({ error: 'That’s an admin account — remove its admin role first' }, { status: 400 })
  const { data: target } = await db.auth.admin.getUserById(id)
  const email = target?.user?.email ?? null
  const { error } = await db.auth.admin.deleteUser(id)
  if (error) return NextResponse.json({ error: `Couldn’t delete: ${error.message}` }, { status: 500 })
  try {
    await db.rpc('log_admin_activity', { p_admin_email: user.email!, p_action: 'user_deleted', p_entity_type: 'user', p_entity_id: id, p_details: { email } })
  } catch { /* non-fatal */ }
  return NextResponse.json({ ok: true })
}

// PATCH /api/admin/admin-profiles — update display name or role
export async function PATCH(req: NextRequest) {
  const user = await checkSuperAdmin()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id, display_name, role } = await req.json()
  if (!id) return NextResponse.json({ error: 'id is required' }, { status: 400 })

  const db = createSupabaseAdmin()
  const updates: Record<string, unknown> = {}
  if (display_name !== undefined) updates.display_name = display_name || null
  if (role !== undefined) {
    // the three levels; a school account is set from the Schools tab (it needs its school)
    if (!['admin', 'fan'].includes(role)) return NextResponse.json({ error: 'Role must be admin or user (schools are set on the Schools tab)' }, { status: 400 })
    if (id === user.id && role !== 'admin') return NextResponse.json({ error: 'You can’t remove your own admin level' }, { status: 400 })
    updates.role = role
  }
  if (Object.keys(updates).length === 0) return NextResponse.json({ error: 'nothing to update' }, { status: 400 })

  const { error } = await db.from('app_users').update(updates).eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const action = role !== undefined ? 'admin_user_promoted' : 'admin_user_display_name_edited'
  try {
    await db.rpc('log_admin_activity', {
      p_admin_email: user.email!,
      p_action:      action,
      p_entity_type: 'admin_user',
      p_entity_id:   id,
      p_details:     role !== undefined ? { new_role: role } : { display_name: display_name || null },
    })
  } catch { /* non-fatal */ }

  return NextResponse.json({ ok: true })
}

// PUT /api/admin/admin-profiles — create a new admin user and send invite email
export async function PUT(req: NextRequest) {
  const user = await checkSuperAdmin()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { email, display_name } = await req.json()
  if (!email) return NextResponse.json({ error: 'email is required' }, { status: 400 })

  const db = createSupabaseAdmin()

  // Invite the user: creates the account and emails a set-your-password link through Resend
  const { userId, error: inviteErr } = await sendAuthEmail({ type: 'invite', email: String(email).trim().toLowerCase() })
  if (inviteErr || !userId) return NextResponse.json({ error: inviteErr ?? 'Could not create the account' }, { status: 500 })
  const invited = { user: { id: userId } }

  // Upsert app_users row — trigger may have already inserted a 'fan' row on auth user creation
  const { error: insertErr } = await db.from('app_users').upsert({
    id: invited.user.id,
    role: 'admin',
    display_name: display_name || null,
  }, { onConflict: 'id' })
  if (insertErr) return NextResponse.json({ error: insertErr.message }, { status: 500 })

  try {
    await db.rpc('log_admin_activity', {
      p_admin_email: user.email!,
      p_action:      'admin_user_created',
      p_entity_type: 'admin_user',
      p_entity_id:   invited.user.id,
      p_details:     { email, display_name: display_name || null },
    })
  } catch { /* non-fatal */ }

  return NextResponse.json({ ok: true, id: invited.user.id })
}

// POST /api/admin/admin-profiles — send password reset email
export async function POST(req: NextRequest) {
  const user = await checkSuperAdmin()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { email } = await req.json()
  if (!email) return NextResponse.json({ error: 'email is required' }, { status: 400 })

  // the reset link goes out through Resend and comes back to /auth/confirm (src/lib/authEmail.ts)
  const { error } = await sendAuthEmail({ type: 'recovery', email: String(email).trim().toLowerCase() })
  if (error) return NextResponse.json({ error }, { status: 500 })

  const db = createSupabaseAdmin()
  try {
    await db.rpc('log_admin_activity', {
      p_admin_email: user.email!,
      p_action:      'password_reset_sent',
      p_entity_type: 'admin_user',
      p_entity_id:   null,
      p_details:     { target_email: email },
    })
  } catch { /* non-fatal */ }

  return NextResponse.json({ ok: true })
}
