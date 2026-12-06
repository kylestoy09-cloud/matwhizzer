// Schedule Check (Kyle 2026-12-06): POST { gender, text } — TrackWrestling's dual list (pasted, or a saved .rtf / .txt)
// against the season's schedule. Read only. src/lib/scheduleCheck.ts. Admin only.
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { getWorkingSeason } from '@/lib/season-context'
import { checkSchedule, parseTrackDualList, rtfToText } from '@/lib/scheduleCheck'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

export async function POST(req: NextRequest) {
  if (!(await getAdminUser())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const b = await req.json().catch(() => null)
  const g = b?.gender === 'F' ? 'F' : 'M'
  const duals = parseTrackDualList(rtfToText(String(b?.text ?? '')))
  if (!duals.length) return NextResponse.json({ error: 'No duals found — paste Track’s list (a date line, then "Away @ Home")' }, { status: 400 })
  const season = await getWorkingSeason(g)
  return NextResponse.json(await checkSchedule(createSupabaseAdmin(), g, season.id, duals))
}
