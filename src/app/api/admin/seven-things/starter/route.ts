// The starter draft for one 7 Things tab (Kyle 2026-12-16): GET ?gender&date&key → { lines: [{ what, html }] }.
// Each line is one of the things he tracks, written from that tab's Snap Shot (src/lib/sevenThingsStarter.ts). Built on
// demand, never saved: he puts lines in boxes and rewrites them. Admins only.
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { isAdminUser } from '@/lib/auth/isAdminUser'
import { getWorkingSeason } from '@/lib/season-context'
import { computeSnapshot } from '@/lib/snapshot/compute'
import { computeSnapshotGirls } from '@/lib/snapshot/compute-girls'
import { tabScope } from '@/lib/sevenThings'
import { parseKey } from '@/lib/sevenThingsShared'
import { schoolSections } from '@/lib/whizRank'
import { snapshotTotals } from '@/lib/snapshot/totals'
import { starterLines } from '@/lib/sevenThingsStarter'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function GET(req: NextRequest) {
  const { data: { user } } = await (await createSupabaseServer()).auth.getUser()
  if (!user || !(await isAdminUser(user.id))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const p = req.nextUrl.searchParams
  const g = p.get('gender') === 'F' ? 'F' : p.get('gender') === 'M' ? 'M' : null
  const date = p.get('date') ?? '', key = p.get('key') ?? '', label = p.get('label') ?? ''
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
    const ids = 'extra' in scope ? scope.extra.schoolIds
      : scope.section === 'state' ? undefined
      : [...(await schoolSections(db as never, g))].filter(([, s]) => s === parseKey(key).value).map(([id]) => id)
    const totals = await snapshotTotals(db as never, g, season.id, date, ids)
    const lines = await starterLines(db, g, season.id, date, label, data ?? null, totals.day, payload.tournaments ?? null, new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' }))
    return NextResponse.json({ lines })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}
