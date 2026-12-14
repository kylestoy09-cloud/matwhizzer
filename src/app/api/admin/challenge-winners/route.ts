// Daily Challenge winners (admin): each decided week's two winners and their prize claims (shirt size,
// mailing address), and marking a prize mailed. ?sandbox=1 for the sandbox's.
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { Resend } from 'resend'
import { playerNames, finalizeWeeks, easternDate, standings, weekStart, weekName, type Db } from '@/lib/challenge'
import { logAdmin } from '@/lib/adminLog'
import { loadChallengeMessages, saveChallengeMessage } from '@/lib/challengeMessages'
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
    messages: await loadChallengeMessages(db),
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
  if (b?.action === 'notify') return notify(b)
  if (b?.action !== 'pick') return NextResponse.json({ error: 'action must be pick' }, { status: 400 })
  const sandbox = b.sandbox === true
  // the real game's winners are chosen by hand from the leaderboard (Kyle 2026-12-14); only the sandbox still picks
  if (!sandbox) return NextResponse.json({ error: 'Winners are chosen by hand on the leaderboard' }, { status: 400 })
  const db = createSupabaseAdmin() as unknown as Db
  // the sandbox picks as of its own date (asOf), the real game as of today
  const asOf = sandbox && /^\d{4}-\d{2}-\d{2}$/.test(String(b.asOf ?? '')) ? String(b.asOf) : easternDate()
  const weeks = await finalizeWeeks(db, sandbox, asOf, c => notifyWinner(db, c))
  return NextResponse.json({ ok: true, decided: weeks })
}

const SITE = process.env.NEXT_PUBLIC_SITE_URL || 'https://matwhizzer.com'
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// POST { action: 'notify', kind: 'top' | 'random', week, player?, subject, body, force? } (Kyle 2026-12-14). The words go
// to the player as an email, and show above the prize form the next time they sign in; {name} and {week} are filled in.
//   top:    the week's first-place player (a finished week only).
//   random: ANY player who played that week ("i need to be able to send the random winner message to any participant").
// The prize (a claim) is made here if they don't have one. One win a season is warned about, not enforced (force).
async function notify(b: { kind?: string; week?: string; player?: string; subject?: string; body?: string; force?: boolean }) {
  const me = await getAdminUser()
  const kind = b.kind === 'random' ? 'random' : 'top'
  const week = /^\d{4}-\d{2}-\d{2}$/.test(String(b.week ?? '')) ? weekStart(String(b.week)) : null
  const subject = String(b.subject ?? '').trim(), body = String(b.body ?? '').trim()
  if (!week || !subject || !body) return NextResponse.json({ error: 'A week, a subject and a message' }, { status: 400 })
  if (kind === 'top' && week >= weekStart(easternDate())) return NextResponse.json({ error: 'That week isn’t over yet: first place can still change.' }, { status: 400 })
  const admin = createSupabaseAdmin(), db = admin as unknown as Db
  const table = await standings(db, false, week)
  const who = kind === 'top' ? table.find(x => x.correct > 0) : table.find(x => x.player === b.player)
  if (!who) return NextResponse.json({ error: kind === 'top' ? 'Nobody answered right that week.' : 'That player didn’t play that week.' }, { status: 400 })
  const { data: mine } = await admin.from('daily_challenge_claims').select('id, kind').eq('sandbox', false).eq('week_start', week).eq('player', who.player)
  let id = (mine ?? []).find(c => c.kind === kind)?.id as number | undefined
  if (!id && (mine ?? []).length) return NextResponse.json({ error: `${who.name} already has that week’s ${kind === 'top' ? 'random-winner' : 'first-place'} prize.` }, { status: 409 })
  if (!id && kind === 'top') {
    const { data: other } = await admin.from('daily_challenge_claims').select('id').eq('sandbox', false).eq('week_start', week).eq('kind', 'top').limit(1)
    if (other?.length) return NextResponse.json({ error: 'That week’s winner was already picked, and it is a different player. See the Winners tab.' }, { status: 409 })
  }
  if (!id && !b.force) {
    // one win a season (July to June): asked about, not refused
    const y = Number(week.slice(0, 4)), from = Number(week.slice(5, 7)) >= 7 ? `${y}-07-01` : `${y - 1}-07-01`
    const { data: won } = await admin.from('daily_challenge_claims').select('week_start').eq('sandbox', false).eq('player', who.player).gte('week_start', from)
    if (won?.length) return NextResponse.json({ ask: `${who.name} already won this season (${weekName(won[0].week_start as string)}). Send it anyway?` }, { status: 409 })
  }
  const fill = (t: string) => t.replace(/\{name\}/g, who.name).replace(/\{week\}/g, weekName(week))
  const title = fill(subject).slice(0, 150), text = fill(body).slice(0, 4000)
  if (!id) {
    const ins = await admin.from('daily_challenge_claims').insert({ sandbox: false, week_start: week, kind, player: who.player, user_id: who.player }).select('id').single()
    if (ins.error) return NextResponse.json({ error: /duplicate|unique/i.test(ins.error.message) ? `${who.name} was just sent that week’s prize message (a second click?). Reload the leaderboard.` : ins.error.message }, { status: 409 })
    id = ins.data.id as number
  }
  const saved = await admin.from('daily_challenge_claims').update({ message_title: title, message_body: text }).eq('id', id)
  const { data: au } = await admin.auth.admin.getUserById(who.player)
  const email = au?.user?.email
  let mailErr: string | null = email ? null : 'no email on the account'
  if (email) {
    const html = text.split(/\n{2,}/).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('')
    const r = await new Resend(process.env.RESEND_API_KEY).emails.send({ from: 'Mat Whizzer <noreply@matwhizzer.com>', to: email, subject: title, text,
      html: `${html}<p><a href="${SITE}/challenge/claim" style="background:#d4192a;color:#fff;padding:10px 20px;border-radius:4px;text-decoration:none;display:inline-block;">Sign in to claim your prize</a></p>` })
    if (r.error) mailErr = r.error.message
  }
  await admin.from('daily_challenge_claims').update(mailErr ? { notify_error: mailErr } : { notified_at: new Date().toISOString(), notify_error: null }).eq('id', id)
  await logAdmin(admin, { admin_email: me?.email ?? null, action: kind === 'top' ? 'challenge_first_place_message' : 'challenge_random_winner_message', entity_type: 'daily_challenge_claim', entity_id: String(id), details: { week, user_id: who.player, emailed: !mailErr, popup_words: !saved.error } })
  return NextResponse.json({ ok: true, name: who.name, emailed: !mailErr, mailError: mailErr, popupWords: !saved.error })
}

