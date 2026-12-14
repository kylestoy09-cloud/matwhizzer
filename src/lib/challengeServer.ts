// Server side of the Daily Challenge game and polls: who's playing, and winner emails.
// Real game: the signed-in user (any account; fans have accounts). Sandbox (admin test page): an admin
// playing as a named test player on a chosen date, against the sandbox questions — never emailed.
import { Resend } from 'resend'
import { createSupabaseServer } from '@/lib/supabase/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { isAdminUser } from '@/lib/auth/isAdminUser'
import { easternDate, weekName, playerNames, type Db } from '@/lib/challenge'
import { loadChallengeMessages } from '@/lib/challengeMessages'

const SITE = process.env.NEXT_PUBLIC_SITE_URL || 'https://matwhizzer.com'

export type Ctx = { db: Db; sandbox: boolean; today: string; player: string; userId: string | null }

/** null = not signed in (or, for the sandbox, not an admin). */
export async function challengeContext(opts: { sandbox?: unknown; asOf?: unknown; player?: unknown }): Promise<Ctx | null> {
  const sb = await createSupabaseServer()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) return null
  const db = createSupabaseAdmin() as unknown as Db
  if (opts.sandbox === true || opts.sandbox === '1') {
    if (!(await isAdminUser(user.id))) return null
    const asOf = typeof opts.asOf === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(opts.asOf) ? opts.asOf : easternDate()
    const name = (typeof opts.player === 'string' && opts.player.trim()) || 'Tester'
    return { db, sandbox: true, today: asOf, player: `sandbox:${name.slice(0, 40)}`, userId: null }
  }
  return { db, sandbox: false, today: easternDate(), player: user.id, userId: user.id }
}

/** Email a new winner (real game). Records when it went out, or why it didn't. */
export async function notifyWinner(db: Db, claim: { id: number; user_id: string | null; kind: 'top' | 'random'; week_start: string }) {
  let error: string | null = null
  try {
    if (!claim.user_id) throw new Error('no account')
    const { data } = await db.auth.admin.getUserById(claim.user_id)
    const email = data?.user?.email
    if (!email) throw new Error('no email on the account')
    // the saved first-place / random-winner message (Daily Challenge → Leaderboard → Prize form & messages), also
    // kept on the prize so it shows above the form when they sign in
    const admin = createSupabaseAdmin()
    const t = (await loadChallengeMessages(admin))[claim.kind === 'top' ? 'first' : 'random']
    const name = (await playerNames(db, [claim.user_id])).get(claim.user_id) ?? 'there'
    const fill = (x: string) => x.replace(/\{name\}/g, name).replace(/\{week\}/g, weekName(claim.week_start))
    const title = fill(t.subject).slice(0, 150), text = fill(t.body).slice(0, 4000)
    await admin.from('daily_challenge_claims').update({ message_title: title, message_body: text }).eq('id', claim.id)
    const esc = (x: string) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    const r = await new Resend(process.env.RESEND_API_KEY).emails.send({
      from: 'Mat Whizzer <noreply@matwhizzer.com>', to: email, subject: title, text,
      html: `${text.split(/\n{2,}/).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('')}<p><a href="${SITE}/challenge/claim" style="background:#d4192a;color:#fff;padding:10px 20px;border-radius:4px;text-decoration:none;display:inline-block;">Sign in to claim your prize</a></p>`,
    })
    if (r.error) throw new Error(r.error.message)
  } catch (e) { error = (e as Error).message }
  await db.from('daily_challenge_claims').update(error ? { notify_error: error } : { notified_at: new Date().toISOString(), notify_error: null }).eq('id', claim.id)
}
