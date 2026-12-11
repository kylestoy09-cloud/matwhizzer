// A fan asks a coach for access to a private Coaches Corner (Kyle 2026-12-11: "parents request access and if they
// request access - the coach sees the email"). Read from the browser; never cached.
//   GET ?school&program → { signedIn, private, status: null | 'pending' | 'approved' }
//   POST { school, program } → asks (signed in; only when the corner is private)
// The button for this goes on the public school page with Coaches Corner (mock first); nothing calls it yet.
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'

export const dynamic = 'force-dynamic'
const NO_STORE = { 'Cache-Control': 'private, no-store' }
const prog = (v: unknown) => (v === 'M' || v === 'F' ? v : null)

async function state(school: number, program: string, userId: string | null) {
  const db = createSupabaseAdmin()
  const { data: s } = await db.from('school_program_partners').select('corner_private').eq('school_id', school).eq('program', program).maybeSingle()
  const { data: m } = userId ? await db.from('school_team_members').select('status').eq('school_id', school).eq('program', program).eq('user_id', userId).maybeSingle() : { data: null }
  return { private: !!s?.corner_private, status: (m?.status as 'pending' | 'approved' | undefined) ?? null }
}

export async function GET(req: NextRequest) {
  const school = Number(req.nextUrl.searchParams.get('school')), program = prog(req.nextUrl.searchParams.get('program'))
  if (!Number.isInteger(school) || !program) return NextResponse.json({ error: 'school and program' }, { status: 400, headers: NO_STORE })
  const { data: { user } } = await (await createSupabaseServer()).auth.getUser()
  return NextResponse.json({ signedIn: !!user, ...(await state(school, program, user?.id ?? null)) }, { headers: NO_STORE })
}

export async function POST(req: NextRequest) {
  const { data: { user } } = await (await createSupabaseServer()).auth.getUser()
  if (!user) return NextResponse.json({ error: 'Sign in to ask for access' }, { status: 401, headers: NO_STORE })
  const b = await req.json().catch(() => ({})) as { school?: number; program?: string }
  const school = Number(b.school), program = prog(b.program)
  if (!Number.isInteger(school) || !program) return NextResponse.json({ error: 'school and program' }, { status: 400, headers: NO_STORE })
  const st = await state(school, program, user.id)
  if (!st.private) return NextResponse.json({ error: 'This Coaches Corner is open to everyone' }, { status: 400, headers: NO_STORE })
  if (st.status) return NextResponse.json({ ok: true, status: st.status }, { headers: NO_STORE })
  const { error } = await createSupabaseAdmin().from('school_team_members').insert({ school_id: school, program, user_id: user.id, status: 'pending', requested_at: new Date().toISOString(), approved_at: null })
  if (error) return NextResponse.json({ error: error.message }, { status: 500, headers: NO_STORE })
  return NextResponse.json({ ok: true, status: 'pending' }, { headers: NO_STORE })
}
