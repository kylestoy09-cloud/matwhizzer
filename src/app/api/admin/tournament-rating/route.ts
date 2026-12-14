// The tournament rating scale (Kyle 2026-12-03). Admin only. src/lib/tournamentRating.ts
//   GET  ?gender=M|F&season=YYYY-YY → { cutoffs, saved, rows } (each tournament: rated, scale value, data, flags)
//   POST { gender, action: 'scale', cutoffs }          → saves the scale (tournament_rating_scale)
//   POST { gender, season, action: 'apply', registry_ids } → rates those (in-state) tournaments by the scale
//   POST { gender, action: 'refresh' } → Update ratings: every in-state individual tournament from the newest data
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { getWorkingSeason } from '@/lib/season-context'
import { applyScale, autoRate, ratingReport, saveScale, VALUES } from '@/lib/tournamentRating'
import { logAdmin } from '@/lib/adminLog'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

export async function GET(req: NextRequest) {
  if (!await getAdminUser()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const g = req.nextUrl.searchParams.get('gender') === 'F' ? 'F' : 'M'
  const season = req.nextUrl.searchParams.get('season') ?? (await getWorkingSeason(g)).label
  // pushed schedule tournaments with no Hub record (Kyle 2026-12-03: they showed on Scores but not in the Hub)
  const { data: unlinked } = await createSupabaseAdmin().from(g === 'F' ? 'girls_schedule_events' : 'boys_schedule_events').select('id, name, kind, date_start, teams')
    .eq('status', 'pushed').in('kind', ['tournament', 'dual_tournament']).is('tournament_id', null).order('date_start')
  return NextResponse.json({ season, ...(await ratingReport(g, season)), unlinked: (unlinked ?? []).map(e => ({ id: e.id, name: e.name, kind: e.kind, date: e.date_start, teams: (e.teams ?? []).length })) })
}

export async function POST(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const b = await req.json().catch(() => ({}))
  const g: 'M' | 'F' = b.gender === 'F' ? 'F' : 'M'
  const db = createSupabaseAdmin(), who = user.email ?? null
  if (b.action === 'scale') {
    const c = b.cutoffs ?? {}, v = ['5', '10', '15', '20'].map(k => Number(c[k]))
    if (v.some(x => !Number.isFinite(x) || x < 0) || v.some((x, i) => i && x <= v[i - 1])) return NextResponse.json({ error: 'Each value must start higher than the one before.' }, { status: 400 })
    // measure: what the scale counts ('sq' state qualifiers / 'rq' region qualifiers); the cutoffs sent are that measure's
    const measure = b.measure === 'rq' ? 'rq' as const : b.measure === 'sq' ? 'sq' as const : undefined
    const { error } = await saveScale(g, { measure, cutoffs: { '5': v[0], '10': v[1], '15': v[2], '20': v[3] } }, who, db)
    if (error) return NextResponse.json({ error: /tournament_rating_scale/.test(error.message) ? 'Run docs/migrations/20261203_tournament_rating_scale.sql first' : error.message }, { status: 500 })
    await logAdmin(db, { admin_email: who, action: 'tournament_scale', entity_type: 'tournament_rating_scale', entity_id: g, details: { cutoffs: v, measure: b.measure ?? null } })
    return NextResponse.json({ ok: true })
  }
  // the points a place earns at each point value (Kyle 2026-12-14); used at the next ratings run
  if (b.action === 'points') {
    const out: Record<string, number[]> = {}
    for (const val of VALUES) {
      const row = (Array.isArray(b.points?.[val]) ? b.points[val] : []).slice(0, 8).map(Number)
      if (row.some((x: number) => !Number.isFinite(x) || x < 0 || x > 100)) return NextResponse.json({ error: `Points for a ${val}-point tournament must be numbers from 0 to 100.` }, { status: 400 })
      while (row.length && !row[row.length - 1]) row.pop()
      out[String(val)] = row
    }
    const part: Record<string, number> = {}
    for (const val of VALUES) { const x = Number(b.participant?.[val] ?? 0) || 0; if (x < 0 || x > 100) return NextResponse.json({ error: 'Participant points must be from 0 to 100.' }, { status: 400 }); part[String(val)] = x }
    const { error } = await saveScale(g, { points: out as never, participant: part as never }, who, db)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    await logAdmin(db, { admin_email: who, action: 'tournament_place_points', entity_type: 'tournament_rating_scale', entity_id: g, details: { points: out, participant: part } })
    return NextResponse.json({ ok: true })
  }
  // Update ratings (Kyle 2026-12-04): everything from the newest data
  if (b.action === 'refresh') {
    const out = await autoRate(g, db)
    await logAdmin(db, { admin_email: who, action: 'tournament_ratings_refresh', entity_type: 'tournament_registry', entity_id: null, details: out })
    return 'error' in out && out.error ? NextResponse.json(out, { status: 500 }) : NextResponse.json(out)
  }
  if (b.action === 'apply') {
    const season = b.season ?? (await getWorkingSeason(g)).label
    const out = await applyScale(g, season, Array.isArray(b.registry_ids) ? b.registry_ids : [], db)
    await logAdmin(db, { admin_email: who, action: 'tournament_rate_by_scale', entity_type: 'tournament_registry', entity_id: null, details: { season, ...out } })
    return out.error ? NextResponse.json(out, { status: 500 }) : NextResponse.json(out)
  }
  return NextResponse.json({ error: 'unknown action' }, { status: 400 })
}
