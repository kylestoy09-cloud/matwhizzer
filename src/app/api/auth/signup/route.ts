// Sign-up: creates the account and emails the confirmation link through Resend (src/lib/authEmail.ts).
// The account's details (username, school, boys / girls preference) go in as user metadata, as the
// signup page sent them before; the database trigger makes the public.users row from them.
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { sendAuthEmail } from '@/lib/authEmail'

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null)
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
  const password = typeof body?.password === 'string' ? body.password : ''
  const username = typeof body?.username === 'string' ? body.username.trim() : ''
  if (!email || !password) return NextResponse.json({ error: 'Email and password are required' }, { status: 400 })
  if (password.length < 6) return NextResponse.json({ error: 'Password must be at least 6 characters' }, { status: 400 })
  if (username.length < 3) return NextResponse.json({ error: 'Username must be at least 3 characters' }, { status: 400 })

  const { data: taken } = await createSupabaseAdmin().from('users').select('id').eq('username', username).maybeSingle()
  if (taken) return NextResponse.json({ error: 'Username is already taken' }, { status: 409 })

  const data: Record<string, unknown> = { username, wrestling_preference: body?.wrestling_preference ?? 'both' }
  if (body?.primary_school_id) data.primary_school_id = String(body.primary_school_id)

  const { error, userId } = await sendAuthEmail({ type: 'signup', email, password, data })
  if (error) {
    const msg = /already|registered|exists/i.test(error) ? 'An account with this email already exists. Try signing in or resetting your password.' : error
    return NextResponse.json({ error: msg }, { status: 400 })
  }
  // asked to live score for the school picked (Kyle 2026-12-11): a request the head coach sees on the Users page, marked
  // "wants to score" (docs/migrations/20261211_parent_scoring.sql); before that migration, a plain access request
  const school = Number(body?.primary_school_id)
  const progs = (Array.isArray(body?.score_request) ? body.score_request : []).filter((p: unknown) => p === 'M' || p === 'F') as ('M' | 'F')[]
  const db0 = createSupabaseAdmin()
  const realSchool = Number.isInteger(school) && school > 0 && !!(await db0.from('schools').select('id').eq('id', school).eq('is_nj', true).maybeSingle()).data
  if (userId && realSchool && progs.length) {
    const db = db0, now = new Date().toISOString()
    for (const program of [...new Set(progs)]) {
      const row = { school_id: school, program, user_id: userId, status: 'pending', requested_at: now, approved_at: null }
      const { error: e1 } = await db.from('school_team_members').insert({ ...row, score_requested_at: now })
      if (e1 && /score_requested_at/.test(e1.message)) await db.from('school_team_members').insert(row)
      else if (e1) console.error('[signup score request]', e1.message)
    }
  }
  return NextResponse.json({ ok: true })
}
