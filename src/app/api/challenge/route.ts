// Daily Challenge: GET today's state for the player; POST { action: 'start' } shows the question and starts
// the server clock; POST { action: 'answer', answer } records it (one attempt; late = wrong) and returns
// the correct answer. Sandbox (admin test page): { sandbox: true, asOf, player }.
import { shortMemo } from '@/lib/shortMemo'
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { CHALLENGE_ABOUT_DEFAULT, CHALLENGE_ABOUT_KEY } from '@/lib/challenge'
import { challengeContext, notifyWinner, type Ctx } from '@/lib/challengeServer'
import { finalizeWeeks, isCorrect, validAnswer, GRACE_MS, standings, dayStandings, allTimeStandings, weekStart, type Kind } from '@/lib/challenge'

export const dynamic = 'force-dynamic'
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })

type Q = { id: number; challenge_date: string; topic: string; kind: Kind; question: string; options: string[]; correct: number[]; time_limit_sec: number; option_details?: string[] | null }
type Play = { started_at: string; answered_at: string | null; answer: number[] | null; is_correct: boolean | null; timed_out: boolean; elapsed_ms: number | null }

/** the player's record, right–wrong, this week (Monday on) and all time (Kyle 2026-12-07: "the card will always show the
 *  users record for the week and all time record ... the time will just be to settle ties") — answered days only */
async function record(ctx: Ctx) {
  const { data: plays } = await ctx.db.from('daily_challenge_plays').select('challenge_id, is_correct').eq('player', ctx.player).eq('sandbox', ctx.sandbox).not('answered_at', 'is', null)
  const ids = [...new Set((plays ?? []).map((p: { challenge_id: number }) => p.challenge_id))]
  const dates = new Map<number, string>()
  if (ids.length) { const { data } = await ctx.db.from('daily_challenges').select('id, challenge_date').in('id', ids); for (const d of data ?? []) dates.set(d.id, d.challenge_date) }
  const wk = weekStart(ctx.today)
  const out = { week: { right: 0, wrong: 0 }, all: { right: 0, wrong: 0 } }
  for (const p of (plays ?? []) as { challenge_id: number; is_correct: boolean | null }[]) {
    const k = p.is_correct ? 'right' : 'wrong'
    out.all[k]++
    const d = dates.get(p.challenge_id)
    if (d && d >= wk && d <= ctx.today) out.week[k]++
  }
  return out
}

/** where the player ranks, today and this week — only the rank and how many played, never anyone else's info (Kyle
 *  2026-12-07: "12 of 87 and have this update as new users participate") */
// the three standings are worked out once every 30 seconds and shared by every player (code review 2026-12-07: each
// card's check rebuilt all three); a rank needs only the order, so no names
async function ranks(ctx: Ctx) {
  const k = `${ctx.sandbox}|${ctx.today}`
  const read = (fresh: boolean) => Promise.all([
    fresh ? dayStandings(ctx.db, ctx.sandbox, ctx.today, false) : shortMemo(`ch-day|${k}`, 30_000, () => dayStandings(ctx.db, ctx.sandbox, ctx.today, false)),
    fresh ? standings(ctx.db, ctx.sandbox, weekStart(ctx.today), false) : shortMemo(`ch-week|${k}`, 30_000, () => standings(ctx.db, ctx.sandbox, weekStart(ctx.today), false)),
    fresh ? allTimeStandings(ctx.db, ctx.sandbox, false) : shortMemo(`ch-all|${ctx.sandbox}`, 30_000, () => allTimeStandings(ctx.db, ctx.sandbox, false)),
  ])
  let [day, week, all] = await read(false)
  // just answered and not in the shared copy yet: read fresh once
  if (!day.some(x => x.player === ctx.player)) {
    const { count } = await ctx.db.from('daily_challenge_plays').select('player', { count: 'exact', head: true }).eq('player', ctx.player).eq('sandbox', ctx.sandbox).not('answered_at', 'is', null).gte('answered_at', `${ctx.today}T00:00:00-05:00`)
    if (count) [day, week, all] = await read(true)
  }
  const at = (list: { player: string }[]) => { const i = list.findIndex(x => x.player === ctx.player); return i < 0 ? null : { rank: i + 1, of: list.length } }
  return { day: at(day), week: at(week), all: at(all) }
}

