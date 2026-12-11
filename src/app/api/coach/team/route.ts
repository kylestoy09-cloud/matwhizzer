// Coaches Corner → Approved fans (Kyle 2026-12-11: "only limited to authorized followers of the school that the coaches
// confirm - only they can see team stuff"). GET ?school&program → the school's followers, each with whether the coach
// approved them (emails shown partly, so a coach can recognize a parent without the whole address); PUT { school,
// program, user_id, approved } approves or removes one. Only a follower of the school can be approved.
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { requireCoach, type Program } from '@/lib/auth/coachAccess'
import { maskEmail, schoolFollowers } from '@/lib/coachCorner'
import { logAdmin } from '@/lib/adminLog'

export const dynamic = 'force-dynamic'
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })

export async function GET(req: NextRequest) {
  const school = Number(req.nextUrl.searchParams.get('school'))
  const program = req.nextUrl.searchParams.get('program') as Program
  if (!(await requireCoach(school, program))) return bad('Unauthorized', 401)
  const db = createSupabaseAdmin()
  const followers = await schoolFollowers(db, school)
  const { data: team, error } = await db.from('school_team_members').select('user_id, approved_at').eq('school_id', school).eq('program', program)
  const approved = new Map((team ?? []).map(t => [t.user_id as string, t.approved_at as string]))
  const emails = new Map<string, string | null>()
  await Promise.all(followers.map(async f => { const { data } = await db.auth.admin.getUserById(f.id); emails.set(f.id, data?.user?.email ?? null) }))
  const people = followers.map(f => ({ id: f.id, name: f.username, email: maskEmail(emails.get(f.id)), approved_at: approved.get(f.id) ?? null }))
    .sort((a, b) => Number(!!b.approved_at) - Number(!!a.approved_at) || (a.name ?? a.email ?? '').localeCompare(b.name ?? b.email ?? ''))
  return NextResponse.json({ people, needsMigration: !!error })
}

export async function PUT(req: NextRequest) {
  const b = await req.json().catch(() => ({})) as { school?: number; program?: Program; user_id?: string; approved?: boolean }
  const school = Number(b.school), program = b.program ?? null
  const c = await requireCoach(school, program)
  if (!c || !program) return bad('Unauthorized', 401)
  if (!b.user_id) return bad('user_id is required')
  const db = createSupabaseAdmin()
  if (b.approved) {
    const followers = await schoolFollowers(db, school)
    if (!followers.some(f => f.id === b.user_id)) return bad('Only a follower of the school can be approved')
    const { error } = await db.from('school_team_members').upsert({ school_id: school, program, user_id: b.user_id, approved_by: c.email }, { onConflict: 'school_id,program,user_id' })
    if (error) return bad(error.message, 500)
  } else {
    const { error } = await db.from('school_team_members').delete().eq('school_id', school).eq('program', program).eq('user_id', b.user_id)
    if (error) return bad(error.message, 500)
  }
  await logAdmin(db, { admin_email: c.email, action: b.approved ? 'coach_team_approved' : 'coach_team_removed', entity_type: 'school', entity_id: String(school), details: { program, user_id: b.user_id } })
  return NextResponse.json({ ok: true })
}
