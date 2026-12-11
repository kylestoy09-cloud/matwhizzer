// Coaches Corner posts (Kyle 2026-12-11). GET ?school&program → the program's posts (pinned first);
// POST { school, program, title, body, audience, pinned } adds one; PATCH { school, program, id, ...changes };
// DELETE { school, program, id }. Each post must belong to the coach's own school and program.
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { requireCoach, type Program } from '@/lib/auth/coachAccess'
import { logAdmin } from '@/lib/adminLog'

export const dynamic = 'force-dynamic'
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })

export async function GET(req: NextRequest) {
  const school = Number(req.nextUrl.searchParams.get('school'))
  const program = req.nextUrl.searchParams.get('program') as Program
  if (!(await requireCoach(school, program))) return bad('Unauthorized', 401)
  const { data, error } = await createSupabaseAdmin().from('coach_posts').select('*').eq('school_id', school).eq('program', program)
    .order('pinned', { ascending: false }).order('created_at', { ascending: false }).limit(200)
  if (error) return NextResponse.json({ posts: [], needsMigration: true })
  return NextResponse.json({ posts: data })
}

function fields(b: Record<string, unknown>, partial: boolean): Record<string, unknown> | string {
  const out: Record<string, unknown> = {}
  if (!partial || 'title' in b) { const t = String(b.title ?? '').trim().slice(0, 120); if (!t) return 'Give it a title'; out.title = t }
  if (!partial || 'body' in b) { const t = String(b.body ?? '').trim().slice(0, 5000); if (!t) return 'Write the post'; out.body = t }
  if (!partial || 'audience' in b) out.audience = b.audience === 'team' ? 'team' : 'public'
  if (!partial || 'pinned' in b) out.pinned = b.pinned === true
  return out
}

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({})) as Record<string, unknown>
  const school = Number(b.school), program = b.program as Program
  const c = await requireCoach(school, program)
  if (!c) return bad('Unauthorized', 401)
  const f = fields(b, false)
  if (typeof f === 'string') return bad(f)
  const db = createSupabaseAdmin()
  const { data: who } = await db.from('users').select('username').eq('id', c.userId).maybeSingle()
  const { data, error } = await db.from('coach_posts').insert({ ...f, school_id: school, program, author_user_id: c.userId, author_name: who?.username ?? null }).select('*').single()
  if (error) return bad(error.message, 500)
  await logAdmin(db, { admin_email: c.email, action: 'coach_post_added', entity_type: 'school', entity_id: String(school), details: { program, id: data.id, title: f.title, audience: f.audience } })
  return NextResponse.json({ post: data })
}

async function own(id: unknown, school: number, program: Program) {
  if (!Number.isInteger(id)) return null
  const { data } = await createSupabaseAdmin().from('coach_posts').select('*').eq('id', id as number).maybeSingle()
  return data && data.school_id === school && data.program === program ? data : null
}

export async function PATCH(req: NextRequest) {
  const b = await req.json().catch(() => ({})) as Record<string, unknown>
  const school = Number(b.school), program = b.program as Program
  const c = await requireCoach(school, program)
  if (!c) return bad('Unauthorized', 401)
  const post = await own(b.id, school, program)
  if (!post) return bad('No such post')
  const f = fields(b, true)
  if (typeof f === 'string') return bad(f)
  const db = createSupabaseAdmin()
  const { error } = await db.from('coach_posts').update({ ...f, updated_at: new Date().toISOString() }).eq('id', post.id)
  if (error) return bad(error.message, 500)
  await logAdmin(db, { admin_email: c.email, action: 'coach_post_edited', entity_type: 'school', entity_id: String(school), details: { program, id: post.id, before: post, changes: f } })
  return NextResponse.json({ ok: true })
}

export async function DELETE(req: NextRequest) {
  const b = await req.json().catch(() => ({})) as Record<string, unknown>
  const school = Number(b.school), program = b.program as Program
  const c = await requireCoach(school, program)
  if (!c) return bad('Unauthorized', 401)
  const post = await own(b.id, school, program)
  if (!post) return bad('No such post')
  const db = createSupabaseAdmin()
  const { error } = await db.from('coach_posts').delete().eq('id', post.id)
  if (error) return bad(error.message, 500)
  await logAdmin(db, { admin_email: c.email, action: 'coach_post_deleted', entity_type: 'school', entity_id: String(school), details: { program, before: post } })
  return NextResponse.json({ ok: true })
}
