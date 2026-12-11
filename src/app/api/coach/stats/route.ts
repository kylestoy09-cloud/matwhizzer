// Coach area → Stats (Kyle 2026-12-11: "a stat page so they can analyze the stats"): this season's duals, bouts and each
// wrestler's numbers for the coach's school (src/lib/coachStats.ts). Downloads read it too.
//   GET ?school&program → { season, duals, bouts, wrestlers, periods }
import { NextRequest, NextResponse } from 'next/server'
import { requireCoach, type Program } from '@/lib/auth/coachAccess'
import { seasonStats } from '@/lib/coachStats'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams
  const school = Number(p.get('school')), program = p.get('program') as Program
  if (!(await requireCoach(school, program))) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  return NextResponse.json(await seasonStats(program, school), { headers: { 'Cache-Control': 'private, no-store' } })
}
