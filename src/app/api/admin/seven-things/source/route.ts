// The Snap Shot for one 7 Things tab (Kyle 2026-12-07): GET ?gender&date&key → { data: that tab's SectionData }.
// Built on demand from the day's results and never saved (a State / boys section tab reads the same tables the saved
// Snap Shot does; a girls section, group, district, region, county or conference tab is its schools' share).
// Admins only.
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { isAdminUser } from '@/lib/auth/isAdminUser'
import { getWorkingSeason } from '@/lib/season-context'
import { computeSnapshot } from '@/lib/snapshot/compute'
import { computeSnapshotGirls } from '@/lib/snapshot/compute-girls'
import { tabScope } from '@/lib/sevenThings'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function GET(req: NextRequest) {
  const { data: { user } } = await (await createSupabaseServer()).auth.getUser()
  if (!user || !(await isAdminUser(user.id))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const p = req.nextUrl.searchParams
  const g = p.get('gender') === 'F' ? 'F' : p.get('gender') === 'M' ? 'M' : null
  const date = p.get('date') ?? ''
  const key = p.get('key') ?? ''
  if (!g || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !key) return NextResponse.json({ error: 'gender, date and key required' }, { status: 400 })
  try {
    const db = createSupabaseAdmin()
    const season = await getWorkingSeason(g)
    const scope = await tabScope(db, g, season.id, key)
    const extra = 'extra' in scope ? [scope.extra] : undefined
    const { payload } = g === 'F'
      ? await computeSnapshotGirls(date, season.label, season.id, db as never, undefined, extra)
      : await computeSnapshot(date, season.label, season.id, db as never, undefined, extra)
    const data = 'extra' in scope ? payload.extra?.[key] : payload[scope.section]
    return NextResponse.json({ data: data ?? null, schools: 'extra' in scope ? scope.extra.schoolIds.length : null })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}
