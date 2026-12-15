// Approval Center messages, server side: the saved words for each reply, and sending one (email + a pop-up on the site
// for people who have an account). Templates: src/lib/approvalTemplates.ts. Each send is logged (approval_center_message).
import { Resend } from 'resend'
import type { SupabaseClient } from '@supabase/supabase-js'
import { logAdmin } from '@/lib/adminLog'
import { linkify } from '@/lib/outreach'
import { APPROVAL_TEMPLATES, buttonAfter, fillTemplate, isCustomKey, templateDefault, type ApprovalTab, type CustomKey, type Recipient, type Template, type TemplateKey } from '@/lib/approvalTemplates'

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
  const built = APPROVAL_TEMPLATES.map(t => { const s = saved.get(t.key); return s ? { ...t, subject: s.subject as string, body: s.body as string, saved: true } : { ...t, saved: false } })
  return [...built, ...(await loadCustom(db))]
}
/** the templates added by hand, oldest first (none until docs/migrations/20261215_outreach_templates_label.sql is run) */
async function loadCustom(db: Db): Promise<Template[]> {
  const { data, error } = await db.from('outreach_templates').select('key, label, subject, body, updated_at').like('key', 'custom:%').order('updated_at')
  if (error) return []
  return (data ?? []).filter(r => isCustomKey(r.key)).map(r => ({ key: r.key as CustomKey, custom: true, tab: (r.key as string).split(':')[1] as ApprovalTab, label: (r.label as string | null) || 'Template', subject: r.subject as string, body: r.body as string, saved: true }))
}
const NEEDS_LABEL = 'Run docs/migrations/20261215_outreach_templates_label.sql first. Until then you can still write the message in the box and send.'
/** adds a template (key null) or changes one: its name and words */
export async function saveCustomTemplate(db: Db, key: CustomKey | null, tab: ApprovalTab, label: string, subject: string, body: string): Promise<{ key?: CustomKey; error?: string }> {
  const k = key ?? (`custom:${tab}:${Math.random().toString(36).slice(2, 12).padEnd(8, '0')}` as CustomKey)
  const row = { key: k, label, subject, body, updated_at: new Date().toISOString() }
  const { error } = key ? await db.from('outreach_templates').update({ label, subject, body }).eq('key', k) : await db.from('outreach_templates').insert(row)
  if (error) return { error: /label/.test(error.message) ? NEEDS_LABEL : error.message }
  return { key: k }
}
export async function deleteCustomTemplate(db: Db, key: CustomKey): Promise<string | null> {
  const { error } = await db.from('outreach_templates').delete().eq('key', key)
  return error?.message ?? null
}
export async function loadTemplate(db: Db, key: TemplateKey): Promise<Template> {
  const { data } = await db.from('outreach_templates').select('subject, body').eq('key', key).maybeSingle()
  const d = templateDefault(key)
  return data ? { ...d, subject: data.subject as string, body: data.body as string, saved: true } : { ...d, saved: false }
}
export async function saveTemplate(db: Db, key: TemplateKey, subject: string, body: string): Promise<string | null> {
  const { error } = await db.from('outreach_templates').upsert({ key, subject, body, updated_at: new Date().toISOString() }, { onConflict: 'key' })
  if (!error) return null
  return /key_check|violates check/.test(error.message) ? 'Run docs/migrations/20261214_outreach_templates_any_key.sql first. Until then you can still edit the words in the box and send.' : error.message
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
    // the button goes right under the paragraph that shares its link (Kyle 2026-12-14: "i like the button not the
    // placement"); with no such paragraph, at the end
    const button = link ? `<p><a href="${SITE}${link.href}" style="background:#1e293b;color:#fff;padding:10px 20px;border-radius:4px;text-decoration:none;display:inline-block;">${esc(link.text)}</a></p>` : ''
    const pars = linkify(body).split(/\n{2,}/)
    const at = link ? buttonAfter(pars, link.href) : -1
    const html = pars.map((par, n) => `<p>${esc(par).replace(/\n/g, '<br>').replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>')}</p>${n === at ? button : ''}`).join('') + (at < 0 ? button : '')
    const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send({ from: FROM, to: email, subject, html, text: body })
    if (error) { console.error('[approval center] Resend error:', error); err = 'The email could not be sent' } else emailed = true
  } else err = 'No email for this person'
  if (!emailed && !popup) return { ok: false, emailed, popup, error: err ?? 'Nothing could be sent' }
  await logAdmin(db, { admin_email: by, action: 'approval_center_message', entity_type: 'user', entity_id: to.user_id ?? null, details: { key: o.key ?? null, user_id: to.user_id ?? null, emailed, popup, school: to.school ?? null, team: to.team ?? null, subject } })
  return { ok: true, emailed, popup, error: err }
}

/** An account was just given school access (Kyle 2026-12-14).
 *  - Every account: marked so the next time it signs in, the site tells it and shows where the School Access Panel is
 *    in the menu (user_metadata.school_access_welcome; src/components/site/SchoolAccessWelcome.tsx).
 *  - existing = the account was already there (no set-your-password email): it also gets the automatic email saying
 *    its account now has school access. Both wordings: Approval Center -> School Access. Never throws. */
export async function schoolAccessGranted(db: Db, to: { user_id: string; name?: string | null; school: string; programs: ('M' | 'F')[] }, by: string | null, existing: boolean) {
  try {
    const { data: au } = await db.auth.admin.getUserById(to.user_id)
    if (au?.user) await db.auth.admin.updateUserById(to.user_id, { user_metadata: { ...(au.user.user_metadata ?? {}), school_access_welcome: true } })
    if (!existing) return { ok: true, emailed: false, popup: true }
    const name = to.name?.trim() || ((await db.from('users').select('username').eq('id', to.user_id).maybeSingle()).data?.username as string | null) || null
    const team = [...new Set(to.programs)].sort().reverse().map(p => (p === 'F' ? 'girls' : 'boys')).join(' and ')
    const t = await loadTemplate(db, 'access_existing')
    return await sendApprovalMessage(db, { user_id: to.user_id, name, school: to.school, team }, { subject: t.subject, body: t.body }, by, { key: 'access_existing', popup: false })
  } catch (e) { console.error('[school access] welcome / email failed', e); return { ok: false, emailed: false, popup: false, error: 'The email could not be sent' } }
}
