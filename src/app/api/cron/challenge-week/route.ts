// The Daily Challenge week (Kyle 2026-12-07: "the challenge runs monday to sunday so monday morning we need to pick new
// winners and reset the leaderboards"). Every Monday just after midnight Eastern: last week's winners are picked — the
// top player (most correct, least time on the correct ones) and one random player — each gets a claim (the site's
// "You won" notice and an email) for a Mat Whizzer hat and t-shirt. The week's leaderboard starts over by itself (each
// week counts only its own days). A visit to the challenge after the week ends would pick them too; a week is decided
// once. Only the cron (Authorization: Bearer CRON_SECRET) may call it.
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { easternDate, finalizeWeeks, type Db } from '@/lib/challenge'
import { notifyWinner } from '@/lib/challengeServer'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const db = createSupabaseAdmin() as unknown as Db
  const weeks = await finalizeWeeks(db, false, easternDate(), c => notifyWinner(db, c))
  return NextResponse.json({ ok: true, decided: weeks })
}
