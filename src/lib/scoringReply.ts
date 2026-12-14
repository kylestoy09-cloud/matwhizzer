// The reply a parent gets when scoring is turned on for them (Kyle 2026-12-14: "i need a way to send them a message
// i should be able to set up autoreplies on those"). One saved message (outreach_templates key 'scoring_on'; words
// edited on Admin → School Requests → Parent scoring). It goes two ways at once: an email (Resend) and a pop-up on the
// site the next time they are signed in (message center). Sent by hand from that page, or by itself when scoring is
// turned on (auto_send) — by Mat Whizzer or by the program's head coach.
// {name} {school} {team} are filled in. Each send is logged (parent_scoring_message), which is how the page knows who got it.
import { Resend } from 'resend'
import type { SupabaseClient } from '@supabase/supabase-js'
import { logAdmin } from '@/lib/adminLog'
import { linkify } from '@/lib/outreach'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, any, any>
export type ScoringReply = { subject: string; body: string; auto: boolean; saved: boolean; needsMigration?: boolean }
const FROM = 'Mat Whizzer <noreply@matwhizzer.com>'
const SITE = process.env.NEXT_PUBLIC_SITE_URL || 'https://matwhizzer.com'
export const SCORING_REPLY_DEFAULT = {
  subject: 'You can now live score for {school} {team}',
  body: `Hi {name},

You're approved to live score {school} {team} wrestling on Mat Whizzer.

Sign in at matwhizzer.com and open Live scoring (matwhizzer.com/score) to score a dual from the mat. What you score shows on the site as it happens.

Questions or trouble? Reply through the Feedback page on the site.

Thanks for helping,
Mat Whizzer`,
}

export async function loadScoringReply(db: Db): Promise<ScoringReply> {
  const full = await db.from('outreach_templates').select('subject, body, auto_send').eq('key', 'scoring_on').maybeSingle()
  if (!full.error) return full.data ? { subject: full.data.subject, body: full.data.body, auto: !!full.data.auto_send, saved: true } : { ...SCORING_REPLY_DEFAULT, auto: false, saved: false }
  return { ...SCORING_REPLY_DEFAULT, auto: false, saved: false, needsMigration: true }
}

export async function saveScoringReply(db: Db, t: { subject: string; body: string; auto: boolean }): Promise<string | null> {
  const { error } = await db.from('outreach_templates').upsert({ key: 'scoring_on', subject: t.subject, body: t.body, auto_send: t.auto, updated_at: new Date().toISOString() }, { onConflict: 'key' })
  if (!error) return null
  return /auto_send|key_check|updated_at/.test(error.message) ? 'Run docs/migrations/20261214_scoring_auto_reply.sql first' : error.message
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const fill = (t: string, f: { name: string; school: string; team: string }) => t.replace(/\{name\}/g, f.name).replace(/\{school\}/g, f.school).replace(/\{team\}/g, f.team)

/** sends the reply to one parent: email + site pop-up. `words` overrides the saved message (a one-off note) */
export async function sendScoringReply(db: Db, p: { user_id: string; school_id: number; program: 'M' | 'F' }, by: string | null, how: 'auto' | 'hand', words?: { subject: string; body: string }): Promise<{ ok: boolean; emailed: boolean; error?: string }> {
  const t = words ?? await loadScoringReply(db)
  const [{ data: au }, { data: u }, { data: s }, { data: sn }] = await Promise.all([
    db.auth.admin.getUserById(p.user_id),
    db.from('users').select('username').eq('id', p.user_id).maybeSingle(),
    db.from('schools').select('display_name').eq('id', p.school_id).maybeSingle(),
    db.from('school_season_names').select('display_name, season_id').eq('school_id', p.school_id).eq('gender', p.program).order('season_id', { ascending: false }).limit(1),
  ])
  const email = au?.user?.email ?? null
  const f = { name: (u?.username as string | null) || 'there', school: (sn?.[0]?.display_name as string | undefined) ?? (s?.display_name as string | undefined) ?? 'your school', team: p.program === 'F' ? 'girls' : 'boys' }
  const subject = fill(t.subject, f).slice(0, 120), body = fill(t.body, f)
  // the pop-up, for this one account
  const pop = await db.from('user_messages').insert({ title: subject, body: body.slice(0, 2000), link_text: 'Open live scoring', link_href: '/score', audience: 'picked', user_ids: [p.user_id], active: true, created_by: by ?? 'Mat Whizzer' }).select('id').single()
  let emailed = false, mailErr: string | undefined
  if (email) {
    const html = linkify(body).split(/\n{2,}/).map(par => `<p>${esc(par).replace(/\n/g, '<br>').replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>')}</p>`).join('')
    const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send({ from: FROM, to: email, subject, html: `${html}<p><a href="${SITE}/score" style="background:#1e293b;color:#fff;padding:10px 20px;border-radius:4px;text-decoration:none;display:inline-block;">Open live scoring</a></p>`, text: linkify(body) })
    if (error) { console.error('[scoring reply] Resend error:', error); mailErr = 'The email could not be sent' } else emailed = true
  } else mailErr = 'No email on the account'
  if (pop.error && !emailed) return { ok: false, emailed, error: mailErr ?? pop.error.message }
  await logAdmin(db, { admin_email: by, action: 'parent_scoring_message', entity_type: 'school', entity_id: String(p.school_id), details: { user_id: p.user_id, program: p.program, how, emailed, popup: !pop.error } })
  return { ok: true, emailed, error: mailErr }
}

/** the automatic send, when the saved message is switched to go out by itself; never throws (turning scoring on must not fail on it) */
export async function autoScoringReply(db: Db, p: { user_id: string; school_id: number; program: 'M' | 'F' }, by: string | null) {
  try { if ((await loadScoringReply(db)).auto) await sendScoringReply(db, p, by, 'auto') } catch (e) { console.error('[scoring reply] auto send failed', e) }
}
