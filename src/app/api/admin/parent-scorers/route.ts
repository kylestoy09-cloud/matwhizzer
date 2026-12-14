// Parent scoring at programs with no head coach account yet (Kyle 2026-12-11: "if a school has no admin profile - i am
// going to allow parents to score"). Admin only. Once the program has a head coach, the coach decides (Users page) and is
// asked about each parent Mat Whizzer turned on (src/app/api/coach/team).
//   GET  → { rows: [{ user_id, school_id, school, program, name, email, status, can_score, requested_at }] }
//   POST { user_id, school_id, program, can_score } → on (approved, scoring) / off; on sends the saved reply when it is set to go out by itself
//   POST { action: 'message', user_id, school_id, program } → sends the reply (email + site pop-up) by hand
//   PUT  { subject, body, auto } → saves the reply and whether it goes out by itself (src/lib/scoringReply.ts)
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { logAdmin } from '@/lib/adminLog'
import { loadScoringReply, saveScoringReply, sendScoringReply } from '@/lib/scoringReply'

export const dynamic = 'force-dynamic'
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })
type Db = ReturnType<typeof createSupabaseAdmin>

/** school·program pairs that have a head coach account */
async function coached(db: Db) {
  const { data } = await db.from('school_access').select('school_id, program, access, active').eq('access', 'owner')
  return new Set((data ?? []).filter(a => a.active !== false).map(a => `${a.school_id}|${a.program}`))
}

export async function GET() {
  if (!await getAdminUser()) return bad('Unauthorized', 401)
  const db = createSupabaseAdmin()
  const { data, error } = await db.from('school_team_members').select('user_id, school_id, program, status, can_score, score_requested_at, score_by_admin, approved_at').or('can_score.eq.true,score_requested_at.not.is.null')
  if (error) return NextResponse.json({ rows: [], needsMigration: true })
  const has = await coached(db)
  // asking: only programs with no head coach (theirs to decide). Scoring now: everyone, so the list of scorers is whole
  const rows = (data ?? []).filter(r => r.can_score || !has.has(`${r.school_id}|${r.program}`))
  const ids = [...new Set(rows.map(r => r.user_id as string))], sids = [...new Set(rows.map(r => r.school_id as number))]
  const [{ data: sch }, { data: us }] = await Promise.all([
    sids.length ? db.from('schools').select('id, display_name').in('id', sids) : Promise.resolve({ data: [] as { id: number; display_name: string }[] }),
    ids.length ? db.from('users').select('id, username').in('id', ids) : Promise.resolve({ data: [] as { id: string; username: string | null }[] }),
  ])
  const sn = new Map((sch ?? []).map(s => [s.id as number, s.display_name as string]))
  const un = new Map((us ?? []).map(u => [u.id as string, u.username as string | null]))
  const email = new Map<string, string | null>(), course = new Map<string, string | null>()
  await Promise.all(ids.map(async id => { const { data: u } = await db.auth.admin.getUserById(id); email.set(id, u?.user?.email ?? null); course.set(id, (u?.user?.user_metadata?.score_course_done as string | undefined) ?? null) }))
  // who has been sent the reply, and when (the log of each send)
  const { data: sentLog } = await db.from('admin_activity_log').select('created_at, details').in('action', ['parent_scoring_message', 'approval_center_message']).order('created_at')
  const sent = new Map<string, string>()
  for (const l of sentLog ?? []) { const d = l.details as { user_id?: string } | null; if (d?.user_id) sent.set(d.user_id, l.created_at as string) }
  return NextResponse.json({
    reply: await loadScoringReply(db),
    rows: rows.map(r => ({ messaged_at: sent.get(r.user_id as string) ?? null, course_done: course.get(r.user_id as string) ?? null, approved_at: r.approved_at ?? null, coached: has.has(`${r.school_id}|${r.program}`), user_id: r.user_id, school_id: r.school_id, school: sn.get(r.school_id) ?? `School ${r.school_id}`, program: r.program, name: un.get(r.user_id) ?? null, email: email.get(r.user_id) ?? null, status: r.status, can_score: !!r.can_score, requested_at: r.score_requested_at }))
      .sort((a, b) => Number(a.can_score) - Number(b.can_score) || (a.requested_at ?? '').localeCompare(b.requested_at ?? '')),
  })
}

export async function POST(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return bad('Unauthorized', 401)
  const b = await req.json().catch(() => ({})) as { user_id?: string; school_id?: number; program?: string; can_score?: boolean; action?: string }
  const school = Number(b.school_id), program = b.program === 'F' ? 'F' : b.program === 'M' ? 'M' : null
  if (b.action === 'message') {
    if (!b.user_id || !Number.isInteger(school) || !program) return bad('user_id, school_id and program')
    const db = createSupabaseAdmin()
    const { data: m } = await db.from('school_team_members').select('can_score').eq('user_id', b.user_id).eq('school_id', school).eq('program', program).maybeSingle()
    if (!m?.can_score) return bad('Scoring is not on for this parent')
    const r = await sendScoringReply(db, { user_id: b.user_id, school_id: school, program }, user.email ?? null, 'hand')
    return r.ok ? NextResponse.json(r) : bad(r.error ?? 'Could not send it', 500)
  }
  if (!b.user_id || !Number.isInteger(school) || !program || typeof b.can_score !== 'boolean') return bad('user_id, school_id, program and can_score')
  const db = createSupabaseAdmin()
  if ((await coached(db)).has(`${school}|${program}`)) return bad('This program has a head coach: they decide on their Users page')
  const now = new Date().toISOString()
  const patch = b.can_score
    ? { status: 'approved', approved_at: now, approved_by: user.email ?? 'Mat Whizzer', can_score: true, score_by_admin: true, score_granted_by: user.email ?? 'Mat Whizzer', coach_kept_at: null }
    : { can_score: false }
  const { data, error } = await db.from('school_team_members').update(patch).eq('user_id', b.user_id).eq('school_id', school).eq('program', program).select('user_id')
  if (error) return bad(/score_by_admin|score_granted_by|coach_kept_at/.test(error.message) ? 'Run docs/migrations/20261211_parent_scoring_no_coach.sql first' : error.message, 500)
  if (!data?.length) return bad('No such request')
  await logAdmin(db, { admin_email: user.email ?? null, action: b.can_score ? 'parent_scoring_on_no_coach' : 'parent_scoring_off_no_coach', entity_type: 'school', entity_id: String(school), details: { program, user_id: b.user_id } })
  // no message goes out by itself (Kyle 2026-12-14): the Approval Center fills its message box with the reply to edit and send
  return NextResponse.json({ ok: true })
}

export async function PUT(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return bad('Unauthorized', 401)
  const b = await req.json().catch(() => ({})) as { subject?: string; body?: string; auto?: boolean }
  const subject = String(b.subject ?? '').trim().slice(0, 120), body = String(b.body ?? '').trim().slice(0, 2000)
  if (!subject || !body) return bad('The message needs a subject and words')
  const db = createSupabaseAdmin()
  const err = await saveScoringReply(db, { subject, body, auto: !!b.auto })
  if (err) return bad(err, 500)
  await logAdmin(db, { admin_email: user.email ?? null, action: 'parent_scoring_reply_saved', entity_type: 'outreach_template', entity_id: 'scoring_on', details: { auto: !!b.auto } })
  return NextResponse.json({ ok: true })
}
