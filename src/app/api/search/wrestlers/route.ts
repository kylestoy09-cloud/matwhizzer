// Public wrestler search (header search, head-to-head picker, the search results page): src/lib/wrestlerSearch.ts.
// GET ?q=&gender=M|F&limit=&offset= → { total, rows }. Kept by the CDN for 5 minutes per query.
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { PUBLIC_CDN_HEADERS } from '@/lib/supabase/public-cached'
import { searchWrestlers } from '@/lib/wrestlerSearch'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams
  const q = (p.get('q') ?? '').slice(0, 80)
  const gender = p.get('gender') === 'F' ? 'F' : 'M'
  const limit = Math.min(Math.max(Number(p.get('limit')) || 8, 1), 500)   // the results page takes them all (to sort)
  const offset = Math.max(Number(p.get('offset')) || 0, 0)
  try {
    return NextResponse.json(await searchWrestlers(createSupabaseAdmin(), q, gender, { limit, offset }), { headers: PUBLIC_CDN_HEADERS })
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message, total: 0, rows: [] }, { status: 500 })
  }
}
