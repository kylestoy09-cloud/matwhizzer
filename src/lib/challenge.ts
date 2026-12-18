// Daily Challenge game (Kyle 2026-11-12). One contest across boys and girls trivia.
// - A question belongs to its date and shows 12:00 AM – 11:59 PM Eastern.
// - Signed-in fans only. "Today's Challenge" starts the clock on the server; one attempt; the answer must
//   arrive within the question's limit (30 s by default, plus a little grace for the connection) or it
//   counts as wrong. The correct answer shows once they've answered.
// - Weeks run Monday–Sunday Eastern. Standings: most correct, then least total time on correct answers,
//   then whoever finished first. Two winners: the top player and one random player who answered at least
//   once that week (not the top player). One win a season: a past winner (either kind) is passed over. Picked the first time the game is used after the week ends.
// - sandbox: the admin test page's own questions, plays and winners, kept apart and never emailed.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Db = { from: (t: string) => any; auth: { admin: { getUserById: (id: string) => Promise<any> } } }

export const GRACE_MS = 1500
// the prize (Kyle 2026-12-14): a winner's name, size and address are erased once they say it arrived; they are asked a
// week after it is marked mailed
export const RECEIPT_ASK_DAYS = 7
// a winner who never answers: their name, size and address are erased by themselves this long after mailing (Kyle
// 2026-12-14: "automatically delete after 45 days"). The hourly job does it (/api/cron/publish).
export const DETAILS_KEPT_DAYS = 45

/** erases the name, size and address of every prize mailed more than DETAILS_KEPT_DAYS ago; returns how many */
export async function purgeOldPrizeDetails(db: Db, now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - DETAILS_KEPT_DAYS * 864e5).toISOString()
  const { data } = await db.from('daily_challenge_claims').update({ full_name: null, shirt_size: null, address1: null, address2: null, city: null, state: null, zip: null })
    .lt('mailed_at', cutoff).not('address1', 'is', null).select('id')
  return (data ?? []).length
}
export const PRIVACY_LINE = 'We only use this to mail your prize. Once you confirm it arrived, we delete your name, size and address.'   // (and by themselves 45 days after mailing if nobody answers)
// the three prize messages Kyle sets (Daily Challenge → Leaderboard → Prize form & messages); these are the starting
// words. first / random: sent to a winner as an email and shown above the prize form when they sign in ({name} {week}).
// form: the words on the prize form itself (subject = the line above the boxes).
export type ChallengeMessageKey = 'first' | 'random' | 'form'
export const CHALLENGE_MESSAGES: Record<ChallengeMessageKey, { subject: string; body: string }> = {
  first: {
    subject: 'You won {week} of the Mat Whizzer Daily Challenge!',
    body: `Congratulations, {name}! You finished first in {week} of the Daily Challenge: the most correct answers in the least time.

You won a Mat Whizzer hat and t-shirt. To claim them, sign in at matwhizzer.com. A form will pop up asking for your shirt size, name and mailing address.

Mat Whizzer`,
  },
  random: {
    subject: 'Your name was drawn in the Mat Whizzer Daily Challenge!',
    body: `Congratulations, {name}! Your name was drawn from everyone who played {week} of the Daily Challenge.

You won a Mat Whizzer hat and t-shirt. To claim them, sign in at matwhizzer.com. A form will pop up asking for your shirt size, name and mailing address.

Mat Whizzer`,
  },
  form: {
    subject: 'Tell us your shirt size and where to send it.',
    body: `Your prize is a Mat Whizzer hat and t-shirt.

${PRIVACY_LINE}`,
  },
}
export const TZ = 'America/New_York'

