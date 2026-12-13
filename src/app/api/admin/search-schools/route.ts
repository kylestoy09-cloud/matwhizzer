import { schoolIlikeOr } from '@/lib/saintNames'
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/server'
import { createClient } from '@supabase/supabase-js'
import { isAdminUser } from '@/lib/auth/isAdminUser'
import { loadMerged } from '@/lib/matchSchools'
import { getWorkingSeason } from '@/lib/season-context'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const auth = await createSupabaseServer()
  const { data: { user } } = await auth.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!(await isAdminUser(user.id))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const params = new URL(req.url).searchParams
  const q = params.get('q')?.trim() ?? ''
  const oos = params.get('oos') === 'true'
  const limit = Math.min(parseInt(params.get('limit') ?? '12') || 12, 20)
  if (!q) return NextResponse.json({ schools: [] })

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )

  // 1. Check school_aliases first — exact alias matches rank above display_name fuzzy matches
  const { data: aliasData } = await supabase
    .from('school_aliases')
    .select('school_id, alias')
    .ilike('alias', `%${q}%`)
    .limit(limit)

  const aliasSchoolIds = (aliasData ?? []).map(a => a.school_id as number)
  let aliasSchools: Array<{ id: number; display_name: string; source: string }> = []
  if (aliasSchoolIds.length > 0) {
    const { data: schoolData } = await supabase
      .from('schools')
      .select('id, display_name')
      .in('id', aliasSchoolIds)
      .eq('is_nj', !oos)
    aliasSchools = (schoolData ?? []).map(s => ({ ...s, source: 'alias' }))
  }

  // 2. Display_name search — exclude schools already found via alias
  const aliasIdSet = new Set(aliasSchools.map(s => s.id))
  const { data: nameData, error } = await supabase
    .from('schools')
    .select('id, display_name')
    .or(schoolIlikeOr(q))   // "st", "st." and "saint" all find the St. schools
    .eq('is_nj', !oos)
    .order('display_name')
    .limit(limit)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const nameSchools = (nameData ?? [])
    .filter(s => !aliasIdSet.has(s.id))
    .map(s => ({ ...s, source: 'name' }))

  // With ?gender=&season= the list knows this season's names: "Chatham" finds Mendham and shows "Chatham/Mendham".
  // the side: given, else the admin page asking (/admin/girls/… or /admin/boys/…); the season: given, else that side's
  // working season. So every school search box on a side's pages knows that side's names and merges.
  const ref = /\/admin\/(boys|girls)(?:\/|$)/.exec(req.headers.get('referer') ?? '')?.[1]
  const g = params.get('gender') ?? (ref === 'girls' ? 'F' : ref === 'boys' ? 'M' : null)
  const all = params.get('all') === '1'   // the Merger / co-op forms: every school as it is on file
  const season = all ? 0 : Number(params.get('season')) || (g === 'M' || g === 'F' ? (await getWorkingSeason(g).catch(() => null))?.id ?? 0 : 0)
  let seasonSchools: Array<{ id: number; display_name: string; source: string }> = []
  const seasonName = new Map<number, string>()
  if (!oos && (g === 'M' || g === 'F') && season > 0) {
    const { data: sn } = await supabase.from('school_season_names').select('school_id, display_name').eq('gender', g).eq('season_id', season)
    for (const r of sn ?? []) seasonName.set(r.school_id as number, r.display_name as string)
    seasonSchools = [...seasonName].filter(([, n]) => n.toLowerCase().includes(q.toLowerCase())).map(([id, n]) => ({ id, display_name: n, source: 'season' }))
  }
  // a school merged into another this season is its carrier here too (src/lib/matchSchools.ts loadMerged)
  const merged = !oos && (g === 'M' || g === 'F') && season > 0 ? await loadMerged(g, season).catch(() => new Map<number, number>()) : new Map<number, number>()
  const carrierIds = [...new Set([...seasonSchools, ...aliasSchools, ...nameSchools].map(x => merged.get(x.id)).filter((x): x is number => x != null))]
  const carrierName = new Map<number, string>()
  if (carrierIds.length) for (const c of (await supabase.from('schools').select('id, display_name').in('id', carrierIds)).data ?? []) carrierName.set(c.id as number, c.display_name as string)
  const seen = new Set<number>()
  const schools = [...seasonSchools, ...aliasSchools, ...nameSchools]
    .map(x => { const to = merged.get(x.id); return to == null ? x : { ...x, id: to, display_name: carrierName.get(to) ?? x.display_name } })
    .filter(x => (seen.has(x.id) ? false : (seen.add(x.id), true)))
    .map(x => (seasonName.has(x.id) ? { ...x, display_name: seasonName.get(x.id)! } : x))
    .slice(0, limit)
  return NextResponse.json({ schools })
}
