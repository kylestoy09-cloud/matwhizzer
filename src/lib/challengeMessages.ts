// Daily Challenge prize messages, server side (Kyle 2026-12-14): the saved words for the first-place message, the
// random-winner message and the message on the prize form. Starting words: CHALLENGE_MESSAGES in src/lib/challenge.ts;
// saved in outreach_templates (keys challenge_first / challenge_random / challenge_form).
import type { SupabaseClient } from '@supabase/supabase-js'
import { CHALLENGE_MESSAGES, type ChallengeMessageKey } from '@/lib/challenge'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, any, any>
export type ChallengeMessages = Record<ChallengeMessageKey, { subject: string; body: string; saved: boolean }>
const KEY: Record<ChallengeMessageKey, string> = { first: 'challenge_first', random: 'challenge_random', form: 'challenge_form' }

export async function loadChallengeMessages(db: Db): Promise<ChallengeMessages> {
  const { data } = await db.from('outreach_templates').select('key, subject, body').in('key', Object.values(KEY))
  const saved = new Map((data ?? []).map(r => [r.key as string, r]))
  const one = (k: ChallengeMessageKey) => { const s = saved.get(KEY[k]); return s ? { subject: s.subject as string, body: s.body as string, saved: true } : { ...CHALLENGE_MESSAGES[k], saved: false } }
  return { first: one('first'), random: one('random'), form: one('form') }
}
export async function saveChallengeMessage(db: Db, k: ChallengeMessageKey, subject: string, body: string): Promise<string | null> {
  const { error } = await db.from('outreach_templates').upsert({ key: KEY[k], subject, body, updated_at: new Date().toISOString() }, { onConflict: 'key' })
  if (!error) return null
  return /key_check|violates check/.test(error.message) ? 'Run docs/migrations/20261214_challenge_messages.sql first.' : error.message
}
