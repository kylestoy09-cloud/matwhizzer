// Message center (Kyle 2026-12-11, User Profiles → Messages): "an internal message center to send messages to users
// that pop up automatically when they sign in". A message goes to everyone, one user level (admin / school / user) or
// picked accounts; it pops up on the site for each of them until they close it (user_message_reads).
//
// NOT LIVE YET: until Kyle turns it on, only admin accounts get the pop-up (so a message can be tried on yourself).
// Going live = MESSAGES_LIVE true.
export const MESSAGES_LIVE = false

// the admin's audiences; a coach sends to its school's 'followers' or approved 'team' (Coaches Corner)
export type Audience = 'all' | 'admin' | 'school' | 'user' | 'picked'
export type CoachAudience = 'followers' | 'team'
export const AUDIENCE_LABEL: Record<Audience, string> = {
  all: 'Everyone signed up', admin: 'Admins', school: 'Schools', user: 'Users', picked: 'Picked people',
}
export const ANY_AUDIENCE_LABEL: Record<Audience | CoachAudience, string> = { ...AUDIENCE_LABEL, followers: 'A school’s followers', team: 'A school’s approved fans' }
export type UserMessage = {
  id: number; title: string; body: string; link_text: string | null; link_href: string | null
  audience: Audience | CoachAudience; user_ids: string[]; school_id?: number | null; program?: string | null; active: boolean; starts_on: string | null; ends_on: string | null
  created_by: string | null; created_at: string
}

/** the account's level as a message audience: 'fan' and no role are users */
export const levelOf = (role: string | null | undefined): 'admin' | 'school' | 'user' =>
  role === 'admin' ? 'admin' : role === 'school' ? 'school' : 'user'

export const easternDay = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' })

/** who the account is to a school: the schools it follows, and the programs whose coach approved it ("school:program") */
export type Ties = { follows: Set<number>; team: Set<string> }

/** whether a message is for this account today */
export function messageFor(m: UserMessage, userId: string, level: 'admin' | 'school' | 'user', ties: Ties, today = easternDay()): boolean {
  if (!m.active) return false
  if (m.starts_on && today < m.starts_on) return false
  if (m.ends_on && today > m.ends_on) return false
  if (m.audience === 'all') return true
  if (m.audience === 'picked') return m.user_ids.includes(userId)
  if (m.audience === 'followers') return m.school_id != null && ties.follows.has(m.school_id)
  if (m.audience === 'team') return m.school_id != null && ties.team.has(`${m.school_id}:${m.program}`)
  return m.audience === level
}

/** a link the pop-up may follow: a site page (/h2h) or a web address */
export function cleanLink(v: unknown): string | null | undefined {
  const s = String(v ?? '').trim()
  if (!s) return null
  if (/^\/(?!\/)/.test(s)) return s
  if (/^https?:\/\/[^\s]+$/i.test(s)) return s
  return undefined
}
