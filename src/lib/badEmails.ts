// Bad contact emails (Kyle 2026-12-11: "let me mark an email as bad ... anytime someone is adding emails, if they come
// across that one for that person, reject it"). Marked on School Contacts → To do → Completed; every place a contact email
// is saved (School Contacts, the school directories, the school profile, microcheck) asks badEmailError first.
// docs/migrations/20261211_bad_contact_emails.sql
import type { SupabaseClient } from '@supabase/supabase-js'

export const BAD_EMAIL_MSG = 'That email was marked bad for this school (it bounced or isn’t theirs). Find another one.'

/** the refusal for an email marked bad at this school; null when it's fine (or before the migration) */
export async function badEmailError(db: SupabaseClient, schoolId: number, email: unknown): Promise<string | null> {
  const e = String(email ?? '').trim().toLowerCase()
  if (!e || !Number.isInteger(schoolId)) return null
  const { data, error } = await db.from('bad_contact_emails').select('id').eq('school_id', schoolId).eq('email', e).limit(1)
  return !error && data?.length ? BAD_EMAIL_MSG : null
}