/** Today's date in Eastern time (YYYY-MM-DD). */
export const easternDate = (d = new Date()) => d.toLocaleDateString('en-CA', { timeZone: TZ })
export function addDays(iso: string, n: number) { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
/** The Monday of the week a date falls in. */
// Week numbers (Kyle 2026-12-07: "number the daily challenge weeks with this one being the first week. next monday will
// start Week 2"): the week starting Monday, December 7, 2026 is Week 1
export const WEEK_ONE = '2026-12-07'   // season-literal-ok: the game's first week, not a season
export const weekNumber = (weekStartIso: string) => Math.floor((Date.parse(`${weekStartIso}T12:00:00Z`) - Date.parse(`${WEEK_ONE}T12:00:00Z`)) / (7 * 864e5)) + 1
export const weekName = (weekStartIso: string) => (weekNumber(weekStartIso) >= 1 ? `Week ${weekNumber(weekStartIso)}` : `Week of ${weekStartIso}`)   // before Week 1 (the sandbox): the date
export function weekStart(iso: string) { const day = new Date(`${iso}T12:00:00Z`).getUTCDay(); return addDays(iso, -((day + 6) % 7)) }

export type Kind = 'choice' | 'rank'
// choice: one right answer, or two (Kyle 2026-12-07: "select two answers in the trivia if applicable") — the player picks
// as many as are right, and must pick exactly those
export function isCorrect(kind: Kind, correct: number[], answer: number[]): boolean {
  if (kind === 'choice') return answer.length === correct.length && correct.every(c => answer.includes(c))
  return answer.length === correct.length && answer.every((a, i) => a === correct[i])
}
export function validAnswer(kind: Kind, answer: unknown): answer is number[] {
  if (!Array.isArray(answer) || !answer.every(a => Number.isInteger(a) && a >= 0 && a <= 3)) return false
  return kind === 'choice' ? (answer.length === 1 || answer.length === 2) && new Set(answer).size === answer.length : answer.length === 4 && new Set(answer).size === 4
}

export type Standing = { player: string; name: string; correct: number; ms: number; answered: number; finishedAt: string | null }

/** A week's standings (Monday weekStart through Sunday), best first. */
export async function standings(db: Db, sandbox: boolean, week: string, names = true): Promise<Standing[]> {
  return standingsBetween(db, sandbox, week, addDays(week, 6), names)
}
/** One day's standings (Kyle 2026-12-07: daily, weekly and all-time leaderboards) */
export const dayStandings = (db: Db, sandbox: boolean, day: string, names = true) => standingsBetween(db, sandbox, day, day, names)
/** Every question ever played, best first */
export const allTimeStandings = (db: Db, sandbox: boolean, names = true) => standingsBetween(db, sandbox, '2000-01-01', '2999-12-31', names)   // season-literal-ok: every date, not a season

/** standings over a span of dates, best first: most correct, then least time on the correct ones, then the earliest finish */
// names = false: skip the display names (a rank needs only the order)
export async function standingsBetween(db: Db, sandbox: boolean, from: string, to: string, names = true): Promise<Standing[]> {
  const { data: qs, error } = await db.from('daily_challenges').select('id').eq('sandbox', sandbox).gte('challenge_date', from).lte('challenge_date', to)
  if (error) throw new Error(error.message)
  const ids = (qs ?? []).map((q: { id: number }) => q.id)
  if (!ids.length) return []
  const { data: plays, error: pErr } = await db.from('daily_challenge_plays').select('player, user_id, answered_at, is_correct, elapsed_ms').in('challenge_id', ids).not('answered_at', 'is', null)
  if (pErr) throw new Error(pErr.message)
  const m = new Map<string, Standing & { userId: string | null }>()
  for (const p of plays ?? []) {
    const s = m.get(p.player) ?? m.set(p.player, { player: p.player, name: p.player, correct: 0, ms: 0, answered: 0, finishedAt: null, userId: p.user_id }).get(p.player)!
    s.answered++
    if (p.is_correct) { s.correct++; s.ms += p.elapsed_ms ?? 0; if (!s.finishedAt || p.answered_at > s.finishedAt) s.finishedAt = p.answered_at }
  }
  // admins play but never place or win (Kyle 2026-12-07: "block admins from getting on the leaderboard or winning the
  // daily challenge - we can play but only users can win"): off every standing — the leaderboards, the ranks on the card
  // and the weekly pick all read from here
  const uids = [...m.values()].map(s => s.userId).filter(Boolean) as string[]
  for (let i = 0; i < uids.length; i += 200) {
    const { data: admins } = await db.from('app_users').select('id').eq('role', 'admin').in('id', uids.slice(i, i + 200))
    for (const a of (admins ?? []) as { id: string }[]) for (const [k, v] of m) if (v.userId === a.id) m.delete(k)
  }
  const nm = names ? await playerNames(db, [...m.values()].map(s => s.userId).filter(Boolean) as string[]) : new Map<string, string>()
  for (const s of m.values()) s.name = s.player.startsWith('sandbox:') ? s.player.slice(8) : nm.get(s.userId ?? '') ?? 'Player'
  return [...m.values()].map(s => ({ player: s.player, name: s.name, correct: s.correct, ms: s.ms, answered: s.answered, finishedAt: s.finishedAt }))
    .sort((a, b) => b.correct - a.correct || a.ms - b.ms || (a.finishedAt ?? '9').localeCompare(b.finishedAt ?? '9'))
}

/** Leaderboard names: the profile's display name, else the username, else "Player" and the last 4 of the account id. */
export async function playerNames(db: Db, userIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  for (let i = 0; i < userIds.length; i += 200) {
    const chunk = userIds.slice(i, i + 200)
    const [{ data }, { data: un }] = await Promise.all([
      db.from('app_users').select('id, display_name').in('id', chunk),
      db.from('users').select('id, username').in('id', chunk),
    ])
    // the display name, else the username (Kyle 2026-12-07: "use the username"), else Player + the last 4 of the id
    const uname = new Map(((un ?? []) as { id: string; username: string | null }[]).map(u => [u.id, u.username?.trim() || null]))
    for (const u of data ?? []) out.set(u.id, u.display_name?.trim() || uname.get(u.id) || `Player ${String(u.id).slice(-4).toUpperCase()}`)
    for (const id of chunk) if (!out.has(id) && uname.get(id)) out.set(id, uname.get(id)!)
  }
  for (const id of userIds) if (!out.has(id)) out.set(id, `Player ${id.slice(-4).toUpperCase()}`)
  return out
}

/**
 * Pick the winners of every week that has ended (as of `today`) and isn't decided yet. Safe to call
 * often and from several requests at once: a week is decided once (its row's primary key).
 * notify: called for each new winner (real game only).
 */
export async function finalizeWeeks(db: Db, sandbox: boolean, today: string, notify?: (claim: { id: number; user_id: string | null; kind: 'top' | 'random'; week_start: string }) => Promise<void>): Promise<string[]> {
  const thisWeek = weekStart(today)
  const { data: qs } = await db.from('daily_challenges').select('challenge_date').eq('sandbox', sandbox).lt('challenge_date', thisWeek)
  const weeks = [...new Set(((qs ?? []) as { challenge_date: string }[]).map(q => weekStart(q.challenge_date)))]
  if (!weeks.length) return []
  const { data: done } = await db.from('daily_challenge_weeks').select('week_start').eq('sandbox', sandbox).in('week_start', weeks)
  const decided = new Set(((done ?? []) as { week_start: string }[]).map(w => w.week_start))
  const finalized: string[] = []
  for (const week of weeks.filter(w => !decided.has(w)).sort()) {
    const s = await standings(db, sandbox, week)
    // one win a season, the challenge or the random draw (Kyle 2026-12-07: "you can only win 1 time a season - both random
    // and winning folks"): a season runs July to June, as the wrestling season; a past winner is passed over
    const y = Number(week.slice(0, 4)), from = Number(week.slice(5, 7)) >= 7 ? `${y}-07-01` : `${y - 1}-07-01`
    const { data: won } = await db.from('daily_challenge_claims').select('player').eq('sandbox', sandbox).gte('week_start', from).lt('week_start', week)
    const already = new Set(((won ?? []) as { player: string }[]).map(w => w.player))
    const top = s.find(x => x.correct > 0 && !already.has(x.player)) ?? null
    // anyone already sent a prize message for this week by hand is out of the draw (Kyle 2026-12-14)
    const { data: wk } = await db.from('daily_challenge_claims').select('player').eq('sandbox', sandbox).eq('week_start', week)
    const thisWeek = new Set(((wk ?? []) as { player: string }[]).map(w => w.player))
    const pool = s.filter(x => x.answered > 0 && x.player !== top?.player && !already.has(x.player) && !thisWeek.has(x.player))
    const random = pool.length ? pool[Math.floor(Math.random() * pool.length)] : null
    const { error } = await db.from('daily_challenge_weeks').insert({
      sandbox, week_start: week, top_player: top?.player ?? null, top_correct: top?.correct ?? null, top_ms: top?.ms ?? null,
      random_player: random?.player ?? null, entrants: s.length,
    })
    if (error) continue   // another request decided it first
    finalized.push(week)
    for (const [kind, w] of [['top', top], ['random', random]] as const) {
      if (!w) continue
      const user_id = w.player.startsWith('sandbox:') ? null : w.player
      const { data: claim } = await db.from('daily_challenge_claims').insert({ sandbox, week_start: week, kind, player: w.player, user_id }).select('id, user_id, kind, week_start').single()
      if (claim && notify && !sandbox) await notify(claim)
    }
  }
  return finalized
}

// The opener: the wording at the top of the Daily Challenge card, above the question (Kyle 2026-12-17: "i need to be able
// to edit the wording on the daily challenge opener page"). Edited at the top of Daily Challenge → Questions and kept
// in site_content under this key; this is what shows until it is first saved.
export const CHALLENGE_ABOUT_KEY = 'challenge_about'
export const CHALLENGE_ABOUT_DEFAULT = 'The Daily Challenge tests your knowledge of NJSIAA wrestling. Log in each day and take the Daily Challenge for chances to win prizes. At the end of the week, the player with the best score (most correct answers in the fastest time) and one random player win Mat Whizzer merch!'
