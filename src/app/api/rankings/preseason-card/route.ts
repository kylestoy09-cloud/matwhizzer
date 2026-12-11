// The preseason rankings' drop-down (Kyle 2026-12-10): GET ?g=M|F&id=<wrestler id> → src/lib/preseasonCard.ts. Public
// (last season's results and hub finishes the rankings already show), cached a day: last season doesn't change.
import { NextRequest, NextResponse } from 'next/server'
import { unstable_cache } from 'next/cache'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { PUBLIC_CDN_HEADERS } from '@/lib/supabase/public-cached'
import { preseasonCard } from '@/lib/preseasonCard'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const load = (g: 'M' | 'F', id: string) =>
  unstable_cache(() => preseasonCard(createSupabaseAdmin(), g, id), ['preseason-card-v2', g, id], { revalidate: 86400, tags: ['public-rankings', 'preseason-card'] })()

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams
  const g = p.get('g') === 'F' ? 'F' : p.get('g') === 'M' ? 'M' : null
  const id = p.get('id') ?? ''
  if (!g || !UUID.test(id)) return NextResponse.json({ error: 'g and id required' }, { status: 400 })
  try {
    return NextResponse.json({ card: await load(g, id) }, { headers: PUBLIC_CDN_HEADERS })
  } catch {
    return NextResponse.json({ error: 'Could not build the card' }, { status: 500 })
  }
}
