// The seasons the dashboards' School List tab opens on (Kyle 2026-12-04: the school list is a permanent tab on the
// preseason, season, postseason and off-season dashboards): each side's working season, and the newest season
// (coaches and streaming are entered for the upcoming season). Admin only.
import { NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { getNewestSeason, getWorkingSeason } from '@/lib/season-context'

export const dynamic = 'force-dynamic'

export async function GET() {
  if (!(await getAdminUser())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const [m, f, n] = await Promise.all([getWorkingSeason('M'), getWorkingSeason('F'), getNewestSeason()])
  return NextResponse.json({ M: m.id, F: f.id, coach: n.id })
}
