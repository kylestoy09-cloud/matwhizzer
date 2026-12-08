// Dual predictions report (Kyle 2026-12-07; src/lib/dualPredictions.ts). Admins only.
// GET ?gender[&season][&date]   every day's records (our lineups / actual lineups, duals and bouts); with a date, that
//                               day's duals in full
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { isAdminUser } from '@/lib/auth/isAdminUser'
import { getWorkingSeason } from '@/lib/season-context'
import { dualPredictionReport } from '@/lib/dualPredictions'

export const dynamic = 'force-dynamic'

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
