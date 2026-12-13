// The Merger tool on School Profiles (Kyle 2026-12-13: "make it the merger tool - i pick two schools to merge and we pick
// the inactive school as well as the active school. if both schools have an active roster, move the guys from the inactive
// team to the active team"). One side (boys or girls), the working season only.
//   GET  ?gender=M|F&active=<id>&inactive=<id> → what the merge would do: each school's roster count this season, names
//        the active school already has (those stay put), whether either is already in a co-op
//   POST { gender, activeId, inactiveId, name } → the co-op for the season (src/lib/coops.ts makeCoop: the active school
//        carries the name, the other is inactive this season, merged into it), then the inactive school's roster rows for
//        the season move to the active school. Nothing is deleted. Logged with every roster row moved.
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { getWorkingSeason } from '@/lib/season-context'
import { makeCoop } from '@/lib/coops'
import { logAdmin } from '@/lib/adminLog'
import { clearSchoolCache } from '@/lib/matchSchools'

export const dynamic = 'force-dynamic'
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })
type Db = ReturnType<typeof createSupabaseAdmin>

async function look(db: Db, G: 'M' | 'F', activeId: number, inactiveId: number) {
  const side = G === 'F' ? 'girls' : 'boys'
  const season = await getWorkingSeason(G)
  const { data: sch } = await db.from('schools').select('id, display_name, is_nj').in('id', [activeId, inactiveId])
  const a = (sch ?? []).find(s => s.id === activeId), b = (sch ?? []).find(s => s.id === inactiveId)
  if (!a || !b) return { error: 'Pick two schools.' as const }
  if (!a.is_nj || !b.is_nj) return { error: `${[a, b].filter(s => !s.is_nj).map(s => s.display_name).join(', ')} is not an NJSIAA school.` }
  const roster = async (id: number) => ((await db.from(`${side}_season_rosters`).select('id, name, wrestler_id').eq('season_id', season.id).eq('school_id', id).limit(500)).data ?? []) as { id: string; name: string; wrestler_id: string | null }[]
  const [ra, rb] = await Promise.all([roster(activeId), roster(inactiveId)])
  const have = new Set(ra.map(r => r.name.trim().toLowerCase()))
  const stay = rb.filter(r => have.has(r.name.trim().toLowerCase()))
  const { data: listed } = await db.from(`${side}_schools`).select('school_id').eq('school_id', activeId).maybeSingle()
  const { data: inact } = await db.from('inactive_school_seasons').select('school_id, merged_into_school_id').in('school_id', [activeId, inactiveId]).eq('season_id', season.id).eq('gender', G)
  const { data: sn } = await db.from('school_season_names').select('display_name').eq('school_id', activeId).eq('season_id', season.id).eq('gender', G).maybeSingle()
  return { side, season, a, b, ra, rb, stay, move: rb.filter(r => !stay.includes(r)), listed: !!listed, already: (inact ?? []).some(i => i.school_id === inactiveId && i.merged_into_school_id === activeId), seasonName: (sn?.display_name as string | undefined) ?? null }
}

export async function GET(req: NextRequest) {
  if (!(await getAdminUser())) return bad('Unauthorized', 401)
  const sp = req.nextUrl.searchParams
  const G = sp.get('gender') === 'F' ? 'F' : 'M'
  const activeId = Number(sp.get('active')), inactiveId = Number(sp.get('inactive'))
  if (!(activeId > 0) || !(inactiveId > 0) || activeId === inactiveId) return bad('Pick two different schools.')
  const l = await look(createSupabaseAdmin(), G, activeId, inactiveId)
  if ('error' in l) return bad(l.error!)
  return NextResponse.json({
    season: l.season.label, active: { id: l.a.id, name: l.a.display_name, roster: l.ra.length }, inactive: { id: l.b.id, name: l.b.display_name, roster: l.rb.length },
    move: l.move.length, stay: l.stay.map(r => r.name), listed: l.listed, already: l.already, seasonName: l.seasonName,
  })
}

export async function POST(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return bad('Unauthorized', 401)
  const body = await req.json().catch(() => ({})) as { gender?: string; activeId?: number; inactiveId?: number; name?: string }
  const G = body.gender === 'F' ? 'F' : 'M'
  const activeId = Number(body.activeId), inactiveId = Number(body.inactiveId), name = String(body.name ?? '').trim()
  if (!(activeId > 0) || !(inactiveId > 0) || activeId === inactiveId) return bad('Pick two different schools.')
  if (!name) return bad('Name the merged program for this season.')
  const db = createSupabaseAdmin()
  const l = await look(db, G, activeId, inactiveId)
  if ('error' in l) return bad(l.error!)
  if (!l.listed) return bad(`${l.a.display_name} has no ${l.side} program on the list, so it can't be the active school. Make the other school the active one.`)
  const err = await makeCoop(db, l.side as 'boys' | 'girls', l.season.id, activeId, [inactiveId], name, user.email ?? null)
  if (err) return bad(err, 500)
  // the roster: every row the active school doesn't already have by name
  let moved = 0
  const failed: string[] = []
  for (const r of l.move) {
    const { error } = await db.from(`${l.side}_season_rosters`).update({ school_id: activeId }).eq('id', r.id)
    if (error) failed.push(`${r.name}: ${error.message}`); else moved++
  }
  await logAdmin(db, { admin_email: user.email ?? null, action: `school_merge_${l.side}`, entity_type: 'schools', entity_id: String(activeId), details: { seasonId: l.season.id, activeId, inactiveId, name, rosterMoved: l.move.filter(r => !failed.some(f => f.startsWith(`${r.name}:`))).map(r => r.id), rosterLeft: l.stay.map(r => r.id), failed } })
  clearSchoolCache()
  return NextResponse.json({ ok: true, name, season: l.season.label, moved, stayed: l.stay.map(r => r.name), failed })
}
