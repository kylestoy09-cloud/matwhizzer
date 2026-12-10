// H2H All Time (Kyle 2026-12-10): GET ?a=<id>&b=<id> → { a, b } — each wrestler's whole file (src/lib/h2hResume.ts).
// Public: what the profiles show; cached 5 minutes.
import { NextRequest, NextResponse } from 'next/server'
import { unstable_cache } from 'next/cache'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { PUBLIC_CDN_HEADERS } from '@/lib/supabase/public-cached'
import { buildResume } from '@/lib/h2hResume'

const load = (id: string) => unstable_cache(() => buildResume(createSupabaseAdmin(), id), ['h2h-resume-v4', id], { revalidate: 300, tags: ['h2h-resume'] })()
const UUID = /^[0-9a-f-]{36}$/i

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams
  const a = p.get('a') ?? '', b = p.get('b') ?? ''
  if (!UUID.test(a) || !UUID.test(b)) return NextResponse.json({ error: 'a and b required' }, { status: 400 })
  try {
    const [ra, rb] = await Promise.all([load(a), load(b)])
    if (!ra || !rb) return NextResponse.json({ error: 'Wrestler not found' }, { status: 404 })
    return NextResponse.json({ a: ra, b: rb }, { headers: PUBLIC_CDN_HEADERS })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}
