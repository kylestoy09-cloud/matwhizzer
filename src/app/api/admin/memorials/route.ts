// Memorial tournaments editor (Kyle 2026-11-28). Admin only. src/lib/tournamentMemorials.ts
//   GET   ?gender=M|F  → every tournament (its newest edition's name), with its memorial row if any
//   PATCH { gender, root_id, is_memorial?, honoree?, story?, photo_url?, live? }  → saves (Kyle's: guessed = false)
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { memorialTable, memorialsByRoot, rootsOf } from '@/lib/tournamentMemorials'

export const dynamic = 'force-dynamic'
const side = (g: unknown): 'M' | 'F' | null => (g === 'M' || g === 'F' ? g : null)

export async function GET(req: NextRequest) {
  if (!await getAdminUser()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const g = side(req.nextUrl.searchParams.get('gender'))
  if (!g) return NextResponse.json({ error: 'gender must be M or F' }, { status: 400 })
  const db = createSupabaseAdmin()
  const { data: eds, error } = await db.from(g === 'F' ? 'in_season_tournaments_girls' : 'in_season_tournaments').select('id, name, season, start_date').limit(10000)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  const [roots, mem] = await Promise.all([rootsOf(db as never, g), memorialsByRoot(db as never, g)])
  // one line per tournament: its newest edition's name and season, the seasons it's run
  const by = new Map<string, { root_id: string; name: string; season: string; seasons: string[]; newest: string }>()
  for (const e of eds ?? []) {
    const root = roots.get(e.id) ?? e.id
    const cur = by.get(root)
    if (!cur) by.set(root, { root_id: root, name: e.name, season: e.season, seasons: [e.season], newest: e.id })
    else { cur.seasons.push(e.season); if (e.season > cur.season) Object.assign(cur, { name: e.name, season: e.season, newest: e.id }) }
  }
  const rows = [...by.values()].map(t => ({ ...t, seasons: [...new Set(t.seasons)].sort(), memorial: mem.get(t.root_id) ?? null })).sort((a, b) => a.name.localeCompare(b.name))
  // one tournament's (the tournament page's Memorial tab): ?tid=<any edition>
  const tid = req.nextUrl.searchParams.get('tid')
  if (tid) return NextResponse.json({ rows: rows.filter(r => r.root_id === (roots.get(tid) ?? tid)) })
  return NextResponse.json({ rows })
}

export async function PATCH(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const b = await req.json()
  const g = side(b.gender)
  if (!g || !b.root_id) return NextResponse.json({ error: 'gender and root_id needed' }, { status: 400 })
  const patch: Record<string, unknown> = { root_id: b.root_id, guessed: false, updated_at: new Date().toISOString(), updated_by: user.email ?? null }
  for (const k of ['is_memorial', 'honoree', 'story', 'photo_url'] as const) if (k in b) patch[k] = typeof b[k] === 'string' ? (b[k].trim() || null) : b[k]
  // Go live / take down (Kyle 2026-12-03; 20261203_tournament_memorials_live.sql)
  if (typeof b.live === 'boolean') Object.assign(patch, { live: b.live, live_at: b.live ? new Date().toISOString() : null, live_by: b.live ? (user.email ?? null) : null })
  const db = createSupabaseAdmin()
  const { error } = await db.from(memorialTable(g)).upsert(patch, { onConflict: 'root_id' })
  if (error) return NextResponse.json({ error: /live/.test(error.message) ? 'Run docs/migrations/20261203_tournament_memorials_live.sql first' : error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
