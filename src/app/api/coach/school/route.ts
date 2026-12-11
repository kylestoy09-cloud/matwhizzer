// Coach area → School (Kyle 2026-12-11). A coach changes only their own program's page ("give them access to only
// their gender's school page"): mascot, nickname, founded year, website, X, Facebook, Instagram — saved in
// school_program_profiles; the public page for that gender shows them (blank = the school's own value). The logo and
// colors are the school's and change by request (/api/coach/requests, approved by Mat Whizzer). What NJSIAA sets
// (name, town, county, address, group, conference) is shown, never changed.
//   GET ?school&program → { school: shared + locked values, program: this program's own values (null = not set) }
//   PATCH { school, program, fields } → saves this program's values
//   PUT { school, program, hudl, nfhs } → this program's streaming links for the season (Kyle 2026-12-11: "we need a spot
//     to add the streaming links"; src/lib/streamingLinks.ts, the same links the public page and Admin use)
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { requireCoach, type Program } from '@/lib/auth/coachAccess'
import { logAdmin } from '@/lib/adminLog'
import { PROGRAM_FIELDS } from '@/lib/schoolProgramProfile'
import { getWorkingSeason } from '@/lib/season-context'
import { setStreamChoice, setStreamingLink, streamingLinkFor, type StreamChoice } from '@/lib/streamingLinks'

export const dynamic = 'force-dynamic'
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })
const SHARED = 'display_name, town, county, address, section, classification, athletic_conference, logo_url, color_primary, color_secondary, color_tertiary, header_background, mascot, nickname, founded_year, website_url, twitter_handle, facebook_url, instagram_handle'

export async function GET(req: NextRequest) {
  const school = Number(req.nextUrl.searchParams.get('school'))
  const program = req.nextUrl.searchParams.get('program') as Program
  if (!(await requireCoach(school, program))) return bad('Unauthorized', 401)
  const db = createSupabaseAdmin()
  const { data: s, error } = await db.from('schools').select(SHARED).eq('id', school).maybeSingle()
  if (error || !s) return bad(error?.message ?? 'No such school', 500)
  const side = program === 'F' ? 'girls' : 'boys'
  const season = await getWorkingSeason(program)
  const [{ data: prof }, own, streams] = await Promise.all([
    db.from(`${side}_school_profiles`).select('section, classification').eq('school_id', school).maybeSingle(),
    db.from('school_program_profiles').select(PROGRAM_FIELDS.join(', ')).eq('school_id', school).eq('program', program).maybeSingle(),
    streamingLinkFor(db, program, school, season.id),
  ])
  const row = s as unknown as Record<string, unknown>
  return NextResponse.json({
    school: { ...row, section: prof?.section ?? row.section, classification: prof?.classification ?? row.classification },
    program: own.data ?? null, needsMigration: !!own.error,
    streams: { hudl: streams?.hudl ?? null, nfhs: streams?.nfhs ?? null, season: season.label },
  })
}

function clean(f: string, v: unknown): unknown | { error: string } {
  const s = String(v ?? '').trim()
  if (!s) return null
  if (f === 'founded_year') { const y = Number(s); return Number.isInteger(y) && y > 1800 && y <= new Date().getFullYear() ? y : { error: 'A year like 1972' } }
  if (f === 'website_url' || f === 'facebook_url') {
    const u = /^https?:\/\//i.test(s) ? s : `https://${s}`
    try { new URL(u); return u.slice(0, 500) } catch { return { error: 'That isn’t a web address' } }
  }
  if (f === 'twitter_handle' || f === 'instagram_handle') return s.replace(/^https?:\/\/(www\.)?(twitter|x|instagram)\.com\//i, '').replace(/^@/, '').replace(/\/.*$/, '').slice(0, 50)
  return s.slice(0, 100)
}

export async function PATCH(req: NextRequest) {
  const b = await req.json().catch(() => ({})) as { school?: number; program?: Program; fields?: Record<string, unknown> }
  const school = Number(b.school), program = b.program ?? null
  const c = await requireCoach(school, program)
  if (!c || !program) return bad('Unauthorized', 401)
  const upd: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(b.fields ?? {})) {
    if (!(PROGRAM_FIELDS as readonly string[]).includes(k)) return bad(`${k} can’t be changed here`)
    const val = clean(k, v)
    if (val && typeof val === 'object' && 'error' in (val as object)) return bad((val as { error: string }).error)
    upd[k] = val
  }
  if (!Object.keys(upd).length) return bad('Nothing to save')
  const db = createSupabaseAdmin()
  const { data: before } = await db.from('school_program_profiles').select('*').eq('school_id', school).eq('program', program).maybeSingle()
  const { error } = await db.from('school_program_profiles').upsert({ school_id: school, program, ...upd, updated_by: c.email, updated_at: new Date().toISOString() }, { onConflict: 'school_id,program' })
  if (error) return bad(/relation|does not exist/.test(error.message) ? 'Run docs/migrations/20261211_coach_portal_2.sql first' : error.message, 500)
  await logAdmin(db, { admin_email: c.email, action: 'coach_program_profile', entity_type: 'school', entity_id: String(school), details: { program, before, after: upd, preview: c.isAdmin } })
  return NextResponse.json({ ok: true })
}

// the program's streaming links: Hudl and NFHS Network, for the working season; what the coach puts is what the site
// shows (the home-account pick follows it)
export async function PUT(req: NextRequest) {
  const b = await req.json().catch(() => ({})) as { school?: number; program?: Program; hudl?: string; nfhs?: string }
  const school = Number(b.school), program = b.program ?? null
  const c = await requireCoach(school, program)
  if (!c || !program) return bad('Unauthorized', 401)
  const hudl = String(b.hudl ?? '').trim() || null, nfhs = String(b.nfhs ?? '').trim() || null
  if (hudl && !/hudl\.com/i.test(hudl)) return bad('The Hudl link should be a hudl.com address')
  if (nfhs && !/nfhsnetwork\.com/i.test(nfhs)) return bad('The NFHS Network link should be an nfhsnetwork.com address')
  const db = createSupabaseAdmin()
  const season = await getWorkingSeason(program)
  const before = await streamingLinkFor(db, program, school, season.id)
  for (const [p, url] of [['hudl', hudl], ['nfhs', nfhs]] as const) {
    const r = await setStreamingLink(db, program, school, season.id, p, url)
    if (r.error) return bad(r.error === 'Not a web address' ? `The ${p === 'hudl' ? 'Hudl' : 'NFHS Network'} link isn’t a web address` : r.error, r.error === 'Not a web address' ? 400 : 500)
  }
  const choice: StreamChoice | null = hudl && nfhs ? 'both' : hudl ? 'hudl' : nfhs ? 'nfhs' : null
  if (choice) { const e = await setStreamChoice(db, program, school, season.id, choice, c.email ?? 'coach'); if (e) return bad(e, 500) }
  await logAdmin(db, { admin_email: c.email, action: 'coach_streaming_links', entity_type: 'school', entity_id: String(school), details: { program, season: season.id, before, after: { hudl, nfhs } } })
  return NextResponse.json({ ok: true, streams: await streamingLinkFor(db, program, school, season.id) })
}
