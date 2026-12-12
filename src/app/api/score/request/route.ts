// Ask to live score for a team (Kyle 2026-12-11: existing users ask from Settings, next to their primary school; new users
// at sign-up). The request reaches the head coach's Users page marked "wants to score" (school_team_members).
//   GET ?school → { M, F }: null (not asked) | 'asked' | 'scoring'
//   POST { school, program } → asks (an existing access request or approval keeps its status, just marked)
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'

export const dynamic = 'force-dynamic'
const NO_STORE = { 'Cache-Control': 'private, no-store' }
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s, headers: NO_STORE })

async function me() { return (await (await createSupabaseServer()).auth.getUser()).data.user }

export async function GET(req: NextRequest) {
  const user = await me()
  if (!user) return bad('Sign in', 401)
  const school = Number(req.nextUrl.searchParams.get('school'))
  if (!Number.isInteger(school)) return bad('school is required')
  const { data, error } = await createSupabaseAdmin().from('school_team_members').select('program, can_score, score_requested_at, status').eq('user_id', user.id).eq('school_id', school)
  if (error) return bad(error.message, 500)
  const st = (p: string) => { const r = (data ?? []).find(x => x.program === p); return !r ? null : r.can_score && r.status === 'approved' ? 'scoring' : r.score_requested_at ? 'asked' : null }
  return NextResponse.json({ M: st('M'), F: st('F') }, { headers: NO_STORE })
}

export async function POST(req: NextRequest) {
  const user = await me()
  if (!user) return bad('Sign in', 401)
  const b = await req.json().catch(() => ({})) as { school?: number; program?: string }
  const school = Number(b.school), program = b.program === 'M' || b.program === 'F' ? b.program : null
  if (!Number.isInteger(school) || !program) return bad('school and program are required')
  const db = createSupabaseAdmin(), now = new Date().toISOString()
  const { data: s } = await db.from('schools').select('id').eq('id', school).eq('is_nj', true).maybeSingle()
  if (!s) return bad('No such school')
  const { data: had } = await db.from('school_team_members').select('score_requested_at').eq('user_id', user.id).eq('school_id', school).eq('program', program).maybeSingle()
  const { error } = had
    ? await db.from('school_team_members').update({ score_requested_at: had.score_requested_at ?? now }).eq('user_id', user.id).eq('school_id', school).eq('program', program)
    : await db.from('school_team_members').insert({ school_id: school, program, user_id: user.id, status: 'pending', requested_at: now, approved_at: null, score_requested_at: now })
  if (error) return bad(error.message, 500)
  return NextResponse.json({ ok: true }, { headers: NO_STORE })
}
