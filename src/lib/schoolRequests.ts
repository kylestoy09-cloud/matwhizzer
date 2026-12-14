// School change requests (Kyle 2026-12-11). What a coach can't change on their own comes to Mat Whizzer:
//   - look: a new logo or colors ("they can request to change and we will approve just to ensure it looks right")
//   - trophy_case / all_time_lineup / postseason_history: the coach confirms it, or disputes it and says what's wrong
//     ("they can confirm or dispute which we get an alert to resolve")
//   - schedule: an event another school's coach put on this school's schedule, confirmed or disputed (2026-12-11);
//     action 'change' = a tournament not in the coach's list, to add (proposed.tournament)
// Every new request (not a confirmation) emails Kyle; Admin Settings → School Requests lists them to approve or resolve.
import { Resend } from 'resend'
import type { SupabaseClient } from '@supabase/supabase-js'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, any, any>
export type RequestKind = 'look' | 'trophy_case' | 'all_time_lineup' | 'postseason_history' | 'schedule'
export const KIND_LABEL: Record<RequestKind, string> = { look: 'Logo and colors', trophy_case: 'Trophy case', all_time_lineup: 'All-time lineup', postseason_history: 'Postseason history', schedule: 'Schedule' }
export const LOOK_FIELDS = ['logo_url', 'color_primary', 'color_secondary', 'color_tertiary', 'header_background'] as const
export type ChangeRequest = {
  id: number; school_id: number; program: 'M' | 'F'; kind: RequestKind; action: 'change' | 'confirm' | 'dispute'
  proposed: Record<string, string> | null; note: string | null; status: 'open' | 'approved' | 'declined' | 'resolved'
  created_by_email: string | null; created_at: string; resolved_by: string | null; resolved_at: string | null; admin_note: string | null
  event_side?: 'boys' | 'girls' | null; event_id?: string | null   // kind 'schedule': the event another school's coach added
}

export const ALERT_TO = 'kyle.stoy09@gmail.com'
export const SITE = process.env.NEXT_PUBLIC_SITE_URL || 'https://matwhizzer.com'
export const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))

/** the alert: an email to Kyle with what the coach asked for (best effort; the request is saved either way) */
export async function alertRequest(db: Db, r: Pick<ChangeRequest, 'school_id' | 'program' | 'kind' | 'action' | 'note' | 'created_by_email' | 'proposed'>) {
  if (r.action === 'confirm' || !process.env.RESEND_API_KEY) return
  const { data: s } = await db.from('schools').select('display_name').eq('id', r.school_id).maybeSingle()
  const what = r.kind === 'schedule' && r.action === 'change' ? `asks us to add a tournament: ${r.proposed?.tournament ?? ''}`
    : r.kind === 'schedule' ? `disputes ${r.proposed?.event ?? 'an event'}${r.proposed?.date ? ` (${r.proposed.date})` : ''}`
    : r.action === 'dispute' ? `disputes the ${KIND_LABEL[r.kind].toLowerCase()}` : 'asks for a new logo / colors'
  const subject = `School request: ${s?.display_name ?? `School ${r.school_id}`} ${r.program === 'F' ? 'girls' : 'boys'} ${what}`
  try {
    await new Resend(process.env.RESEND_API_KEY).emails.send({
      from: 'Mat Whizzer <noreply@matwhizzer.com>', to: ALERT_TO, subject,
      html: `<p><b>${esc(subject)}</b></p>${r.note ? `<p>“${esc(r.note)}”</p>` : ''}<p>From ${esc(r.created_by_email ?? 'a coach')}</p><p><a href="${SITE}/admin/school-requests">Open the Approval Center</a></p>`,
    })
  } catch (e) { console.error('[school request alert]', e) }
}

/** an old-match-history upload (coach area → Import, 2026-12-11): an email to Kyle (best effort) */
export async function alertUpload(db: Db, u: { school_id: number; program: 'M' | 'F'; files: string[]; seasons: string | null; note: string | null; created_by_email: string | null }) {
  if (!process.env.RESEND_API_KEY) return
  const { data: s } = await db.from('schools').select('display_name').eq('id', u.school_id).maybeSingle()
  const subject = `History upload: ${s?.display_name ?? `School ${u.school_id}`} ${u.program === 'F' ? 'girls' : 'boys'} sent ${u.files.length} file${u.files.length === 1 ? '' : 's'}${u.seasons ? ` (${u.seasons})` : ''}`
  try {
    await new Resend(process.env.RESEND_API_KEY).emails.send({
      from: 'Mat Whizzer <noreply@matwhizzer.com>', to: ALERT_TO, subject,
      html: `<p><b>${esc(subject)}</b></p><ul>${u.files.map(f => `<li>${esc(f)}</li>`).join('')}</ul>${u.note ? `<p>“${esc(u.note)}”</p>` : ''}<p>From ${esc(u.created_by_email ?? 'a coach')}</p><p><a href="${SITE}/admin/school-requests">Open the Approval Center</a></p>`,
    })
  } catch (e) { console.error('[school upload alert]', e) }
}
