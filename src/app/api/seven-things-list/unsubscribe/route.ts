// One-click unsubscribe (Kyle 2026-12-09: "make it crazy easy to unsubscribe"): POST ?g=M|F&t=<token>. The mail apps'
// own Unsubscribe button posts here (List-Unsubscribe-Post: One-Click); the email's link opens /7-things-list/unsubscribe,
// which posts here on its own. No sign-in: the token in the link is the fan's row.
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { unsubscribeToken } from '@/lib/sevenThingsList'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  const g = req.nextUrl.searchParams.get('g') === 'F' ? 'F' : 'M'
  const t = req.nextUrl.searchParams.get('t') ?? ''
  try {
    const removed = await unsubscribeToken(createSupabaseAdmin(), g, t)
    return NextResponse.json({ ok: true, removed }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 })
  }
}
