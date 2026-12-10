// My Top Duals (Kyle 2026-12-08): Kyle's own order of a day's duals, for the Snap Shot page and the 7 Things Daily
// Report (one tool). GET ?gender&date → { dual_ids }; PUT { gender, date, dual_ids }. Admins only.
// Table: snapshot_dual_order (docs/migrations/20261208_snapshot_dual_order.sql).
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'

export const dynamic = 'force-dynamic'
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })
const missing = (m: string) => /snapshot_dual_order/.test(m) ? 'Run docs/migrations/20261208_snapshot_dual_order.sql first' : m

export async function GET(req: NextRequest) {
  if (!(await getAdminUser())) return bad('Forbidden', 403)
  const p = req.nextUrl.searchParams
  const g = p.get('gender') === 'F' ? 'F' : p.get('gender') === 'M' ? 'M' : null
  const date = p.get('date') ?? ''
  if (!g || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return bad('gender and date required')
  const { data, error } = await createSupabaseAdmin().from('snapshot_dual_order').select('dual_ids').eq('gender', g).eq('match_date', date).maybeSingle()
  if (error) return bad(missing(error.message), 500)
  return NextResponse.json({ dual_ids: (data?.dual_ids ?? []) as string[] })
}

export async function PUT(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return bad('Forbidden', 403)
  const b = await req.json().catch(() => ({}))
  const g = b.gender === 'F' ? 'F' : b.gender === 'M' ? 'M' : null
  if (!g || typeof b.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(b.date)) return bad('gender and date required')
  const ids = (Array.isArray(b.dual_ids) ? b.dual_ids : []).map(String).filter((x: string) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 500)
  const { error } = await createSupabaseAdmin().from('snapshot_dual_order').upsert({ gender: g, match_date: b.date, dual_ids: ids, updated_by: user.email ?? null, updated_at: new Date().toISOString() }, { onConflict: 'gender,match_date' })
  if (error) return bad(missing(error.message), 500)
  return NextResponse.json({ ok: true })
}
