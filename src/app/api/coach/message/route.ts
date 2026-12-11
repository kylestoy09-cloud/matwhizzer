// Coaches Corner → send a pop-up (Kyle 2026-12-11: "the ability to send messages to followers of the school"): the
// message center's pop-up, from the coach, to the school's followers or only its approved fans. GET ?school&program →
// the coach's sent messages with how many closed them; POST { school, program, title, body, audience } sends one.
// Not live yet: pop-ups reach admin accounts only until MESSAGES_LIVE (src/lib/userMessages.ts).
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
  const db = createSupabaseAdmin()
  const { data, error } = await db.from('user_messages').select('id, title, body, audience, created_at, active').eq('school_id', school).eq('program', program).order('created_at', { ascending: false }).limit(100)
  if (error) return NextResponse.json({ messages: [], needsMigration: true })
  const ids = (data ?? []).map(m => m.id)
  const { data: reads } = ids.length ? await db.from('user_message_reads').select('message_id').in('message_id', ids) : { data: [] }
  const seen = new Map<number, number>()
  for (const r of reads ?? []) seen.set(r.message_id, (seen.get(r.message_id) ?? 0) + 1)
  return NextResponse.json({ messages: (data ?? []).map(m => ({ ...m, seen: seen.get(m.id) ?? 0 })) })
}

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({})) as { school?: number; program?: Program; title?: string; body?: string; audience?: string }
  const school = Number(b.school), program = b.program ?? null
  const c = await requireCoach(school, program)
  if (!c || !program) return bad('Unauthorized', 401)
  const title = String(b.title ?? '').trim().slice(0, 120), body = String(b.body ?? '').trim().slice(0, 2000)
  if (!title || !body) return bad('A message needs a title and words')
  const audience = b.audience === 'team' ? 'team' : 'followers'
  const db = createSupabaseAdmin()
  const { data, error } = await db.from('user_messages').insert({ title, body, audience, school_id: school, program, active: true, created_by: c.email }).select('id').single()
  if (error) return bad(/school_id|audience/.test(error.message) ? 'Run docs/migrations/20261211_coach_portal.sql first' : error.message, 500)
  await logAdmin(db, { admin_email: c.email, action: 'coach_message_sent', entity_type: 'school', entity_id: String(school), details: { program, id: data.id, title, audience } })
  return NextResponse.json({ ok: true, id: data.id })
}
