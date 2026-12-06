// Kyle's own postseason / tournament points for a wrestler this season (Kyle 2026-12-05). Admin only.
//   POST { gender, wrestler_id, postseason: number|null, tournament: number|null, note? }  → saves (both null = cleared)
// The next ratings run uses them in place of the calculated parts (src/app/api/admin/recalculate-hammer-scores).
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { getWorkingSeason } from '@/lib/season-context'
import { logAdmin } from '@/lib/adminLog'

export const dynamic = 'force-dynamic'
const num = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v))

export async function POST(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const b = await req.json().catch(() => ({}))
  const g: 'M' | 'F' = b.gender === 'F' ? 'F' : 'M'
  const id = String(b.wrestler_id ?? '')
  const ps = num(b.postseason), tour = num(b.tournament)
  if (!id) return NextResponse.json({ error: 'wrestler_id required' }, { status: 400 })
  if (ps != null && !(ps >= 0 && ps <= 50)) return NextResponse.json({ error: 'Postseason runs 0–50' }, { status: 400 })
  if (tour != null && !(tour >= 0 && tour <= 20)) return NextResponse.json({ error: 'Tournament runs 0–20' }, { status: 400 })
  const db = createSupabaseAdmin()
  const season = (await getWorkingSeason(g)).label
  const { data: before } = await db.from('wrestler_rating_overrides').select('postseason, tournament').eq('wrestler_id', id).eq('season', season).maybeSingle()
  const { error } = ps == null && tour == null
    ? await db.from('wrestler_rating_overrides').delete().eq('wrestler_id', id).eq('season', season)
    : await db.from('wrestler_rating_overrides').upsert({ wrestler_id: id, season, gender: g, postseason: ps, tournament: tour, note: b.note ?? null, set_by: user.email ?? null, set_at: new Date().toISOString() }, { onConflict: 'wrestler_id,season' })
  if (error) return NextResponse.json({ error: /wrestler_rating_overrides/.test(error.message) ? 'Run docs/migrations/20261205_wrestler_rating_overrides.sql first' : error.message }, { status: 400 })
  await logAdmin(db, { admin_email: user.email ?? null, action: 'wrestler_rating_override', entity_type: 'wrestler_rating_overrides', entity_id: id, details: { season, before, postseason: ps, tournament: tour } })
  return NextResponse.json({ saved: true, season })
}
