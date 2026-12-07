// Schoolless Wrestlers (Kyle 2026-12-07) — the Roster Grade Import tool's tab. src/lib/schoolless.ts.
//   GET  ?gender=M|F                         the list for the roster season
//   POST { gender, action: 'refresh' }       find new ones (counted), resolve ones who turned up
//   POST { gender, action: 'set', ids, status: 'counted'|'silent' }   one or a bulk
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { isAdminUser } from '@/lib/auth/isAdminUser'
import { getRosterImportSeason } from '@/lib/season-context'
import { listSchoolless, refreshSchoolless } from '@/lib/schoolless'
import { revalidateTag } from 'next/cache'

// a change in who's counted shows on the public Off-Season board and the ranking lists
const clearPublic = () => { revalidateTag('offseason-board', { expire: 0 }); revalidateTag('public-rankings', { expire: 0 }) }

export const dynamic = 'force-dynamic'

async function admin() {
  const sb = await createSupabaseServer()
  const { data: { user } } = await sb.auth.getUser()
  return user && (await isAdminUser(user.id)) ? user : null
}
const genderOf = (v: unknown) => (v === 'F' ? 'F' : v === 'M' ? 'M' : null)

export async function GET(req: NextRequest) {
  if (!(await admin())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const g = genderOf(req.nextUrl.searchParams.get('gender'))
  if (!g) return NextResponse.json({ error: 'gender is required' }, { status: 400 })
  const db = createSupabaseAdmin()
  const season = await getRosterImportSeason(db, g)
  return NextResponse.json({ season: season.id, ...(await listSchoolless(db, g, season.id)) })
}

export async function POST(req: NextRequest) {
  const user = await admin()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = await req.json().catch(() => ({}))
  const g = genderOf(body.gender)
  if (!g) return NextResponse.json({ error: 'gender is required' }, { status: 400 })
  const db = createSupabaseAdmin()
  const season = await getRosterImportSeason(db, g)
  if (body.action === 'refresh') {
    const r = await refreshSchoolless(db, g, season.id)
    if (r.error) return NextResponse.json({ error: r.error }, { status: 500 })
    clearPublic()
    return NextResponse.json({ ...r, season: season.id, ...(await listSchoolless(db, g, season.id)) })
  }
  if (body.action === 'set') {
    const ids = Array.isArray(body.ids) ? body.ids.filter((x: unknown) => typeof x === 'string') as string[] : []
    if (!ids.length || !['counted', 'silent'].includes(body.status)) return NextResponse.json({ error: 'ids and a status (counted or silent) are required' }, { status: 400 })
    for (let i = 0; i < ids.length; i += 300) {
      const { error } = await db.from('schoolless_wrestlers').update({ status: body.status, note: body.status === 'silent' ? 'held silently this season' : null, decided_by: user.email ?? 'admin', decided_at: new Date().toISOString() })
        .eq('gender', g).eq('season_id', season.id).neq('status', 'resolved').in('wrestler_id', ids.slice(i, i + 300))
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    }
    clearPublic()
    try { await db.rpc('log_admin_activity', { p_admin_email: user.email!, p_action: `schoolless_${body.status}`, p_entity_type: 'wrestler', p_entity_id: null, p_details: { gender: g, season: season.id, count: ids.length } }) } catch { /* non-fatal */ }
    return NextResponse.json({ ok: true, season: season.id, ...(await listSchoolless(db, g, season.id)) })
  }
  return NextResponse.json({ error: 'unknown action' }, { status: 400 })
}
