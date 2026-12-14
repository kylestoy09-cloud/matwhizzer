// Admin → School Requests → Account requests (Kyle 2026-12-11): Create-login sign-ups from /schoolaccess that didn't
// match School Contacts. "we'll confirm and approve".
//   GET → { requests (open first, then the last 30 settled), needsMigration }
//   POST { id, action: 'approve', school_id, programs: ['M','F'], access: 'owner' | 'scorer' } → the account is made
//        (set-your-password email for a new one) with that access; the request is approved
//   POST { id, action: 'decline' }
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { findOrInviteSchoolUser, grantSchoolAccess } from '@/lib/schoolAccountInvite'
import { logAdmin } from '@/lib/adminLog'
import { schoolAccessGranted } from '@/lib/approvalMessages'

export const dynamic = 'force-dynamic'
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })

export async function GET() {
  if (!(await getAdminUser())) return bad('Unauthorized', 401)
  const db = createSupabaseAdmin()
  const [open, done] = await Promise.all([
    db.from('account_requests').select('*').eq('status', 'open').order('created_at'),
    db.from('account_requests').select('*').neq('status', 'open').order('resolved_at', { ascending: false }).limit(30),
  ])
  if (open.error) return NextResponse.json({ requests: [], needsMigration: true })
  const all = [...(open.data ?? []), ...(done.data ?? [])]
  const ids = [...new Set(all.map(r => r.school_id).filter(Boolean))]
  const { data: sch } = ids.length ? await db.from('schools').select('id, display_name').in('id', ids) : { data: [] }
  const sn = new Map((sch ?? []).map(s => [s.id, s.display_name]))
  // does that email already have an account? (Kyle 2026-12-14: a check between the name and the email)
  const emails = new Set<string>()
  if ((open.data ?? []).length) for (let page = 1; ; page++) {
    const { data: list, error } = await db.auth.admin.listUsers({ page, perPage: 1000 })
    if (error) break
    for (const u of list.users) if (u.email) emails.add(u.email.toLowerCase())
    if (list.users.length < 1000) break
  }
  return NextResponse.json({ requests: all.map(r => ({ ...r, school_name: r.school_id ? sn.get(r.school_id) ?? null : null, has_account: r.status === 'open' ? emails.has(String(r.email).toLowerCase()) : null })), needsMigration: false })
}

export async function POST(req: NextRequest) {
  const me = await getAdminUser()
  if (!me) return bad('Unauthorized', 401)
  const b = await req.json().catch(() => ({})) as { id?: number; action?: string; school_id?: number; programs?: string[]; access?: string }
  const db = createSupabaseAdmin()
  const { data: r } = await db.from('account_requests').select('*').eq('id', Number(b.id)).maybeSingle()
  if (!r || r.status !== 'open') return bad('No such open request')
  const done = { status: b.action === 'approve' ? 'approved' : 'declined', resolved_by: me.email ?? null, resolved_at: new Date().toISOString() }
  if (b.action === 'decline') {
    await db.from('account_requests').update(done).eq('id', r.id)
    await logAdmin(db, { admin_email: me.email ?? null, action: 'account_request_declined', entity_type: 'account_request', entity_id: String(r.id), details: { email: r.email, name: r.name } })
    return NextResponse.json({ ok: true })
  }
  if (b.action !== 'approve') return bad('Unknown action')
  const schoolId = Number(b.school_id)
  const programs = [...new Set((b.programs ?? []).filter((p): p is 'M' | 'F' => p === 'M' || p === 'F'))]
  if (!Number.isInteger(schoolId) || !programs.length) return bad('Pick the school and at least one program')
  const { data: s } = await db.from('schools').select('display_name').eq('id', schoolId).maybeSingle()
  if (!s) return bad('No such school')
  const team = programs.map(p => (p === 'F' ? 'girls' : 'boys')).join(' and ')
  const acct = await findOrInviteSchoolUser(db, String(r.email).toLowerCase(), `Your Mat Whizzer coach account for ${s.display_name} ${team} wrestling is ready. Set your password to get started.`)
  if ('error' in acct) return bad(acct.error, 500)
  const g = await grantSchoolAccess(db, acct.userId, schoolId, programs, b.access === 'scorer' ? 'scorer' : 'owner', me.email ?? null)
  if ('error' in g) return bad(g.error!, 500)
  // an account that already existed got no set-your-password email: it is told by email that it now has school access
  const told = await schoolAccessGranted(db, { user_id: acct.userId, name: r.name, school: s.display_name, programs }, me.email ?? null, !acct.invited)
  await db.from('account_requests').update(done).eq('id', r.id)
  await logAdmin(db, { admin_email: me.email ?? null, action: 'account_request_approved', entity_type: 'account_request', entity_id: String(r.id), details: { email: r.email, school_id: schoolId, programs, access: b.access, invited: acct.invited } })
  return NextResponse.json({ ok: true, invited: acct.invited, user_id: acct.userId, told: acct.invited ? null : told.emailed })
}
