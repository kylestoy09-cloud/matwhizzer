// Mail in: the webhook Resend calls when an email reaches the site's receiving address (Kyle 2026-12-12: Track result
// emails sent to info@matwhizzer.com are forwarded here by a Zoho filter). Not behind the admin gate: the caller is
// Resend, proven by the webhook's signature (RESEND_WEBHOOK_SECRET). Every email is kept in emailed_results
// (docs/migrations/20261212_emailed_results.sql); one that reads as a Track dual is marked so and summarised. Nothing
// is imported here by hand: the Dual Result Import lists what came in. One exception (Kyle 2026-12-16): a boys dual that
// matches exactly — both schools, every wrestler, the score — goes in on arrival (src/lib/autoImportEmail.ts).
import { NextRequest, NextResponse } from 'next/server'
import { Resend } from 'resend'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { emailedFields, sameResult } from '@/lib/parseTrackEmail'
import { checkParentDual } from '@/lib/parentDualCheck'
import { tryAutoImport } from '@/lib/autoImportEmail'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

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
  const { meet: m, gender, row } = emailedFields(body)
  const db0 = createSupabaseAdmin()
  // One dual can be emailed more than once (2026-12-15: Shawnee at Cherry Hill West came three times, the third with
  // corrected bouts). The same result again is kept but put away. A changed result stays new and the earlier,
  // still-open copies are put away, so only the latest version is listed.
  let repeat = false
  const stale: string[] = []
  if (m && row.track_dual_id) {
    const { data: prior } = await db0.from('emailed_results').select('email_id, body, status').eq('track_dual_id', row.track_dual_id).neq('email_id', id).limit(20)
    for (const p of prior ?? []) {
      if (sameResult(emailedFields(String(p.body)).meet, m)) { if (p.status !== 'dismissed') repeat = true }
      else if (p.status === 'new') stale.push(p.email_id as string)
    }
  }
  const { data: saved, error: e } = await db0.from('emailed_results').upsert({
    email_id: id, from_addr: mail.from ?? event.data?.from ?? null, subject: mail.subject ?? event.data?.subject ?? null, body: body || '(no text)', ...row,
    ...(repeat ? { status: 'dismissed', handled_by: 'repeat of an earlier email', handled_at: new Date().toISOString() } : {}),
  }, { onConflict: 'email_id', ignoreDuplicates: true }).select('id')
  if (e) return NextResponse.json({ error: e.message }, { status: 500 })
  const first = (saved ?? []).length > 0   // not a webhook sent twice
  if (!repeat && stale.length) await db0.from('emailed_results').update({ status: 'dismissed', handled_by: 'replaced by a newer email', handled_at: new Date().toISOString() }).in('email_id', stale)
  // a dual a parent scored: checked against this result at once; what differs is posted from the email and listed for
  // review (src/lib/parentDualCheck.ts). The email is then handled. Never fails the webhook.
  let handled = false
  if (m && !repeat) {
    try {
      const db = createSupabaseAdmin()
      for (const g of gender ? [gender] as const : ['M', 'F'] as const) {
        const c = await checkParentDual(db, g, 'email', m)
        if (c.checked) { await db.from('emailed_results').update({ status: 'done', handled_by: `parent dual check (${c.result})`, handled_at: new Date().toISOString() }).eq('email_id', id); handled = true; break }
      }
    } catch (err) { console.error('[track-email] parent dual check failed', err) }
  }
  // a boys dual that matches exactly goes in now; anything else waits in the list. Never fails the webhook.
  let auto: string | null = null
  if (m && !repeat && !handled && first && gender === 'M') {
    try { const r = await tryAutoImport(db0, { email_id: id, body }); auto = r.imported ? 'imported' : r.reasons[0] ?? 'not imported' }
    catch (err) { console.error('[track-email] auto import failed', err); auto = 'error' }
  }
  return NextResponse.json({ ok: true, kind: m ? 'dual' : 'other', auto })
}
