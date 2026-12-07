// A school's ranked wrestlers (the school page's Ranked tab): GET ?gender=M|F&school_id= → { week, rows }.
// Public, from the newest published ranking week (src/lib/publicRankings.ts schoolRanked).
import { NextRequest, NextResponse } from 'next/server'
import { schoolRanked } from '@/lib/publicRankings'
import { PUBLIC_CDN_HEADERS } from '@/lib/supabase/public-cached'

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams
  const g = sp.get('gender') === 'F' ? 'F' : 'M'
  const id = Number(sp.get('school_id'))
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: 'school_id is required' }, { status: 400 })
  return NextResponse.json(await schoolRanked(g, id), { headers: PUBLIC_CDN_HEADERS })
}
