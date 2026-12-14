// Approval Center messages, server side: the saved words for each reply, and sending one (email + a pop-up on the site
// for people who have an account). Templates: src/lib/approvalTemplates.ts. Each send is logged (approval_center_message).
import { Resend } from 'resend'
import type { SupabaseClient } from '@supabase/supabase-js'
import { logAdmin } from '@/lib/adminLog'
import { linkify } from '@/lib/outreach'
import { APPROVAL_TEMPLATES, fillTemplate, templateDefault, type Recipient, type Template, type TemplateKey } from '@/lib/approvalTemplates'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, any, any>
const FROM = 'Mat Whizzer <noreply@matwhizzer.com>'
const SITE = process.env.NEXT_PUBLIC_SITE_URL || 'https://matwhizzer.com'
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
export const isTemplateKey = (k: unknown): k is TemplateKey => APPROVAL_TEMPLATES.some(t => t.key === k)

/** every reply, with the saved words where there are some */
export async function loadTemplates(db: Db): Promise<Template[]> {
  const { data } = await db.from('outreach_templates').select('key, subject, body').in('key', APPROVAL_TEMPLATES.map(t => t.key))
  const saved = new Map((data ?? []).map(r => [r.key as string, r]))
  return APPROVAL_TEMPLATES.map(t => { const s = saved.get(t.key); return s ? { ...t, subject: s.subject as string, body: s.body as string, saved: true } : { ...t, saved: false } })
}
export async function loadTemplate(db: Db, key: TemplateKey): Promise<Template> {
  const { data } = await db.from('outreach_templates').select('subject, body').eq('key', key).maybeSingle()
  const d = templateDefault(key)
  return data ? { ...d, subject: data.subject as string, body: data.body as string, saved: true } : { ...d, saved: false }
}
export async function saveTemplate(db: Db, key: TemplateKey, subject: string, body: string): Promise<string | null> {
  const { error } = await db.from('outreach_templates').upsert({ key, subject, body, updated_at: new Date().toISOString() }, { onConflict: 'key' })
  if (!error) return null
  return /key_check|violates check/.test(error.message) ? 'Run docs/migrations/20261214_approval_center_templates.sql first. Until then you can still edit the words in the box and send.' : error.message
}

/** one message to one person: an email, and a pop-up on the site when they have an account (popup) */
export async function sendApprovalMessage(db: Db, to: Recipient, words: { subject: string; body: string }, by: string | null, o: { key?: TemplateKey | null; popup?: boolean } = {}): Promise<{ ok: boolean; emailed: boolean; popup: boolean; error?: string }> {
  let email = to.email?.trim().toLowerCase() || null
  if (!email && to.user_id) email = (await db.auth.admin.getUserById(to.user_id)).data?.user?.email ?? null
  const subject = fillTemplate(words.subject, to).slice(0, 150), body = fillTemplate(words.body, to)
  const link = o.key ? templateDefault(o.key).link : undefined
  let popup = false
  if (to.user_id && o.popup !== false) {
    const pop = await db.from('user_messages').insert({ title: subject.slice(0, 120), body: body.slice(0, 2000), link_text: link?.text ?? null, link_href: link?.href ?? null, audience: 'picked', user_ids: [to.user_id], active: true, created_by: by ?? 'Mat Whizzer' }).select('id').single()
    popup = !pop.error
  }
  let emailed = false, err: string | undefined
  if (email) {
    const html = linkify(body).split(/\n{2,}/).map(par => `<p>${esc(par).replace(/\n/g, '<br>').replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>')}</p>`).join('')
    const button = link ? `<p><a href="${SITE}${link.href}" style="background:#1e293b;color:#fff;padding:10px 20px;border-radius:4px;text-decoration:none;display:inline-block;">${esc(link.text)}</a></p>` : ''
    const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send({ from: FROM, to: email, subject, html: `${html}${button}`, text: body })
    if (error) { console.error('[approval center] Resend error:', error); err = 'The email could not be sent' } else emailed = true
  } else err = 'No email for this person'
  if (!emailed && !popup) return { ok: false, emailed, popup, error: err ?? 'Nothing could be sent' }
  await logAdmin(db, { admin_email: by, action: 'approval_center_message', entity_type: 'user', entity_id: to.user_id ?? null, details: { key: o.key ?? null, user_id: to.user_id ?? null, emailed, popup, school: to.school ?? null, team: to.team ?? null, subject } })
  return { ok: true, emailed, popup, error: err }
}
