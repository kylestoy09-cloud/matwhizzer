// Follower counts (Kyle 2026-12-09: "show follower counts on schools and wrestlers next to their follow buttons"). Fans'
// rows are private (RLS: own row), so the count is read here with the server key and only the number goes out.
// GET ?kind=school|wrestler&id= → { count }. A school's followers: fans who follow it or picked it as their school.
// Kept by the CDN for 5 minutes; the button adds or takes one off right away when the fan follows or unfollows.
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { PUBLIC_CDN_HEADERS } from '@/lib/supabase/public-cached'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams
  const kind = p.get('kind'), id = (p.get('id') ?? '').trim()
  const ok = kind === 'school' ? /^\d{1,9}$/.test(id) : kind === 'wrestler' ? /^[0-9a-f-]{36}$/i.test(id) : false
  if (!ok) return NextResponse.json({ error: 'kind and id required' }, { status: 400 })
  const q = createSupabaseAdmin().from('users').select('id', { count: 'exact', head: true })
  const { count, error } = kind === 'school'
    ? await q.or(`followed_school_ids.cs.{${id}},primary_school_id.eq.${id}`)
    : await q.contains('followed_wrestler_ids', [id])
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ count: count ?? 0 }, { headers: PUBLIC_CDN_HEADERS })
}
