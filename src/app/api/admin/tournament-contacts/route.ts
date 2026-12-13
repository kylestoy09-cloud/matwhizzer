// Tournament contacts (Kyle 2026-12-13): each tournament's director (name + email), entered on the tournament's
// Overview and listed on School Contacts → Tournament contacts, where each is emailed from the 'tournament' template.
// Table tournament_contacts (docs/migrations/20261213_tournament_contacts.sql), service role only. Admin only.
//   GET ?gender&tid        → { contact, needsMigration }                      one tournament's
//   GET                    → { season, rows: [...], needsMigration }          every tournament of the newest season, both sides
//   PUT { gender, tid, name, email }   → saves a tournament's director
//   POST { gender, tid }               → marks the outreach email opened (every tournament with that same email, since
//                                        one director often runs the boys and the girls event)
//   DELETE ?gender&tid                 → takes the mark back off that tournament
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { logAdmin } from '@/lib/adminLog'

export const dynamic = 'force-dynamic'
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })
const MIGRATION = 'Run docs/migrations/20261213_tournament_contacts.sql in the Supabase SQL editor first.'
const TABLE = (g: string) => (g === 'F' ? 'in_season_tournaments_girls' : 'in_season_tournaments')
const UUID = /^[0-9a-f-]{36}$/i
type Contact = { gender: 'M' | 'F'; in_season_tournament_id: string; director_name: string | null; director_email: string | null; emailed_at: string | null; emailed_by: string | null }

export async function GET(req: NextRequest) {
  if (!(await getAdminUser())) return bad('Unauthorized', 401)
  const db = createSupabaseAdmin()
  const q = req.nextUrl.searchParams, tid = q.get('tid')
  if (tid) {
    const g = q.get('gender') === 'F' ? 'F' : 'M'
    const { data, error } = await db.from('tournament_contacts').select('*').eq('gender', g).eq('in_season_tournament_id', tid).maybeSingle()
    return NextResponse.json({ contact: data ?? null, needsMigration: !!error })
  }
  const { data: cs, error } = await db.from('tournament_contacts').select('*').limit(5000)
  const by = new Map(((cs ?? []) as Contact[]).map(c => [`${c.gender}:${c.in_season_tournament_id}`, c]))
  const rows: Record<string, unknown>[] = []
  let season: string | null = null
  for (const g of ['M', 'F'] as const) {
    const { data: newest } = await db.from(TABLE(g)).select('season').order('season', { ascending: false }).limit(1)
    const label = newest?.[0]?.season as string | undefined
    if (!label) continue
    season ??= label
    const [{ data: ts }, { data: reg }] = await Promise.all([
      db.from(TABLE(g)).select('id, name, start_date, end_date, kind, venue_name').eq('season', label).order('start_date').limit(2000),
      db.from('tournament_registry').select('id, in_season_tournament_id').eq('gender', g).eq('season', label).not('in_season_tournament_id', 'is', null).limit(2000),
    ])
    const hub = new Map((reg ?? []).map(r => [r.in_season_tournament_id as string, r.id as string]))
    for (const t of ts ?? []) {
      const c = by.get(`${g}:${t.id}`)
      rows.push({ gender: g, tid: t.id, name: t.name, start_date: t.start_date, end_date: t.end_date, kind: t.kind, venue: t.venue_name, hub_id: hub.get(t.id) ?? null,
        director_name: c?.director_name ?? null, director_email: c?.director_email ?? null, emailed_at: c?.emailed_at ?? null })
    }
  }
  rows.sort((a, b) => String(a.start_date ?? '9').localeCompare(String(b.start_date ?? '9')) || String(a.name).localeCompare(String(b.name)) || String(a.gender).localeCompare(String(b.gender)) * -1)
  return NextResponse.json({ season, rows, needsMigration: !!error }, { headers: { 'Cache-Control': 'private, no-store' } })
}

export async function PUT(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return bad('Unauthorized', 401)
  const b = await req.json().catch(() => ({})) as { gender?: string; tid?: string; name?: string | null; email?: string | null }
  const g = b.gender === 'F' ? 'F' : 'M'
  if (!b.tid || !UUID.test(b.tid)) return bad('tid needed')
  const name = String(b.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 120) || null
  const email = String(b.email ?? '').trim().toLowerCase().slice(0, 200) || null
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return bad(`"${email}" isn't an email address`)
  const db = createSupabaseAdmin()
  const { data: t } = await db.from(TABLE(g)).select('id').eq('id', b.tid).maybeSingle()
  if (!t) return bad('No such tournament', 404)
  const { data: cur } = await db.from('tournament_contacts').select('director_email').eq('gender', g).eq('in_season_tournament_id', b.tid).maybeSingle()
  // a new address hasn't been emailed
  const changed = (cur?.director_email ?? null) !== email
  const { error } = await db.from('tournament_contacts').upsert({ gender: g, in_season_tournament_id: b.tid, director_name: name, director_email: email, ...(changed ? { emailed_at: null, emailed_by: null } : {}), updated_by: user.email ?? null, updated_at: new Date().toISOString() }, { onConflict: 'gender,in_season_tournament_id' })
  if (error) return bad(/tournament_contacts/.test(error.message) ? MIGRATION : error.message, 500)
  await logAdmin(db, { admin_email: user.email ?? null, action: 'tournament_contact_saved', entity_type: TABLE(g), entity_id: b.tid, details: { name, email } })
  return NextResponse.json({ ok: true, contact: { director_name: name, director_email: email } })
}

export async function POST(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return bad('Unauthorized', 401)
  const b = await req.json().catch(() => ({})) as { gender?: string; tid?: string }
  const g = b.gender === 'F' ? 'F' : 'M'
  if (!b.tid || !UUID.test(b.tid)) return bad('tid needed')
  const db = createSupabaseAdmin()
  const { data: c, error } = await db.from('tournament_contacts').select('director_email').eq('gender', g).eq('in_season_tournament_id', b.tid).maybeSingle()
  if (error) return bad(MIGRATION, 500)
  if (!c?.director_email) return bad('That tournament has no director email')
  const now = new Date().toISOString()
  const r = await db.from('tournament_contacts').update({ emailed_at: now, emailed_by: user.email ?? null }).eq('director_email', c.director_email).is('emailed_at', null).select('gender, in_season_tournament_id')
  if (r.error) return bad(r.error.message, 500)
  return NextResponse.json({ ok: true, emailed_at: now, marked: r.data ?? [] })
}

export async function DELETE(req: NextRequest) {
  if (!(await getAdminUser())) return bad('Unauthorized', 401)
  const q = req.nextUrl.searchParams, tid = q.get('tid'), g = q.get('gender') === 'F' ? 'F' : 'M'
  if (!tid) return bad('tid needed')
  const { error } = await createSupabaseAdmin().from('tournament_contacts').update({ emailed_at: null, emailed_by: null }).eq('gender', g).eq('in_season_tournament_id', tid)
  if (error) return bad(error.message, 500)
  return NextResponse.json({ ok: true })
}
