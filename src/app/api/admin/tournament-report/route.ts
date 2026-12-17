// The Tournament Report inside a 7 Things edition, for the 7 Things Hub (Kyle 2026-12-16). Admins only.
//   GET  ?gender&date            → { date, data, settings }: the match day's tournaments as on file, and what he chose
//   POST { gender, date, on?, offTournaments?, offSections? }   saves his choices (each click)
// The report itself is never stored: only his choices (src/lib/tournamentReport.ts).
import { NextRequest, NextResponse } from 'next/server'
import { revalidateTag } from 'next/cache'
import { createSupabaseServer } from '@/lib/supabase/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { isAdminUser } from '@/lib/auth/isAdminUser'
import { getWorkingSeason } from '@/lib/season-context'
import { buildTournamentReport, readSettings, writeSettings } from '@/lib/tournamentReport'
import { TR_SECTIONS } from '@/lib/tournamentReportShared'
import { SEVEN_THINGS_TAG } from '@/lib/sevenThingsPublic'

export const dynamic = 'force-dynamic'
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })
const sideOf = (v: unknown) => (v === 'F' ? 'F' : v === 'M' ? 'M' : null)
const dayOf = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null)

export async function GET(req: NextRequest) {
  const { data: { user } } = await (await createSupabaseServer()).auth.getUser()
  if (!user || !(await isAdminUser(user.id))) return bad('Forbidden', 403)
  const g = sideOf(req.nextUrl.searchParams.get('gender')), date = dayOf(req.nextUrl.searchParams.get('date'))
  if (!g || !date) return bad('gender and date required')
  try {
    const db = createSupabaseAdmin()
    const season = await getWorkingSeason(g)
    const [data, settings] = await Promise.all([buildTournamentReport(db, g, season.label, date), readSettings(db, g, date)])
    return NextResponse.json({ date, data, settings })
  } catch (e) { return bad(e instanceof Error ? e.message : String(e), 500) }
}

export async function POST(req: NextRequest) {
  const { data: { user } } = await (await createSupabaseServer()).auth.getUser()
  if (!user || !(await isAdminUser(user.id))) return bad('Forbidden', 403)
  const b = await req.json().catch(() => ({}))
  const g = sideOf(b.gender), date = dayOf(b.date)
  if (!g || !date) return bad('gender and date required')
  try {
    const db = createSupabaseAdmin()
    const cur = await readSettings(db, g, date)
    const keys = TR_SECTIONS.map(s => s.key as string)
    const next = {
      on: typeof b.on === 'boolean' ? b.on : cur.on,
      offTournaments: Array.isArray(b.offTournaments) ? b.offTournaments.map(String).slice(0, 200) : cur.offTournaments,
      offSections: Array.isArray(b.offSections) ? b.offSections.map(String).filter((k: string) => keys.includes(k)) : cur.offSections,
    }
    await writeSettings(db, g, date, next, user.email ?? '')
    if (next.on !== cur.on) { try { await db.rpc('log_admin_activity', { p_admin_email: user.email ?? '', p_action: next.on ? 'tournament_report_on' : 'tournament_report_off', p_entity_type: 'tournament_report', p_entity_id: `${g}:${date}`, p_details: { date } }) } catch { /* non-fatal */ } }
    revalidateTag(SEVEN_THINGS_TAG, { expire: 0 })
    return NextResponse.json({ settings: next })
  } catch (e) { return bad(e instanceof Error ? e.message : String(e), 500) }
}
