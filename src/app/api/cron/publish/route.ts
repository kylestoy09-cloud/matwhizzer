// The publisher (Kyle 2026-11-17): Vercel cron at the top of every hour (Kyle: "60 minutes late is fine"). Publishes the
// ready ranking weeks whose time has come and keeps the schedule's day tasks current. Only the cron (Authorization:
// Bearer CRON_SECRET) may call it. The Article Hub's article pass was retired 2026-12-07 with the hub (the 7 Things Hub
// replaced it; a 7 Things edition is live once its publish time passes, with no cron).
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { syncScheduleTasks } from '@/lib/scheduleTasks'
import { purgeOldPrizeDetails, type Db as ChallengeDb } from '@/lib/challenge'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const db = createSupabaseAdmin()
  const now = new Date()
  const out: Record<string, unknown> = {}
  // the schedule's day tasks (Kyle 2026-12-03): Dual Result Import the morning of, Seed Tournaments 4 days out,
  // Tournament Results on the day — idempotent
  out.tasks = { M: await syncScheduleTasks(db, 'M'), F: await syncScheduleTasks(db, 'F') }
  // Daily Challenge prizes: a winner's name, size and address go 45 days after mailing if they never answered
  try { out.prizeDetailsDeleted = await purgeOldPrizeDetails(db as unknown as ChallengeDb) } catch { /* next hour */ }
  // ranking weeks: every weight/section submitted (ready_at) and the Monday 8 AM time reached
  const { data: weeks, error } = await db.from('individual_ranking_weeks').select('id, gender, week_number')
    .not('ready_at', 'is', null).is('published_at', null).lte('publish_at', now.toISOString())
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  for (const w of weeks ?? []) await db.from('individual_ranking_weeks').update({ published_at: now.toISOString() }).eq('id', w.id)
  out.rankings = (weeks ?? []).map(w => `${w.gender} week ${w.week_number}`)
  const acted = (weeks ?? []).length
  if (acted) {
    try { await db.rpc('log_admin_activity', { p_admin_email: 'cron', p_action: 'publish', p_entity_type: 'ranking_weeks', p_entity_id: null, p_details: out }) } catch { /* non-fatal */ }
  }
  return NextResponse.json({ ok: true, at: now.toISOString(), ...out })
}
