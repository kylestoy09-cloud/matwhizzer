// The coach invite email (Kyle 2026-12-11: "i need to be able to control that messaging"): Admin → User Profiles →
// Schools → "+ Invite a coach" sends this. Subject + body live in outreach_templates key 'invite' (edited on that page);
// {school} and {team} are filled in. The Set Your Password button and the 24-hour note go under it by themselves
// (src/lib/authEmail.ts). Until one is saved, the default below is used.
import type { createSupabaseAdmin } from '@/lib/supabase/service'
import { linkify } from '@/lib/outreach'

export type InviteTemplate = { subject: string; body: string }
export const INVITE_DEFAULT: InviteTemplate = {
  subject: 'Your Mat Whizzer coach account for {school} {team} wrestling',
  body: `You've been set up with a Mat Whizzer coach account for {school} {team} wrestling.

Set your password with the button below and you'll land in your School Profile, where you run your roster, schedule, results and Message from the Coach.

Kyle Stoy
Mat Whizzer`,
}

export async function loadInviteTemplate(db: ReturnType<typeof createSupabaseAdmin>): Promise<InviteTemplate> {
  const { data } = await db.from('outreach_templates').select('subject, body').eq('key', 'invite').maybeSingle()
  return data ? { subject: data.subject as string, body: data.body as string } : INVITE_DEFAULT
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
/** the subject and the email's HTML (paragraphs from blank lines) for one invite */
export function fillInvite(t: InviteTemplate, f: { school: string; team: string }) {
  const fill = (s: string) => s.replace(/\{school\}/g, f.school).replace(/\{team\}/g, f.team)
  // websites become links (Kyle 2026-12-11: "hyperlink the websites")
  const links = (h: string) => linkify(h).replace(/https?:\/\/[^\s<)]+[^\s<).,;:!?]/g, u => `<a href="${u}">${u.replace(/^https:\/\//, '')}</a>`)
  const html = fill(t.body).trim().split(/\n\s*\n/).map(p => `<p>${links(esc(p)).replace(/\n/g, '<br>')}</p>`).join('\n')
  return { subject: fill(t.subject), html }
}
