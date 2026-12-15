// School area → Help (Kyle 2026-12-15: "under downloads on the side bar, put a help button - it creates a form where
// they can reach out to contact us - this sends an email to info@matwhizzer.com"). The note is emailed to
// info@matwhizzer.com (reply goes to the coach) and also lands in the Help Desk, so the admin notifications list it.
//   POST { school_id, program, about, text } → { ok }
import { NextRequest, NextResponse } from 'next/server'
import { Resend } from 'resend'
import { requireCoach } from '@/lib/auth/coachAccess'
import { createSupabaseAdmin } from '@/lib/supabase/service'

export const dynamic = 'force-dynamic'
const TO = 'info@matwhizzer.com'
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}))
  const schoolId = Number(b.school_id), program = b.program === 'F' ? 'F' : b.program === 'M' ? 'M' : null
  const c = Number.isInteger(schoolId) ? await requireCoach(schoolId, program) : null
  if (!c) return NextResponse.json({ error: 'Sign in to your School Profile to send this' }, { status: 401 })
  const about = String(b.about ?? '').trim().slice(0, 120), text = String(b.text ?? '').trim().slice(0, 4000)
  if (text.length < 5) return NextResponse.json({ error: 'Tell us a little more' }, { status: 400 })
  const db = createSupabaseAdmin()
  const who = c.email ?? c.userId
  // at most 5 an hour from one account
  const { count } = await db.from('help_desk_tickets').select('*', { count: 'exact', head: true }).eq('submitted_by_email', who).gte('created_at', new Date(Date.now() - 3600_000).toISOString())
  if ((count ?? 0) >= 5) return NextResponse.json({ error: 'You’ve sent several already. We’ll get to them.' }, { status: 429 })
  const [{ data: s }, { data: app }] = await Promise.all([
    db.from('schools').select('display_name').eq('id', schoolId).maybeSingle(),
    db.from('app_users').select('display_name').eq('id', c.userId).maybeSingle(),
  ])
  const school = `${s?.display_name ?? `School ${schoolId}`} ${program === 'F' ? 'girls' : 'boys'}`
  const name = (app?.display_name as string | null) ?? null
  const subject = `School Profile help: ${school}${about ? ` · ${about}` : ''}`.slice(0, 150)
  const { error: mailErr } = await new Resend(process.env.RESEND_API_KEY).emails.send({
    from: 'Mat Whizzer <noreply@matwhizzer.com>', to: TO, ...(c.email ? { replyTo: c.email } : {}), subject,
    html: `<p><b>${esc(name ?? 'A coach')}</b>${c.email ? ` (${esc(c.email)})` : ''} · ${esc(school)}</p>${about ? `<p><b>About:</b> ${esc(about)}</p>` : ''}<p>${esc(text).replace(/\n/g, '<br>')}</p><p style="color:#64748b;font-size:12px">Sent from the School Profile’s Help page. Reply to this email to answer them.</p>`,
    text: `${name ?? 'A coach'}${c.email ? ` (${c.email})` : ''} · ${school}\n${about ? `About: ${about}\n` : ''}\n${text}`,
  })
  if (mailErr) console.error('[coach help] Resend error:', mailErr)
  const { error } = await db.from('help_desk_tickets').insert({ description: `[School area] ${school}${about ? ` · ${about}` : ''}\n\n${text}`, is_urgent: false, submitted_by_email: who, submitted_by_name: name })
  if (mailErr && error) return NextResponse.json({ error: 'It couldn’t be sent. Email info@matwhizzer.com directly.' }, { status: 500 })
  return NextResponse.json({ ok: true })
}
