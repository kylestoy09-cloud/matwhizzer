// Public school search for the header box: GET ?q=&gender=M|F → { rows: [{ id, display_name, logo_url }] }.
// A school merged into another this season on that side is listed as the program that carries it, under the season's
// name ("Elmwood Park" on the girls side → "Fair Lawn/Elmwood Park"; Kyle 2026-12-13: "a merge is a merge"). The other
// side, and schools that aren't merged, are as on file. Kept by the CDN for 5 minutes per query.
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { PUBLIC_CDN_HEADERS } from '@/lib/supabase/public-cached'
import { schoolIlikeOr } from '@/lib/saintNames'
import { loadMerged } from '@/lib/matchSchools'
import { homeSchoolGirls } from '@/lib/homeSchools'
import { getWorkingSeason } from '@/lib/season-context'

export const dynamic = 'force-dynamic'
type Row = { id: number; display_name: string; logo_url: string | null }

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams
  const q = (p.get('q') ?? '').trim().slice(0, 80)
  const g = p.get('gender') === 'F' ? 'F' : 'M'
  if (q.length < 2) return NextResponse.json({ rows: [] }, { headers: PUBLIC_CDN_HEADERS })
  try {
    const db = createSupabaseAdmin()
    const season = (await getWorkingSeason(g)).id
    const [{ data: found }, merged, { data: sn }] = await Promise.all([
      db.from('schools').select('id, display_name, logo_url').or(schoolIlikeOr(q)).eq('is_nj', true).limit(8),
      loadMerged(g, season).catch(() => new Map<number, number>()),
      db.from('school_season_names').select('school_id, display_name').eq('gender', g).eq('season_id', season),
    ])
    const seasonName = new Map((sn ?? []).map(r => [r.school_id as number, r.display_name as string]))
    // a program found by its season name too ("Fair Lawn/Elm…")
    const byName = [...seasonName].filter(([, n]) => n.toLowerCase().includes(q.toLowerCase())).map(([id]) => id)
    const need = [...new Set([...(found ?? []).map(s => merged.get(s.id as number)).filter((x): x is number => x != null), ...byName])].filter(id => !(found ?? []).some(s => s.id === id))
    const extra = need.length ? ((await db.from('schools').select('id, display_name, logo_url').in('id', need).eq('is_nj', true)).data ?? []) : []
    const byId = new Map([...(found ?? []), ...extra].map(s => [s.id as number, s as Row]))
    const own = await homeSchoolGirls(g, season)
    const seen = new Set<number>()
    const rows: Row[] = []
    for (const s of [...(found ?? []), ...extra] as Row[]) {
      // a school that is part of a team of several schools keeps its own page (its own girls): found as itself
      const c = byId.get(own.has(s.id) ? s.id : merged.get(s.id) ?? s.id)
      if (!c || seen.has(c.id)) continue
      seen.add(c.id)
      rows.push({ id: c.id, display_name: seasonName.get(c.id) ?? c.display_name, logo_url: c.logo_url })
    }
    return NextResponse.json({ rows: rows.slice(0, 5) }, { headers: PUBLIC_CDN_HEADERS })
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message, rows: [] }, { status: 500 })
  }
}
