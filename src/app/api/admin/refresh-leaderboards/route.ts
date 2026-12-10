/**
 * Rebuilds the leaderboard tables (lb_rs_* regular season, lb_ps_* postseason) for one
 * gender's season from its bouts and ratings. The daily crons run it after the rating
 * recalculation (vercel.json); it's a separate job so the rating run stays inside its time
 * limit. Default: the gender's season in progress. ?season=<id> rebuilds another season.
 */
import { NextRequest, NextResponse } from 'next/server'
import { cronSkipBeforeSeason } from '@/lib/cronGuard'
import { loggedJob } from '@/lib/jobLog'
import { refreshTerminators } from '@/lib/terminators'
import { buildChainGraph, saveChainGraph } from '@/lib/h2hChain'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { createSupabaseServer } from '@/lib/supabase/server'
import { getWorkingSeason, parseGender } from '@/lib/season-context'

export const maxDuration = 800

async function authorize(req: NextRequest): Promise<boolean> {
  // Vercel cron sends Authorization: Bearer <CRON_SECRET>
  // (an unset secret never matches — "Bearer undefined" must not pass)
  if (process.env.CRON_SECRET && req.headers.get('authorization') === `Bearer ${process.env.CRON_SECRET}`) return true
  // or a signed-in admin (any signed-in user is not enough: fans have accounts)
  const sb = await createSupabaseServer()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) return false
  const { data: appUser } = await sb.from('app_users').select('role').eq('id', user.id).single()
  return appUser?.role === 'admin'
}

async function refresh(req: NextRequest) {
  if (!(await authorize(req))) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const skip = await cronSkipBeforeSeason(req)   // src/lib/cronGuard.ts
  if (skip) return NextResponse.json({ skipped: skip })
  const gender = req.nextUrl.searchParams.get('gender') === 'F' ? 'F' : 'M'
  const seasonParam = Number(req.nextUrl.searchParams.get('season'))
  const season = seasonParam || (await getWorkingSeason(parseGender(gender))).id
  const db = createSupabaseAdmin()
  const started = Date.now()
  const out: Record<string, unknown> = { gender, season }
  for (const fn of ['lb_rs_refresh', 'lb_ps_refresh'] as const) {
    const { data, error } = await db.rpc(fn, { p_gender: gender, p_season: season })
    if (error) return NextResponse.json({ ...out, error: `${fn}: ${error.message}` }, { status: 500 })
    out[fn] = Array.isArray(data) ? data[0] : data
  }
  // the season's Terminator awards, stored for the wrestler profiles (src/lib/terminators.ts); a failure is reported,
  // never fails the leaderboards
  try { out.terminators = await refreshTerminators(db, gender, [season]) }
  catch (e) { out.terminators = { error: (e as Error).message } }
  // the H2H connection graph (src/lib/h2hChain.ts), rebuilt with the night's bouts (~30 s boys); a failure is reported
  // and the last graph stays
  try { const graph = await buildChainGraph(db as never, gender as 'M' | 'F'); out.h2h_chain = { wins: graph.e.length / 5, bytes: await saveChainGraph(db as never, graph) } }
  catch (e) { out.h2h_chain = { error: (e as Error).message } }
  return NextResponse.json({ ...out, duration_ms: Date.now() - started })
}

// every run is logged (src/lib/jobLog.ts)
const logged = (req: NextRequest) => loggedJob('leaderboards', req, () => refresh(req))
export const GET = logged
export const POST = logged
