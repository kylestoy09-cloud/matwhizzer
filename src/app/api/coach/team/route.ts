// Coaches Corner → who sees team posts (Kyle 2026-12-11): "parents request access and if they request access - the coach
// sees the email - requesting access is only needed if the coach sets up private coaches corner - if he keeps it all
// public, there's no authorization".
//   GET ?school&program → { private, followers (count), requests: [pending, with email], approved: [with email] }
//   PUT { school, program, private }           → Coaches Corner private (team posts for approved fans) or public
//   PUT { school, program, user_id, approve }  → approve a request (true) or decline / remove someone (false)
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { isHeadCoach, requireCoach, type Program } from '@/lib/auth/coachAccess'
import { logAdmin } from '@/lib/adminLog'
import { schoolFollowers } from '@/lib/coachCorner'

export const dynamic = 'force-dynamic'
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })

export async function GET(req: NextRequest) {
  const school = Number(req.nextUrl.searchParams.get('school'))
  const program = req.nextUrl.searchParams.get('program') as Program
  if (!(await requireCoach(school, program))) return bad('Unauthorized', 401)
  const db = createSupabaseAdmin()
  const [{ data: setting, error: sErr }, { data: rows, error }] = await Promise.all([
    db.from('school_program_partners').select('corner_private').eq('school_id', school).eq('program', program).maybeSingle(),
    // can_score / score_requested_at: parent scoring (docs/migrations/20261211_parent_scoring.sql); before it, none
    // every column there is (parent scoring added some, docs/migrations/20261211_parent_scoring*.sql)
    db.from('school_team_members').select('*').eq('school_id', school).eq('program', program),
  ])
  const ids = (rows ?? []).map(r => r.user_id as string)
  const { data: names } = ids.length ? await db.from('users').select('id, username').in('id', ids) : { data: [] }
  const name = new Map((names ?? []).map(n => [n.id as string, n.username as string | null]))
  const email = new Map<string, string | null>()
  await Promise.all(ids.map(async id => { const { data } = await db.auth.admin.getUserById(id); email.set(id, data?.user?.email ?? null) }))
  const person = (r: { user_id: string; requested_at: string | null; approved_at: string | null; can_score?: boolean | null; score_requested_at?: string | null; score_by_admin?: boolean | null; coach_kept_at?: string | null }) => ({ id: r.user_id, name: name.get(r.user_id) ?? null, email: email.get(r.user_id) ?? null, requested_at: r.requested_at, approved_at: r.approved_at, can_score: !!r.can_score, wants_score: !!r.score_requested_at,
    // Mat Whizzer turned scoring on before the program had a head coach, and the coach hasn't said keep / remove yet
    ask_keep: !!r.can_score && !!r.score_by_admin && !r.coach_kept_at })
  return NextResponse.json({
    private: !!setting?.corner_private,
    followers: (await schoolFollowers(db, school)).length,
    requests: (rows ?? []).filter(r => r.status === 'pending').map(person).sort((a, b) => (a.requested_at ?? '').localeCompare(b.requested_at ?? '')),
    approved: (rows ?? []).filter(r => r.status === 'approved').map(person).sort((a, b) => (a.name ?? a.email ?? '').localeCompare(b.name ?? b.email ?? '')),
    needsMigration: !!(sErr || error),
  })
}

