// A school's whole roster this season, for the match card's head-to-head picker (Kyle 2026-12-04: "select other
// wrestlers from the schools entire roster. guys with no profiles get a message"). GET ?school_id=&gender=M|F →
// { wrestlers: [{ id | null, name, weight, grade }] } by weight. A line with a profile shows the profile's name; one
// without (a kid whose profile comes at his first varsity bout) shows the roster's, and the card says there's no data
// for him yet. A school with no roster yet: last season's rolled over (src/lib/rolledRoster.ts). CDN 5 minutes.
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { getWorkingSeason } from '@/lib/season-context'
import { seasonRosters } from '@/lib/rolledRoster'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams
  const g = sp.get('gender') === 'F' ? 'F' : 'M'
  const school = Number(sp.get('school_id'))
  if (!school) return NextResponse.json({ wrestlers: [] })
  const db = createSupabaseAdmin()
  const season = await getWorkingSeason(g)
  const { data: s } = await db.from('seasons').select('id').eq('year_label', season.label).maybeSingle()
  if (!s) return NextResponse.json({ wrestlers: [] })
  const { data: lines } = await db.from(g === 'F' ? 'girls_season_rosters' : 'boys_season_rosters').select('name, weight, last_weight, grade, wrestler_id').eq('season_id', s.id).eq('school_id', school).eq('status', 'confirmed').limit(300)
  let rows = (lines ?? []).map(l => ({ id: l.wrestler_id as string | null, name: l.name as string, weight: (l.weight ?? l.last_weight) as number | null, grade: l.grade as string | null }))
  if (!rows.length) {
    const rolled = (await seasonRosters(g, s.id, [school], db)).get(school)
    rows = [...(rolled?.wrestlers ?? [])].map(id => ({ id, name: '', weight: null, grade: null }))
  }
  const ids = rows.map(r => r.id).filter((x): x is string => !!x)
  const { data: ws } = ids.length ? await db.from('wrestlers').select('id, first_name, last_name, main_weight').in('id', ids) : { data: [] }
  const prof = new Map((ws ?? []).map(w => [w.id, w]))
  const out = rows.map(r => { const p = r.id ? prof.get(r.id) : undefined; return { id: r.id, name: p ? `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim() : r.name, weight: r.weight ?? (p?.main_weight as number | null) ?? null, grade: r.grade } })
    .filter(r => r.name).sort((a, b) => (a.weight ?? 999) - (b.weight ?? 999) || a.name.localeCompare(b.name))
  return NextResponse.json({ wrestlers: out }, { headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=60' } })
}
