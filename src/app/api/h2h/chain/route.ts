// H2H connection chains (Kyle 2026-12-10, mock first): GET ?a&b (wrestler ids) → the shortest chain of wins each way, or
// of bouts when neither exists, through every bout on file (src/lib/h2hChain.ts). Public; cached.
import { NextRequest, NextResponse } from 'next/server'
import { unstable_cache } from 'next/cache'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { PUBLIC_CDN_HEADERS } from '@/lib/supabase/public-cached'
import { findChains } from '@/lib/h2hChain'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const cached = (a: string, b: string) => unstable_cache(async () => {
  const db = createSupabaseAdmin()
  const { data } = await db.from('wrestlers').select('id, gender').in('id', [a, b])
  if ((data ?? []).length < 2) return { error: 'Wrestler not found' }
  const g = new Set(data!.map(w => (w.gender === 'F' ? 'F' : 'M')))
  if (g.size > 1) return { error: 'Different sides' }
  return findChains(db, [...g][0] as 'M' | 'F', a, b)
}, ['h2h-chain-v2', a, b], { revalidate: 3600, tags: ['h2h-chain'] })()

export async function GET(req: NextRequest) {
  const a = req.nextUrl.searchParams.get('a') ?? '', b = req.nextUrl.searchParams.get('b') ?? ''
  if (!UUID.test(a) || !UUID.test(b) || a === b) return NextResponse.json({ error: 'Pick two wrestlers' }, { status: 400 })
  try {
    const r = await cached(a, b)
    return NextResponse.json(r, { status: 'error' in r ? 404 : 200, headers: PUBLIC_CDN_HEADERS })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}
