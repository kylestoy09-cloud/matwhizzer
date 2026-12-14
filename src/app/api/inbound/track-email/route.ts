// Mail in: the webhook Resend calls when an email reaches the site's receiving address (Kyle 2026-12-12: Track result
// emails sent to info@matwhizzer.com are forwarded here by a Zoho filter). Not behind the admin gate: the caller is
// Resend, proven by the webhook's signature (RESEND_WEBHOOK_SECRET). Every email is kept in emailed_results
// (docs/migrations/20261212_emailed_results.sql); one that reads as a Track dual is marked so and summarised. Nothing
// is imported here: the Dual Result Import lists what came in.
import { NextRequest, NextResponse } from 'next/server'
import { Resend } from 'resend'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { parseTrackEmail, trackDualId } from '@/lib/parseTrackEmail'
import { checkParentDual } from '@/lib/parentDualCheck'

export const dynamic = 'force-dynamic'

const GIRLS_ONLY = new Set([100, 107, 114, 145, 152, 185, 235]), BOYS_ONLY = new Set([106, 113, 144, 150, 157, 175, 190, 215, 285])
const plain = (html: string) => html
  .replace(/<(style|script)[\s\S]*?<\/\1>/gi, '')
  .replace(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href, t) => (String(t).includes(href) ? t : `${t} (${href})`))
  .replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, '\n').replace(/<[^>]+>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"')
  .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()

export async function POST(req: NextRequest) {
  const secret = process.env.RESEND_WEBHOOK_SECRET, key = process.env.RESEND_API_KEY
  if (!secret || !key) return NextResponse.json({ error: 'not set up' }, { status: 503 })
  const payload = await req.text()
  const resend = new Resend(key)
  let event: { type?: string; data?: { email_id?: string; from?: string; subject?: string } }
  try {
    event = resend.webhooks.verify({ payload, webhookSecret: secret, headers: { id: req.headers.get('svix-id') ?? '', timestamp: req.headers.get('svix-timestamp') ?? '', signature: req.headers.get('svix-signature') ?? '' } }) as typeof event
  } catch { return NextResponse.json({ error: 'bad signature' }, { status: 401 }) }
  const id = event.data?.email_id
  if (event.type !== 'email.received' || !id) return NextResponse.json({ ok: true, skipped: true })

  const { data: mail, error } = await resend.emails.receiving.get(id)
  if (error || !mail) return NextResponse.json({ error: error?.message ?? 'email not found' }, { status: 502 })   // Resend sends it again
  const body = (mail.text?.trim() || (mail.html ? plain(mail.html) : '')).slice(0, 200_000)
  const meets = parseTrackEmail(body), m = meets[0]
  const ws = (m?.matches ?? []).map(x => x.listedWeight ?? x.weightClass)
  const gender = ws.some(w => GIRLS_ONLY.has(w)) ? 'F' : ws.some(w => BOYS_ONLY.has(w)) ? 'M' : null
  const [mm, dd, yy] = (m?.date ?? '').split('/')
  const { error: e } = await createSupabaseAdmin().from('emailed_results').upsert({
    email_id: id, from_addr: mail.from ?? event.data?.from ?? null, subject: mail.subject ?? event.data?.subject ?? null, body: body || '(no text)',
    kind: m ? 'dual' : 'other', gender: m ? gender : null, track_dual_id: m ? trackDualId(body) : null,
    meet_date: m && yy ? `${yy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}` : null,
    team1: m?.team1Name ?? null, team2: m?.team2Name ?? null, team1_score: m?.team1Score ?? null, team2_score: m?.team2Score ?? null, bouts: m?.matches.length ?? null,
  }, { onConflict: 'email_id', ignoreDuplicates: true })
  if (e) return NextResponse.json({ error: e.message }, { status: 500 })
  // a dual a parent scored: checked against this result at once; what differs is posted from the email and listed for
  // review (src/lib/parentDualCheck.ts). The email is then handled. Never fails the webhook.
  if (m) {
    try {
      const db = createSupabaseAdmin()
      for (const g of gender ? [gender] as const : ['M', 'F'] as const) {
        const c = await checkParentDual(db, g, 'email', m)
        if (c.checked) { await db.from('emailed_results').update({ status: 'done', handled_by: `parent dual check (${c.result})`, handled_at: new Date().toISOString() }).eq('email_id', id); break }
      }
    } catch (err) { console.error('[track-email] parent dual check failed', err) }
  }
  return NextResponse.json({ ok: true, kind: m ? 'dual' : 'other' })
}
