// The Weekly Report, the hub's side (Kyle 2026-12-08). Admins only.
//   GET ?gender&week                → { report (this side's Upcoming Week row, or null), results (This Week's Report as it
//                                       is being built: the week's Daily Reports' "Weekly" lines, drafts included) }
//   GET ?gender&week&source=1       → the Upcoming Week Snap Shot for the week, built now (src/lib/weekAhead.ts)
//   POST { gender, week, action: 'save' | 'publish' | 'unpublish', picks }
// week = any day of it (weeks run Monday–Sunday). Tables: {boys,girls}_weekly_reports (docs/migrations/20261208_weekly_reports.sql).
import { NextRequest, NextResponse } from 'next/server'
import { revalidateTag } from 'next/cache'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { getWorkingSeason } from '@/lib/season-context'
import { buildWeekAhead } from '@/lib/weekAhead'
import { logAdmin } from '@/lib/adminLog'
import { SEVEN_THINGS_TAG, mondayOf, weeklyTable } from '@/lib/sevenThingsPublic'
import { table, weekReport, type Pick, type Tab } from '@/lib/sevenThingsShared'

export const dynamic = 'force-dynamic'
export const maxDuration = 300
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })
const missing = (m: string) => /weekly_reports/.test(m) ? 'Run docs/migrations/20261208_weekly_reports.sql first' : m
const plus = (d: string, n: number) => { const t = new Date(`${d}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10) }

export async function GET(req: NextRequest) {
  if (!(await getAdminUser())) return bad('Forbidden', 403)
  const p = req.nextUrl.searchParams
  const g = p.get('gender') === 'F' ? 'F' : p.get('gender') === 'M' ? 'M' : null
  const day = p.get('week') ?? ''
  if (!g || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return bad('gender and week required')
  const week = mondayOf(day)
  const db = createSupabaseAdmin()
  try {
    if (p.get('source') === '1') return NextResponse.json({ snapshot: await buildWeekAhead(db as never, g, week) })
    const [{ data: row, error }, { data: eds }] = await Promise.all([
      db.from(weeklyTable(g)).select('*').eq('week_start', week).maybeSingle(),
      db.from(table(g)).select('id, covers_date, tabs').gte('covers_date', week).lte('covers_date', plus(week, 6)),
    ])
    return NextResponse.json({ week, report: row ?? null, missing: error ? missing(error.message) : null, results: weekReport((eds ?? []) as { id: string; covers_date: string | null; tabs: Tab[] }[]) })
  } catch (e) {
    return bad(e instanceof Error ? e.message : String(e), 500)
  }
}

export async function POST(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return bad('Forbidden', 403)
  const b = await req.json().catch(() => ({}))
  const g = b.gender === 'F' ? 'F' : b.gender === 'M' ? 'M' : null
  if (!g || typeof b.week !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(b.week)) return bad('gender and week required')
  const week = mondayOf(b.week)
  const db = createSupabaseAdmin()
  const picks: Pick[] = (Array.isArray(b.picks) ? b.picks : []).slice(0, 500).map((x: Pick) => ({
    id: String(x.id), panel: String(x.panel).slice(0, 200), order: Number(x.order) || 0, date: typeof x.date === 'string' ? x.date.slice(0, 10) : undefined,
    headers: (x.headers ?? []).map(String).slice(0, 20), cells: (x.cells ?? []).map(c => String(c).slice(0, 400)).slice(0, 20),
  }))
  const season = await getWorkingSeason(g)
  const now = new Date().toISOString()
  const patch: Record<string, unknown> = { season_id: season.id, week_start: week, updated_at: now }
  if (b.action === 'save' || b.action === 'publish') patch.picks = picks
  if (b.action === 'publish') { patch.status = 'published'; patch.published_at = now }
  else if (b.action === 'unpublish') { patch.status = 'draft'; patch.published_at = null }
  else if (b.action !== 'save') return bad('Unknown action')
  const { data: have } = await db.from(weeklyTable(g)).select('id').eq('week_start', week).maybeSingle()
  const { data, error } = have
    ? await db.from(weeklyTable(g)).update(patch).eq('id', have.id).select('*').single()
    : await db.from(weeklyTable(g)).insert({ ...patch, created_by: user.email ?? null }).select('*').single()
  if (error) return bad(missing(error.message), 500)
  // what goes on or comes off the public site is logged (code review 2026-12-08); saves aren't
  if (b.action !== 'save') await logAdmin(db as never, { admin_email: user.email ?? null, action: `weekly_report_${b.action}_${g === 'F' ? 'girls' : 'boys'}`, entity_type: 'weekly_report', entity_id: week, details: { week, lines: picks.length } })
  revalidateTag(SEVEN_THINGS_TAG, { expire: 0 })   // the public Weekly Report shows it on the next load
  return NextResponse.json({ report: data })
}
