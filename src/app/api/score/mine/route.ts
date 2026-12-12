// Does this account live score for a team? (parent scoring, Kyle 2026-12-11) The account menu shows "Live scoring" when
// it does. GET → { scoring: n }. Read from the browser; never cached.
import { NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/server'
import { parentScoring } from '@/lib/auth/parentScorer'

export const dynamic = 'force-dynamic'

export async function GET() {
  const { data: { user } } = await (await createSupabaseServer()).auth.getUser()
  return NextResponse.json({ scoring: user ? (await parentScoring(user.id)).length : 0 }, { headers: { 'Cache-Control': 'private, no-store' } })
}