export async function PUT(req: NextRequest) {
  const b = await req.json().catch(() => ({})) as { school?: number; program?: Program; private?: boolean; user_id?: string; approve?: boolean; can_score?: boolean; keep?: boolean }
  const school = Number(b.school), program = b.program ?? null
  const c = await requireCoach(school, program)
  if (!c || !program) return bad('Unauthorized', 401)
  const db = createSupabaseAdmin()
  if (typeof b.private === 'boolean') {
    const { error } = await db.from('school_program_partners').upsert({ school_id: school, program, corner_private: b.private, updated_by: c.email, updated_at: new Date().toISOString() }, { onConflict: 'school_id,program' })
    if (error) return bad(/corner_private/.test(error.message) ? 'Run docs/migrations/20261211_coach_portal_2.sql first' : error.message, 500)
    await logAdmin(db, { admin_email: c.email, action: b.private ? 'coach_corner_private' : 'coach_corner_public', entity_type: 'school', entity_id: String(school), details: { program } })
    return NextResponse.json({ ok: true })
  }
  if (!b.user_id) return bad('user_id is required')
  // parent scoring on / off (Kyle 2026-12-11): the head coach or a Mat Whizzer admin, an approved parent only
  // keep / remove a parent Mat Whizzer let score before the program had a head coach (Kyle 2026-12-11)
  if (typeof b.keep === 'boolean') {
    if (!isHeadCoach(c, school, program)) return bad('Only the head coach decides', 403)
    const { error } = await db.from('school_team_members').update({ coach_kept_at: new Date().toISOString(), ...(b.keep ? {} : { can_score: false }) }).eq('school_id', school).eq('program', program).eq('user_id', b.user_id)
    if (error) return bad(error.message, 500)
    await logAdmin(db, { admin_email: c.email, action: b.keep ? 'coach_parent_scoring_kept' : 'coach_parent_scoring_removed', entity_type: 'school', entity_id: String(school), details: { program, user_id: b.user_id } })
    return NextResponse.json({ ok: true })
  }
  if (typeof b.can_score === 'boolean') {
    if (!isHeadCoach(c, school, program)) return bad('Only the head coach turns scoring on and off', 403)
    // the coach's own say: no longer one Mat Whizzer gave (nothing to ask about)
    const own = { score_by_admin: false, score_granted_by: c.email, coach_kept_at: new Date().toISOString() }
    let res = await db.from('school_team_members').update({ can_score: b.can_score, ...own }).eq('school_id', school).eq('program', program).eq('user_id', b.user_id).eq('status', 'approved').select('user_id')
    if (res.error && /score_by_admin|score_granted_by|coach_kept_at/.test(res.error.message)) res = await db.from('school_team_members').update({ can_score: b.can_score }).eq('school_id', school).eq('program', program).eq('user_id', b.user_id).eq('status', 'approved').select('user_id')
    const { data, error } = res
    if (error) return bad(/can_score/.test(error.message) ? 'Parent scoring turns on shortly' : error.message, 500)
    if (!data?.length) return bad('Approve them first')
    await logAdmin(db, { admin_email: c.email, action: b.can_score ? 'coach_parent_scoring_on' : 'coach_parent_scoring_off', entity_type: 'school', entity_id: String(school), details: { program, user_id: b.user_id } })
    return NextResponse.json({ ok: true })
  }
  if (b.approve) {
    const { data: row } = await db.from('school_team_members').select('status').eq('school_id', school).eq('program', program).eq('user_id', b.user_id).maybeSingle()
    if (!row) return bad('They haven’t asked for access')
    const { error } = await db.from('school_team_members').update({ status: 'approved', approved_at: new Date().toISOString(), approved_by: c.email }).eq('school_id', school).eq('program', program).eq('user_id', b.user_id)
    if (error) return bad(error.message, 500)
  } else {
    // a parent who scores: only the head coach takes that away (code review 2026-12-11)
    if (!isHeadCoach(c, school, program)) {
      const { data: sc } = await db.from('school_team_members').select('can_score').eq('school_id', school).eq('program', program).eq('user_id', b.user_id).maybeSingle()
      if (sc?.can_score) return bad('They score for your team: only the head coach can remove them', 403)
    }
    const { error } = await db.from('school_team_members').delete().eq('school_id', school).eq('program', program).eq('user_id', b.user_id)
    if (error) return bad(error.message, 500)
  }
  await logAdmin(db, { admin_email: c.email, action: b.approve ? 'coach_team_approved' : 'coach_team_removed', entity_type: 'school', entity_id: String(school), details: { program, user_id: b.user_id } })
  return NextResponse.json({ ok: true })
}
