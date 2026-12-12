// The coach invite email template (Kyle 2026-12-11; src/lib/coachInvite.ts). Admin only.
//   GET                    → { template, saved }
//   PUT { subject, body }  → saves it
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { INVITE_DEFAULT } from '@/lib/coachInvite'
import { logAdmin } from '@/lib/adminLog'

export const dynamic = 'force-dynamic'
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })

export async function GET() {
  if (!await getAdminUser()) return bad('Unauthorized', 401)
  const { data } = await createSupabaseAdmin().from('outreach_templates').select('subject, body').eq('key', 'invite').maybeSingle()
  return NextResponse.json({ template: data ?? INVITE_DEFAULT, saved: !!data })
}

export async function PUT(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return bad('Unauthorized', 401)
  const b = await req.json().catch(() => ({})) as { subject?: string; body?: string }
  const subject = String(b.subject ?? '').trim().slice(0, 300), body = String(b.body ?? '').trim().slice(0, 5000)
  if (!subject || !body) return bad('The invite needs a subject and a body')
  const db = createSupabaseAdmin()
  const { error } = await db.from('outreach_templates').upsert({ key: 'invite', subject, body, updated_by: user.email ?? null, updated_at: new Date().toISOString() }, { onConflict: 'key' })
  if (error) return bad(/check constraint/i.test(error.message) ? 'Run docs/migrations/20261211_coach_invite_template.sql first' : error.message, 500)
  await logAdmin(db, { admin_email: user.email ?? null, action: 'outreach_template_saved', details: { key: 'invite' } })
  return NextResponse.json({ ok: true })
}
