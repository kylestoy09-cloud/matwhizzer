// Approval Center (Kyle 2026-12-14): the replies and the people behind each tab. Admin only.
//   GET  → { templates, coaches: [{ user_id, school_id, school, program, name, email, access, active, course_done }] }
//   PUT  { key, subject, body } → saves a reply's words
//   POST { key?, subject, body, recipients: [{ user_id?, email?, name?, school?, team? }] } → sends to each (email + site pop-up)
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { logAdmin } from '@/lib/adminLog'
import { isTemplateKey, loadTemplates, saveTemplate, sendApprovalMessage } from '@/lib/approvalMessages'
import { templateDefault, type Recipient } from '@/lib/approvalTemplates'

export const dynamic = 'force-dynamic'
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })

export async function GET() {
  if (!await getAdminUser()) return bad('Unauthorized', 401)
  const db = createSupabaseAdmin()
  const first = await db.from('school_access').select('user_id, school_id, program, access, active')
  const acc = first.error ? ((await db.from('school_access').select('user_id, school_id, program, access')).data ?? []).map(a => ({ ...a, active: true })) : first.data ?? []
  const ids = [...new Set(acc.map(a => a.user_id as string))], sids = [...new Set(acc.map(a => a.school_id as number))]
  const [{ data: sch }, { data: us }] = await Promise.all([
    sids.length ? db.from('schools').select('id, display_name').in('id', sids) : Promise.resolve({ data: [] as { id: number; display_name: string }[] }),
    ids.length ? db.from('users').select('id, username').in('id', ids) : Promise.resolve({ data: [] as { id: string; username: string | null }[] }),
  ])
  const sn = new Map((sch ?? []).map(s => [s.id as number, s.display_name as string])), un = new Map((us ?? []).map(u => [u.id as string, u.username as string | null]))
  const au = new Map<string, { email: string | null; course: string | null; name: string | null }>()
  await Promise.all(ids.map(async id => { const { data: u } = await db.auth.admin.getUserById(id); au.set(id, { email: u?.user?.email ?? null, course: (u?.user?.user_metadata?.score_course_done as string | undefined) ?? null, name: (u?.user?.user_metadata?.full_name as string | undefined) ?? null }) }))
  return NextResponse.json({
    templates: await loadTemplates(db),
    coaches: acc.map(a => ({ user_id: a.user_id, school_id: a.school_id, school: sn.get(a.school_id as number) ?? `School ${a.school_id}`, program: a.program, access: a.access, active: a.active !== false,
      name: un.get(a.user_id as string) ?? au.get(a.user_id as string)?.name ?? null, email: au.get(a.user_id as string)?.email ?? null, course_done: au.get(a.user_id as string)?.course ?? null }))
      .sort((x, y) => String(x.school).localeCompare(String(y.school)) || String(x.program).localeCompare(String(y.program)) || (x.access === 'owner' ? -1 : 1)),
  })
}

export async function PUT(req: NextRequest) {
  const me = await getAdminUser()
  if (!me) return bad('Unauthorized', 401)
  const b = await req.json().catch(() => ({})) as { key?: string; subject?: string; body?: string }
  if (!isTemplateKey(b.key)) return bad('Unknown reply')
  const subject = String(b.subject ?? '').trim().slice(0, 150), body = String(b.body ?? '').trim().slice(0, 5000)
  if (!subject || !body) return bad('A subject and a message')
  const db = createSupabaseAdmin()
  const err = await saveTemplate(db, b.key, subject, body)
  if (err) return bad(err, 409)
  await logAdmin(db, { admin_email: me.email ?? null, action: 'approval_center_template_saved', entity_type: 'outreach_template', entity_id: b.key, details: { subject } })
  return NextResponse.json({ ok: true })
}

export async function POST(req: NextRequest) {
  const me = await getAdminUser()
  if (!me) return bad('Unauthorized', 401)
  const b = await req.json().catch(() => ({})) as { key?: string; subject?: string; body?: string; recipients?: Recipient[] }
  const subject = String(b.subject ?? '').trim(), body = String(b.body ?? '').trim()
  if (!subject || !body) return bad('A subject and a message')
  const key = isTemplateKey(b.key) ? b.key : null
  if (key && templateDefault(key).popupOnly) return bad('That one is the pop-up’s wording: save it, it isn’t sent')
  if (key && templateDefault(key).auto) return bad('That one goes out by itself: save its wording, it isn’t sent from here')
  const to = (b.recipients ?? []).filter(r => r && (r.user_id || r.email)).slice(0, 200)
  if (!to.length) return bad('Pick who it goes to')
  const db = createSupabaseAdmin()
  let sent = 0, emailed = 0, popups = 0
  const failed: string[] = []
  for (const r of to) {
    // the approval-to-score message has no pop-up of its own: the "take the course" pop-up shows until the course is done
    const res = await sendApprovalMessage(db, r, { subject, body }, me.email ?? null, { key, popup: key !== 'scoring_on' })
    if (res.ok) { sent++; if (res.emailed) emailed++; if (res.popup) popups++ } else failed.push(`${r.name ?? r.email ?? 'someone'}: ${res.error}`)
  }
  return NextResponse.json({ ok: failed.length === 0, sent, emailed, popups, failed })
}
