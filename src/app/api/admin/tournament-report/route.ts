// The Tournament Report, for the 7 Things Hub (Kyle 2026-12-16). Admins only.
//   GET  ?gender&week            → { week, data, settings }: the week's tournaments as on file, and what he chose
//   POST { gender, week, action: 'save' | 'publish' | 'unpublish', offTournaments?, offSections? }
// The report itself is never stored: only his choices (src/lib/tournamentReport.ts).
import { NextRequest, NextResponse } from 'next/server'
import { revalidateTag } from 'next/cache'
import { createSupabaseServer } from '@/lib/supabase/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { isAdminUser } from '@/lib/auth/isAdminUser'
import { getWorkingSeason } from '@/lib/season-context'
import { buildTournamentReport, readSettings, writeSettings } from '@/lib/tournamentReport'
import { mondayOf, TR_SECTIONS } from '@/lib/tournamentReportShared'
import { SEVEN_THINGS_TAG } from '@/lib/sevenThingsPublic'

export const dynamic = 'force-dynamic'
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })
const sideOf = (v: unknown) => (v === 'F' ? 'F' : v === 'M' ? 'M' : null)
const weekOf = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? mondayOf(v) : null)

export async function GET(req: NextRequest) {
  const { data: { user } } = await (await createSupabaseServer()).auth.getUser()
  if (!user || !(await isAdminUser(user.id))) return bad('Forbidden', 403)
  const g = sideOf(req.nextUrl.searchParams.get('gender')), week = weekOf(req.nextUrl.searchParams.get('week'))
  if (!g || !week) return bad('gender and week required')
  try {
    const db = createSupabaseAdmin()
    const season = await getWorkingSeason(g)
    const [data, settings] = await Promise.all([buildTournamentReport(db, g, season.label, week), readSettings(db, g, week)])
    return NextResponse.json({ week, data, settings })
  } catch (e) { return bad(e instanceof Error ? e.message : String(e), 500) }
}

export async function POST(req: NextRequest) {
  const { data: { user } } = await (await createSupabaseServer()).auth.getUser()
  if (!user || !(await isAdminUser(user.id))) return bad('Forbidden', 403)
  const b = await req.json().catch(() => ({}))
  const g = sideOf(b.gender), week = weekOf(b.week)
  if (!g || !week) return bad('gender and week required')
  if (!['save', 'publish', 'unpublish'].includes(b.action)) return bad('Unknown action')
  try {
    const db = createSupabaseAdmin()
    const cur = await readSettings(db, g, week)
    const keys = TR_SECTIONS.map(s => s.key as string)
    const next = {
      ...cur,
      offTournaments: Array.isArray(b.offTournaments) ? b.offTournaments.map(String).slice(0, 200) : cur.offTournaments,
      offSections: Array.isArray(b.offSections) ? b.offSections.map(String).filter((k: string) => keys.includes(k)) : cur.offSections,
    }
    if (b.action === 'publish') { next.status = 'published'; next.published_at = new Date().toISOString() }
    if (b.action === 'unpublish') { next.status = 'draft'; next.published_at = null }
    await writeSettings(db, g, week, next, user.email ?? '')
    if (b.action !== 'save') { try { await db.rpc('log_admin_activity', { p_admin_email: user.email ?? '', p_action: b.action, p_entity_type: 'tournament_report', p_entity_id: `${g}:${week}`, p_details: { week } }) } catch { /* non-fatal */ } }
    revalidateTag(SEVEN_THINGS_TAG, { expire: 0 })
    return NextResponse.json({ settings: next })
  } catch (e) { return bad(e instanceof Error ? e.message : String(e), 500) }
}
