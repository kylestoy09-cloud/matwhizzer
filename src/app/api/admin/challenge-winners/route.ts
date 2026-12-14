// Daily Challenge winners (admin): each decided week's two winners and their prize claims (shirt size,
// mailing address), and marking a prize mailed. ?sandbox=1 for the sandbox's.
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { Resend } from 'resend'
import { playerNames, finalizeWeeks, easternDate, standings, weekStart, weekName, type Db } from '@/lib/challenge'
import { logAdmin } from '@/lib/adminLog'
import { notifyWinner } from '@/lib/challengeServer'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  if (!(await getAdminUser())) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const sandbox = req.nextUrl.searchParams.get('sandbox') === '1'
  const db = createSupabaseAdmin()
  const [{ data: weeks }, { data: claims }] = await Promise.all([
    db.from('daily_challenge_weeks').select('*').eq('sandbox', sandbox).order('week_start', { ascending: false }),
    db.from('daily_challenge_claims').select('*').eq('sandbox', sandbox).order('week_start', { ascending: false }),
  ])
  const ids = [...new Set((claims ?? []).map(c => c.user_id).filter(Boolean))] as string[]
  const names = await playerNames(db as unknown as Db, ids)
  const emails = new Map<string, string>()
  for (const id of ids) { const { data } = await db.auth.admin.getUserById(id); if (data?.user?.email) emails.set(id, data.user.email) }
  return NextResponse.json({
    weeks: weeks ?? [],
    claims: (claims ?? []).map(c => ({ ...c, name: c.player.startsWith('sandbox:') ? c.player.slice(8) : names.get(c.user_id) ?? 'Player', email: c.user_id ? emails.get(c.user_id) ?? null : null })),
  })
}

// POST { action: 'pick' } — pick the winners of every finished week not yet decided (Kyle 2026-12-07: pushed by hand on
// Monday mornings): the top player (most correct, least time) and one random player who played that week; each gets the
// "You won" notice on the site and an email. A week is decided once.
export async function POST(req: NextRequest) {
  if (!(await getAdminUser())) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const b = await req.json().catch(() => null)
  if (b?.action === 'notify_first') return notifyFirst(b)
  if (b?.action !== 'pick') return NextResponse.json({ error: 'action must be pick' }, { status: 400 })
  const sandbox = b.sandbox === true
  const db = createSupabaseAdmin() as unknown as Db
  // the sandbox picks as of its own date (asOf), the real game as of today
  const asOf = sandbox && /^\d{4}-\d{2}-\d{2}$/.test(String(b.asOf ?? '')) ? String(b.asOf) : easternDate()
  const weeks = await finalizeWeeks(db, sandbox, asOf, c => notifyWinner(db, c))
  return NextResponse.json({ ok: true, decided: weeks })
}

const SITE = process.env.NEXT_PUBLIC_SITE_URL || 'https://matwhizzer.com'
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// POST { action: 'notify_first', week, subject, body } (Kyle 2026-12-14: "a button for first place - so i can send a
// message via the internal message pop up just to that user - we also will send an email"). The week's first-place
// player gets the prize (a claim, made here if the week hasn't been picked), the words as an email, and the same words
// in the pop-up with the prize form the next time they sign in. {name} and {week} are filled in. Real game only.
async function notifyFirst(b: { week?: string; subject?: string; body?: string }) {
  const me = await getAdminUser()
  const week = /^\d{4}-\d{2}-\d{2}$/.test(String(b.week ?? '')) ? weekStart(String(b.week)) : null
  const subject = String(b.subject ?? '').trim(), body = String(b.body ?? '').trim()
  if (!week || !subject || !body) return NextResponse.json({ error: 'A week, a subject and a message' }, { status: 400 })
  if (week >= weekStart(easternDate())) return NextResponse.json({ error: 'That week isn’t over yet: first place can still change.' }, { status: 400 })
  const admin = createSupabaseAdmin(), db = admin as unknown as Db
  const top = (await standings(db, false, week)).find(x => x.correct > 0)
  if (!top) return NextResponse.json({ error: 'Nobody answered right that week.' }, { status: 400 })
  const { data: have } = await admin.from('daily_challenge_claims').select('id, player').eq('sandbox', false).eq('week_start', week).eq('kind', 'top').maybeSingle()
  if (have && have.player !== top.player) return NextResponse.json({ error: 'That week’s winner was already picked, and it is a different player (first place had already won this season). See the Winners tab.' }, { status: 409 })
  if (!have) {
    // one win a season (July to June), as the weekly pick
    const y = Number(week.slice(0, 4)), from = Number(week.slice(5, 7)) >= 7 ? `${y}-07-01` : `${y - 1}-07-01`
    const { data: won } = await admin.from('daily_challenge_claims').select('week_start').eq('sandbox', false).eq('player', top.player).gte('week_start', from)
    if (won?.length) return NextResponse.json({ error: `${top.name} already won this season (${weekName(won[0].week_start as string)}): one win a season. Use Pick last week’s winners on the Winners tab to give it to the next player.` }, { status: 409 })
  }
  const fill = (t: string) => t.replace(/\{name\}/g, top.name).replace(/\{week\}/g, weekName(week))
  const title = fill(subject).slice(0, 150), text = fill(body).slice(0, 4000)
  let id = have?.id as number | undefined
  if (!id) {
    const ins = await admin.from('daily_challenge_claims').insert({ sandbox: false, week_start: week, kind: 'top', player: top.player, user_id: top.player }).select('id').single()
    if (ins.error) return NextResponse.json({ error: ins.error.message }, { status: 500 })
    id = ins.data.id as number
  }
  // the words for the pop-up (kept on the prize; needs 20261214_challenge_prize_receipt.sql)
  const saved = await admin.from('daily_challenge_claims').update({ message_title: title, message_body: text }).eq('id', id)
  const { data: au } = await admin.auth.admin.getUserById(top.player)
  const email = au?.user?.email
  let mailErr: string | null = email ? null : 'no email on the account'
  if (email) {
    const html = text.split(/\n{2,}/).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('')
    const r = await new Resend(process.env.RESEND_API_KEY).emails.send({ from: 'Mat Whizzer <noreply@matwhizzer.com>', to: email, subject: title, text,
      html: `${html}<p><a href="${SITE}/challenge/claim" style="background:#d4192a;color:#fff;padding:10px 20px;border-radius:4px;text-decoration:none;display:inline-block;">Sign in to claim your prize</a></p>` })
    if (r.error) mailErr = r.error.message
  }
  await admin.from('daily_challenge_claims').update(mailErr ? { notify_error: mailErr } : { notified_at: new Date().toISOString(), notify_error: null }).eq('id', id)
  await logAdmin(admin, { admin_email: me?.email ?? null, action: 'challenge_first_place_message', entity_type: 'daily_challenge_claim', entity_id: String(id), details: { week, user_id: top.player, emailed: !mailErr, popup_words: !saved.error } })
  return NextResponse.json({ ok: true, name: top.name, emailed: !mailErr, mailError: mailErr, popupWords: !saved.error })
}

export async function PATCH(req: NextRequest) {
  if (!(await getAdminUser())) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const b = await req.json().catch(() => null)
  if (!Number(b?.id)) return NextResponse.json({ error: 'id is required' }, { status: 400 })
  const { error } = await createSupabaseAdmin().from('daily_challenge_claims').update({ mailed_at: b.mailed ? new Date().toISOString() : null }).eq('id', Number(b.id))
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
