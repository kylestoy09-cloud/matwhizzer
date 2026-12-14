// Daily Challenge leaderboard: this week's standings (Monday–Sunday Eastern) and past weeks' winners. Admins only
// (Kyle 2026-12-07: players never see other players' info — they see only their own rank on the card, /api/challenge).
// Sandbox: { sandbox=1, asOf, player }.
import { NextRequest, NextResponse } from 'next/server'
import { challengeContext, notifyWinner } from '@/lib/challengeServer'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { addDays, WEEK_ONE, easternDate, finalizeWeeks, playerNames, standings, dayStandings, allTimeStandings, weekStart, type Db } from '@/lib/challenge'
import { createSupabaseServer } from '@/lib/supabase/server'
import { isAdminUser } from '@/lib/auth/isAdminUser'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams
  const { data: { user } } = await (await createSupabaseServer()).auth.getUser()
  if (!user || !(await isAdminUser(user.id))) return NextResponse.json({ error: 'Admins only' }, { status: 403 })
  const ctx = await challengeContext({ sandbox: sp.get('sandbox'), asOf: sp.get('asOf'), player: sp.get('player') })
  if (sp.get('sandbox') && !ctx) return NextResponse.json({ error: 'Admins only' }, { status: 403 })
  const db = ctx?.db ?? (createSupabaseAdmin() as unknown as Db)
  const sandbox = ctx?.sandbox ?? false, today = ctx?.today ?? easternDate()
  try {
    if (sandbox) await finalizeWeeks(db, sandbox, today, c => notifyWinner(db, c))   // the real game: picked by hand (Winners tab)
    // ?scope=last = last week (Kyle 2026-12-14: this week, last week, all time, then any week)
    const week = sp.get('scope') === 'last' ? addDays(weekStart(today), -7) : /^\d{4}-\d{2}-\d{2}$/.test(sp.get('week') ?? '') ? weekStart(sp.get('week')!) : weekStart(today)
    // ?scope=day (today) | week (default) | all (all time) — the admin Leaderboard tab (Kyle 2026-12-07)
    const scope = sp.get('scope')
    const rows = scope === 'day' ? await dayStandings(db, sandbox, today) : scope === 'all' ? await allTimeStandings(db, sandbox) : await standings(db, sandbox, week)
    const { data: weeks } = await db.from('daily_challenge_weeks').select('*').eq('sandbox', sandbox).order('week_start', { ascending: false }).limit(12)
    const ids = [...new Set((weeks ?? []).flatMap((w: { top_player: string | null; random_player: string | null }) => [w.top_player, w.random_player]).filter((p: string | null) => p && !p.startsWith('sandbox:')))] as string[]
    const names = await playerNames(db, ids)
    const nameOf = (p: string | null) => !p ? null : p.startsWith('sandbox:') ? p.slice(8) : names.get(p) ?? 'Player'
    // the week's prize, if first place has been messaged or the week picked (the Message first place button)
    const isWeek = scope !== 'day' && scope !== 'all'
    const { data: prize } = isWeek ? await db.from('daily_challenge_claims').select('player, notified_at, notify_error, submitted_at').eq('sandbox', sandbox).eq('week_start', week).eq('kind', 'top').maybeSingle() : { data: null }
    // everyone with a prize that week (first place or a random-winner message)
    const { data: wk } = isWeek ? await db.from('daily_challenge_claims').select('player, kind').eq('sandbox', sandbox).eq('week_start', week) : { data: [] }
    const prizeOf = new Map<string, string>(((wk ?? []) as { player: string; kind: string }[]).map(c => [c.player, c.kind]))
    // every week played so far, newest first (the week picker)
    const allWeeks: string[] = []
    for (let w = weekStart(today); w >= WEEK_ONE && allWeeks.length < 60; w = addDays(w, -7)) allWeeks.push(w)
    return NextResponse.json({
      allWeeks, over: isWeek && week < weekStart(today),
      prize: prize ? { first: rows[0]?.player === prize.player, notified_at: prize.notified_at, notify_error: prize.notify_error, submitted_at: prize.submitted_at } : null,
      week, today, scope: scope === 'day' || scope === 'all' ? scope : 'week', me: ctx?.player ?? null,
      rows: rows.map((r, i) => ({ rank: i + 1, player: r.player, prize: prizeOf.get(r.player) ?? null, name: r.name, correct: r.correct, ms: r.ms, answered: r.answered, me: r.player === ctx?.player })),
      winners: (weeks ?? []).map((w: { week_start: string; top_player: string | null; top_correct: number | null; top_ms: number | null; random_player: string | null; entrants: number }) => ({
        week: w.week_start, top: nameOf(w.top_player), top_correct: w.top_correct, top_ms: w.top_ms, random: nameOf(w.random_player), entrants: w.entrants,
      })),
    })
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }) }
}
