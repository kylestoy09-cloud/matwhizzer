// The Head to Head pickers' search (Kyle 2026-12-08: "the tool is only meant for this season"): the site's wrestler search
// (src/lib/wrestlerSearch.ts), kept to wrestlers who can be in high school this season (src/lib/h2hEligible.ts).
// GET ?q=&gender=M|F → { rows }. The header search stays all-time.
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { PUBLIC_CDN_HEADERS } from '@/lib/supabase/public-cached'
import { searchWrestlers } from '@/lib/wrestlerSearch'
import { h2hEligibility } from '@/lib/h2hEligible'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams
  const q = (p.get('q') ?? '').slice(0, 80)
  const gender = p.get('gender') === 'F' ? 'F' : 'M'
  try {
    // all of them, then this season's (code review 2026-12-08: a common last name ran past the first 120)
    const [found, ok] = await Promise.all([searchWrestlers(createSupabaseAdmin(), q, gender, { limit: 500, offset: 0 }), h2hEligibility(gender)])
    // all=1: H2H All Time (Kyle 2026-12-10) — anyone on file
    const rows = (p.get('all') === '1' ? found.rows : found.rows.filter(r => ok(r.id, r.class_year))).slice(0, 8)
    return NextResponse.json({ rows }, { headers: PUBLIC_CDN_HEADERS })
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message, rows: [] }, { status: 500 })
  }
}