// PUT { key: 'first' | 'random' | 'form', subject, body } — saves one of the three prize messages
export async function PUT(req: NextRequest) {
  const me = await getAdminUser()
  if (!me) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const b = await req.json().catch(() => ({})) as { key?: string; subject?: string; body?: string }
  if (b.key !== 'first' && b.key !== 'random' && b.key !== 'form') return NextResponse.json({ error: 'Unknown message' }, { status: 400 })
  const subject = String(b.subject ?? '').trim().slice(0, 200), body = String(b.body ?? '').trim().slice(0, 4000)
  if (!subject || !body) return NextResponse.json({ error: 'Both boxes need words' }, { status: 400 })
  const admin = createSupabaseAdmin()
  const err = await saveChallengeMessage(admin, b.key, subject, body)
  if (err) return NextResponse.json({ error: err }, { status: 409 })
  await logAdmin(admin, { admin_email: me.email ?? null, action: 'challenge_message_saved', entity_type: 'outreach_template', entity_id: `challenge_${b.key}`, details: { subject } })
  return NextResponse.json({ ok: true })
}

export async function PATCH(req: NextRequest) {
  if (!(await getAdminUser())) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const b = await req.json().catch(() => null)
  if (!Number(b?.id)) return NextResponse.json({ error: 'id is required' }, { status: 400 })
  // Mailed: only once the winner sent a size and address, and never after they confirmed it arrived (their details are
  // gone by then). Un-marking also clears a "not yet" answer, so its notification goes with it.
  const db = createSupabaseAdmin()
  const { data: c } = await db.from('daily_challenge_claims').select('submitted_at, received_at').eq('id', Number(b.id)).maybeSingle()
  if (!c) return NextResponse.json({ error: 'No such prize' }, { status: 404 })
  if (c.received_at) return NextResponse.json({ error: 'They already confirmed it arrived' }, { status: 400 })
  if (b.mailed && !c.submitted_at) return NextResponse.json({ error: 'They haven’t sent a size and address yet' }, { status: 400 })
  const { error } = await db.from('daily_challenge_claims').update(b.mailed ? { mailed_at: new Date().toISOString() } : { mailed_at: null, receipt_no_at: null }).eq('id', Number(b.id))
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