async function state(ctx: Ctx) {
  // the real game's winners are picked by hand on Monday mornings (Kyle 2026-12-07: "this will be something that is
  // manually pushed") — Daily Challenge · Winners · Pick last week's winners; the sandbox still picks by itself
  if (ctx.sandbox) await finalizeWeeks(ctx.db, ctx.sandbox, ctx.today, c => notifyWinner(ctx.db, c))
  const rec = await record(ctx)
  const { data: q } = await ctx.db.from('daily_challenges').select('*').eq('sandbox', ctx.sandbox).eq('challenge_date', ctx.today).maybeSingle() as { data: Q | null }
  if (!q) return { date: ctx.today, available: false, record: rec, ranks: await ranks(ctx) }
  const { data: play } = await ctx.db.from('daily_challenge_plays').select('started_at, answered_at, answer, is_correct, timed_out, elapsed_ms').eq('challenge_id', q.id).eq('player', ctx.player).maybeSingle() as { data: Play | null }
  // picks: how many answers to choose (a choice question can have two right)
  const base = { date: ctx.today, available: true, topic: q.topic, kind: q.kind, time_limit_sec: q.time_limit_sec, record: rec, picks: q.kind === 'choice' ? q.correct.length : 4 }
  if (!play) return { ...base, status: 'ready', ranks: await ranks(ctx) }
  const shown = { question: q.question, options: q.options }
  if (!play.answered_at) {
    const left = q.time_limit_sec * 1000 - (Date.now() - new Date(play.started_at).getTime())
    if (left + GRACE_MS > 0) return { ...base, ...shown, status: 'playing', ms_left: Math.max(0, left) }
    // Ran out of time without answering
    await ctx.db.from('daily_challenge_plays').update({ answered_at: new Date().toISOString(), is_correct: false, timed_out: true }).eq('challenge_id', q.id).eq('player', ctx.player).is('answered_at', null)
    return { ...base, record: await record(ctx), ...shown, status: 'done', is_correct: false, timed_out: true, answer: null, correct: q.correct, details: q.option_details ?? null, ranks: await ranks(ctx) }
  }
  // the answer's details (each option's total) only now, after the answer (Kyle 2026-12-06)
  return { ...base, ...shown, status: 'done', is_correct: play.is_correct, timed_out: play.timed_out, answer: play.answer, elapsed_ms: play.elapsed_ms, correct: q.correct, details: q.option_details ?? null, ranks: await ranks(ctx) }
}

/** the opener wording as saved (Daily Challenge → Questions), else the standing text */
async function aboutText(): Promise<string> {
  try { const { data } = await createSupabaseAdmin().from('site_content').select('body_md').eq('key', CHALLENGE_ABOUT_KEY).maybeSingle(); return (data?.body_md as string | undefined)?.trim() || CHALLENGE_ABOUT_DEFAULT } catch { return CHALLENGE_ABOUT_DEFAULT }
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams
  const ctx = await challengeContext({ sandbox: sp.get('sandbox'), asOf: sp.get('asOf'), player: sp.get('player') })
  const about = await aboutText()
  if (!ctx) return NextResponse.json({ signedIn: false, about })
  try { return NextResponse.json({ signedIn: true, ...(await state(ctx)), about }) } catch (e) { return bad((e as Error).message, 500) }
}

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}))
  const ctx = await challengeContext(b)
  if (!ctx) return bad('Sign in to play', 401)
  const { data: q } = await ctx.db.from('daily_challenges').select('*').eq('sandbox', ctx.sandbox).eq('challenge_date', ctx.today).maybeSingle() as { data: Q | null }
  if (!q) return bad('No challenge today', 404)

  if (b.action === 'start') {
    // Starting twice keeps the first start time (no restarting the clock)
    await ctx.db.from('daily_challenge_plays').upsert({ challenge_id: q.id, sandbox: ctx.sandbox, player: ctx.player, user_id: ctx.userId }, { onConflict: 'challenge_id,player', ignoreDuplicates: true })
    return NextResponse.json({ signedIn: true, ...(await state(ctx)) })
  }

  if (b.action === 'answer') {
    if (!validAnswer(q.kind, b.answer) || (q.kind === 'choice' && b.answer.length !== q.correct.length)) return bad(q.kind === 'rank' ? 'Put all four in order' : q.correct.length === 2 ? 'Pick two answers' : 'Pick one answer')
    const now = Date.now()
    const { data: play } = await ctx.db.from('daily_challenge_plays').select('started_at, answered_at').eq('challenge_id', q.id).eq('player', ctx.player).maybeSingle()
    if (!play) return bad('Open the challenge first')
    if (play.answered_at) return NextResponse.json({ signedIn: true, ...(await state(ctx)) })   // one attempt
    const elapsed = now - new Date(play.started_at).getTime()
    const late = elapsed > q.time_limit_sec * 1000 + GRACE_MS
    const right = !late && isCorrect(q.kind, q.correct, b.answer)
    await ctx.db.from('daily_challenge_plays').update({
      answered_at: new Date(now).toISOString(), answer: b.answer, is_correct: right, timed_out: late, elapsed_ms: Math.min(elapsed, q.time_limit_sec * 1000),
    }).eq('challenge_id', q.id).eq('player', ctx.player).is('answered_at', null)
    return NextResponse.json({ signedIn: true, ...(await state(ctx)) })
  }
  return bad('action must be start or answer')
}
