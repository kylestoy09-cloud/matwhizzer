// The signed-in fan's My Schools / My Wrestlers (Kyle 2026-12-06): GET ?gender=M|F → src/lib/following.ts. Their own data
// only; never cached by the CDN.
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/server'
import { followingFor } from '@/lib/following'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const sb = await createSupabaseServer()
  const { data: { user } } = await sb.auth.getUser()
  const headers = { 'Cache-Control': 'private, no-store' }
  if (!user) return NextResponse.json({ signedIn: false }, { headers })
  const g = req.nextUrl.searchParams.get('gender') === 'F' ? 'F' : 'M'
  // ?next=1: each school's next 3 events and each wrestler's next 3 likely opponents (Kyle 2026-12-06)
  // &pick=1: one row per event with a dropdown of opponents (Kyle 2026-12-09)
  const sp = req.nextUrl.searchParams
  return NextResponse.json({ signedIn: true, ...(await followingFor(user.id, g, sp.get('next') === '1', sp.get('pick') === '1')) }, { headers })
}
