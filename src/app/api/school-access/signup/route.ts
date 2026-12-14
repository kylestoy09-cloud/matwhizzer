// Create login, from the coach-area demo at /schoolaccess (Kyle 2026-12-11: "they then have to put name and email we have
// on file to create account. if they do that, it works automatically, if they don't match it will submit the request to
// us and we'll confirm and approve"). Public.
//   GET  → { schools: [{ id, name }] }  the NJ schools to pick from
//   POST { name, email, role, program, school_id, org_name, phone, note }
//        → matched: an email on School Contacts (a coach's or the AD's) with that name. The account is made (or the
//          email's account is used) with access to that school's program(s); a new account gets the set-your-password
//          email, so only the person who reads that inbox can get in. → { matched: true, invited }
//        → not matched: saved in account_requests and emailed to Kyle (Admin → School Requests). → { matched: false }
import { schoolAccessGranted } from '@/lib/approvalMessages'
import { NextRequest, NextResponse } from 'next/server'
import { Resend } from 'resend'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { getNewestSeason } from '@/lib/season-context'
import { loadSchoolContacts, PROGRAMS } from '@/lib/schoolContacts'
import { EMAIL_RE, findOrInviteSchoolUser, grantSchoolAccess } from '@/lib/schoolAccountInvite'
import { ALERT_TO, SITE, esc } from '@/lib/schoolRequests'
import { logAdmin } from '@/lib/adminLog'

export const dynamic = 'force-dynamic'
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })
const ROLES = ['head_coach', 'ad', 'assistant', 'youth'] as const
const ROLE_LABEL: Record<string, string> = { head_coach: 'Head coach', ad: 'Athletic director', assistant: 'Assistant coach', youth: 'Youth / club program' }
// a few tries per address per instance (best effort; the invite only ever goes to the inbox typed)
const tries = new Map<string, number[]>()
const words = (s: string | null | undefined) => (s ?? '').toLowerCase().replace(/[^a-z\s'-]/g, ' ').split(/\s+/).filter(w => w.length > 1 && !['coach', 'mr', 'mrs', 'ms', 'dr', 'jr', 'sr'].includes(w))
/** the name typed is the one on file: the last names agree, and the first initials too when both are there (Mike = Michael) */
function sameName(typed: string, onFile: string | null) {
  const a = words(typed), b = words(onFile)
  if (!a.length || !b.length) return false
  if (a[a.length - 1] !== b[b.length - 1]) return false
  return a.length < 2 || b.length < 2 || a[0][0] === b[0][0]
}

export async function GET() {
  const db = createSupabaseAdmin()
  const { data } = await db.from('schools').select('id, display_name').eq('is_nj', true).order('display_name')
  return NextResponse.json({ schools: (data ?? []).map(s => ({ id: s.id, name: s.display_name })) }, { headers: { 'Cache-Control': 'public, s-maxage=3600' } })
}

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({})) as Record<string, unknown>
  const name = String(b.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 100)
  const email = String(b.email ?? '').trim().toLowerCase().slice(0, 200)
  const role = String(b.role ?? '') as (typeof ROLES)[number]
  // 'MF': a coach of both programs (Kyle 2026-12-11)
  const program = b.program === 'F' ? 'F' : b.program === 'M' ? 'M' : b.program === 'MF' ? 'MF' : null
  const schoolId = Number(b.school_id) || null
  const org = String(b.org_name ?? '').trim().slice(0, 150) || null
  if (name.split(' ').length < 2) return bad('Your first and last name')
  if (!EMAIL_RE.test(email)) return bad('Your email address')
  if (!ROLES.includes(role)) return bad('Pick what you do')
  if (!schoolId && !org) return bad('Pick your school, or type your program’s name')
  const now = Date.now(), t = (tries.get(email) ?? []).filter(x => now - x < 3600e3)
  if (t.length >= 5) return bad('Too many tries. Try again in an hour.', 429)
  tries.set(email, [...t, now])

  const db = createSupabaseAdmin()
  // on file? a coach's or AD's email, with that name
  const { rows } = await loadSchoolContacts(db, (await getNewestSeason()).id)
  const grants: { school: number; schoolName: string; programs: ('M' | 'F')[] }[] = []
  for (const r of rows) {
    if (r.adEmail?.toLowerCase() === email && sameName(name, r.adName)) {
      const progs = PROGRAMS.filter(p => r.programs[p] && r.programs[p]!.kind !== 'member')
      if (progs.length) grants.push({ school: r.id, schoolName: r.name, programs: progs })
    }
    for (const p of PROGRAMS) {
      const s = r.programs[p]
      if (s && s.kind !== 'member' && s.coachEmail?.toLowerCase() === email && sameName(name, s.coach) && !grants.some(g => g.school === s.coachSchoolId && g.programs.includes(p)))
        grants.push({ school: s.coachSchoolId, schoolName: s.kind === 'own' ? r.name : s.coopName ?? r.name, programs: [p] })
    }
  }
  if (grants.length) {
    const what = grants.map(g => `${g.schoolName} ${g.programs.map(p => (p === 'F' ? 'girls' : 'boys')).join(' and ')}`).join(', ')
    const acct = await findOrInviteSchoolUser(db, email, `Your Mat Whizzer coach account for ${what} wrestling is ready. Set your password to get started.`)
    if ('error' in acct) return bad(acct.error, 500)
    for (const g of grants) {
      const r = await grantSchoolAccess(db, acct.userId, g.school, g.programs, 'owner', 'create login (on file)')
      if ('error' in r) return bad(r.error!, 500)
    }
    for (const g of grants) await schoolAccessGranted(db, { user_id: acct.userId, name, school: g.schoolName, programs: g.programs }, 'create login (on file)', !acct.invited)
    await logAdmin(db, { admin_email: email, action: 'school_account_self_signup', entity_type: 'user', entity_id: acct.userId, details: { name, grants, invited: acct.invited } })
    return NextResponse.json({ ok: true, matched: true, invited: acct.invited, what })
  }
  // not on file: a request for Kyle
  const row = { name, email, role, program, school_id: schoolId, org_name: org, phone: String(b.phone ?? '').trim().slice(0, 40) || null, note: String(b.note ?? '').trim().slice(0, 500) || null }
  const ins = await db.from('account_requests').insert(row)
  let schoolName = org
  if (schoolId) { const { data: s } = await db.from('schools').select('display_name').eq('id', schoolId).maybeSingle(); schoolName = s?.display_name ?? org }
  if (process.env.RESEND_API_KEY) {
    const subject = `Login request: ${name}, ${ROLE_LABEL[role]}${program ? ` (${program === 'MF' ? 'boys and girls' : program === 'F' ? 'girls' : 'boys'})` : ''}, ${schoolName ?? ''}`
    try {
      await new Resend(process.env.RESEND_API_KEY).emails.send({
        from: 'Mat Whizzer <noreply@matwhizzer.com>', to: ALERT_TO, subject,
        html: `<p><b>${esc(subject)}</b></p><p>${esc(email)}${row.phone ? ` · ${esc(row.phone)}` : ''}</p>${row.note ? `<p>“${esc(row.note)}”</p>` : ''}<p>Not on School Contacts with that name.${ins.error ? ' (Not saved: run docs/migrations/20261211_account_requests.sql.)' : ''}</p><p><a href="${SITE}/admin/school-requests?tab=access">Open the Approval Center</a></p>`,
      })
    } catch (e) { console.error('[account request alert]', e) }
  }
  if (ins.error && !process.env.RESEND_API_KEY) return bad('Couldn’t send that. Try again later.', 500)
  return NextResponse.json({ ok: true, matched: false })
}
