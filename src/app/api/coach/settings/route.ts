// Coach area → Settings (Kyle 2026-12-11: a menu "to go to setting or back to the site"). The account's own settings:
// how it scores bouts unless it picks otherwise at the scorer (kept on the account, user_metadata.scoring_mode).
//   PUT { school, program, scoring_mode } → saved
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { requireCoach, type Program, type ScoreMode } from '@/lib/auth/coachAccess'

export const dynamic = 'force-dynamic'
const MODES: ScoreMode[] = ['clock', 'estimate', 'stats', 'final']

export async function PUT(req: NextRequest) {
  const b = await req.json().catch(() => ({}))
  const c = await requireCoach(Number(b.school), (b.program ?? null) as Program | null)
  if (!c) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!MODES.includes(b.scoring_mode)) return NextResponse.json({ error: 'Pick a way to score' }, { status: 400 })
  const db = createSupabaseAdmin()
  const { data: u, error: ge } = await db.auth.admin.getUserById(c.userId)
  if (ge || !u.user) return NextResponse.json({ error: ge?.message ?? 'No account' }, { status: 500 })
  const { error } = await db.auth.admin.updateUserById(c.userId, { user_metadata: { ...(u.user.user_metadata ?? {}), scoring_mode: b.scoring_mode } })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
