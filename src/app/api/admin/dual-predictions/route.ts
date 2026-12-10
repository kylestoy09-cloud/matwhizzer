// Dual predictions report (Kyle 2026-12-07; src/lib/dualPredictions.ts). Admins only.
// GET ?gender[&season][&date]   every day's records (our lineups / actual lineups, duals and bouts); with a date, that
//                               day's duals in full
// POST { gender, date }        re-run the day (Kyle 2026-12-08): every dual that day predicted again from the current
//                               records (a dual with none yet — e.g. one scored live — gets its first), then that day's report
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { isAdminUser } from '@/lib/auth/isAdminUser'
import { getWorkingSeason } from '@/lib/season-context'
import { dualPredictionReport, recordDualPredictions } from '@/lib/dualPredictions'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function GET(req: NextRequest) {
  const { data: { user } } = await (await createSupabaseServer()).auth.getUser()
  if (!user || !(await isAdminUser(user.id))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const p = req.nextUrl.searchParams
  const g = p.get('gender') === 'F' ? 'F' : p.get('gender') === 'M' ? 'M' : null
  if (!g) return NextResponse.json({ error: 'gender must be M or F' }, { status: 400 })
  const date = p.get('date')
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return NextResponse.json({ error: 'bad date' }, { status: 400 })
  try {
    const seasonId = Number(p.get('season')) || (await getWorkingSeason(g)).id
    return NextResponse.json({ season: seasonId, ...(await dualPredictionReport(createSupabaseAdmin() as never, g, seasonId, date ?? undefined)) })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  const { data: { user } } = await (await createSupabaseServer()).auth.getUser()
  if (!user || !(await isAdminUser(user.id))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const b = await req.json().catch(() => ({}))
  const g = b.gender === 'F' ? 'F' : b.gender === 'M' ? 'M' : null
  if (!g || typeof b.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(b.date)) return NextResponse.json({ error: 'gender and date required' }, { status: 400 })
  try {
    const db = createSupabaseAdmin()
    const seasonId = (await getWorkingSeason(g)).id
    const run = await recordDualPredictions(db as never, g, { seasonId, dates: [b.date], how: 'rebuild', redo: true })
    return NextResponse.json({ run, season: seasonId, ...(await dualPredictionReport(db as never, g, seasonId, b.date)) })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}
