// The signed-in fan's schools (Kyle 2026-12-06): their school, the schools they follow, and the schools of the wrestlers
// they follow (this season's). The score ticker lists them first and lights them up; the Scores page gives them their
// own table. GET ?gender=M|F → { ids }; signed out → { ids: [] }. Never cached by the CDN.
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { getWorkingSeason } from '@/lib/season-context'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const headers = { 'Cache-Control': 'private, no-store' }
  const sb = await createSupabaseServer()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) return NextResponse.json({ ids: [] }, { headers })
  const g = req.nextUrl.searchParams.get('gender') === 'F' ? 'F' : 'M'
  const db = createSupabaseAdmin()
  const { data: u } = await db.from('users').select('primary_school_id, followed_school_ids, followed_wrestler_ids').eq('id', user.id).maybeSingle()
  if (!u) return NextResponse.json({ ids: [] }, { headers })
  const wids = ((u.followed_wrestler_ids ?? []) as string[]).slice(0, 50)
  let fromWrestlers: number[] = []
  if (wids.length) {
    const season = await getWorkingSeason(g)
    const { data } = await db.from('wrestler_hammer_scores').select('school_id').eq('season', season.label).eq('gender', g).in('wrestler_id', wids)
    fromWrestlers = (data ?? []).map(r => r.school_id as number).filter(Boolean)
  }
  const ids = [...new Set([...(u.primary_school_id ? [u.primary_school_id as number] : []), ...((u.followed_school_ids ?? []) as number[]), ...fromWrestlers])]
  return NextResponse.json({ ids }, { headers })
}
