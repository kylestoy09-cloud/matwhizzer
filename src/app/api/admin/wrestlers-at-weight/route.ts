// The wrestlers an admin can put at a weight while scoring a dual (live scoring + the match card's bout editor).
// Kyle 2026-12-08: "when admins score a match, they need access to the entire roster" — so every wrestler on the
// school's roster this season (src/lib/rolledRoster.ts: the confirmed roster, else last season's rolled over) plus anyone
// who has wrestled a dual for the school this season, closest roster weight first, then by name. (It used to offer only
// kids with a dual within two weights of this one, from any season — alumni in, most of the roster out.)
// Track roster kids with no profile yet are listed too (id "r:<roster line id>", new: true); POST { gender, line } makes
// that kid's profile and links the line (src/lib/rosterProfile.ts), so the pick can be saved.
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { isAdminUser } from '@/lib/auth/isAdminUser'
import { getWorkingSeason } from '@/lib/season-context'
import { seasonRosters } from '@/lib/rolledRoster'
import { profileForRosterLine } from '@/lib/rosterProfile'
import { stripNickname } from '@/lib/personName'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const auth = await createSupabaseServer()
  const { data: { user } } = await auth.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!(await isAdminUser(user.id))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const sid = Number(req.nextUrl.searchParams.get('school_id'))
  const wNum = Number(req.nextUrl.searchParams.get('weight_class'))
  // Accepts M/F (what the match card sends) as well as boys/girls
  const gp = req.nextUrl.searchParams.get('gender')
  const g: 'M' | 'F' = gp === 'F' || gp === 'girls' ? 'F' : 'M'
  if (!Number.isInteger(sid) || sid <= 0) return NextResponse.json({ wrestlers: [] })

  const db = createSupabaseAdmin()
  const season = await getWorkingSeason(g)
  const side = g === 'F' ? 'girls' : 'boys'

  // 1. the roster
  const ids = new Set<string>((await seasonRosters(g, season.id, [sid], db as never)).get(sid)?.wrestlers ?? [])
  // 2. anyone who wrestled a dual for the school this season
  const meetT = g === 'F' ? 'dual_meets_girls' : 'dual_meets'
  const boutT = g === 'F' ? 'dual_meet_matches_girls' : 'dual_meet_matches'
  const { data: meets } = await db.from(meetT).select('id').eq('season_id', season.id).or(`team1_school_id.eq.${sid},team2_school_id.eq.${sid}`)
  const meetIds = (meets ?? []).map(m => m.id as string)
  for (let i = 0; i < meetIds.length; i += 150) {
    const { data: bouts } = await db.from(boutT).select('wrestler_a_id, wrestler_b_id, school_a_id, school_b_id').in('dual_meet_id', meetIds.slice(i, i + 150))
    for (const b of bouts ?? []) {
      if (b.school_a_id === sid && b.wrestler_a_id) ids.add(b.wrestler_a_id)
      if (b.school_b_id === sid && b.wrestler_b_id) ids.add(b.wrestler_b_id)
    }
  }
  // …and every roster line of this season with a profile, whatever its review status
  const { data: linkedLines } = await db.from(`${side}_season_rosters`).select('wrestler_id').eq('season_id', season.id).eq('school_id', sid).not('wrestler_id', 'is', null)
  for (const l of linkedLines ?? []) ids.add(l.wrestler_id as string)
  // 3. this season's Track roster lines with no profile yet
  const { data: noProfile } = await db.from(`${side}_season_rosters`).select('id, name, weight').eq('season_id', season.id).eq('school_id', sid).is('wrestler_id', null).neq('status', 'removed')
  const fresh = (noProfile ?? []).filter(l => String(l.name ?? '').trim()).map(l => {
    const p = stripNickname(String(l.name)).split(/\s+/)   // the nickname off, as the profile it makes will have
    return { id: `r:${l.id}`, first_name: p[0], last_name: p.slice(1).join(' '), weight: l.weight ? Number(l.weight) : null, new: true }
  })
  if (!ids.size && !fresh.length) return NextResponse.json({ wrestlers: [] })

  // each one's weight: this season's roster line, else last season's
  const list = [...ids]
  const weight = new Map<string, number>()
  const people: { id: string; first_name: string; last_name: string }[] = []
  for (let i = 0; i < list.length; i += 150) {
    const c = list.slice(i, i + 150)
    const [{ data: w }, { data: now }, { data: last }] = await Promise.all([
      db.from('wrestlers').select('id, first_name, last_name').in('id', c).eq('is_oos', false),
      db.from(`${side}_season_rosters`).select('wrestler_id, weight').eq('season_id', season.id).in('wrestler_id', c),
      db.from(`${side}_season_rosters`).select('wrestler_id, weight').eq('season_id', season.id - 1).in('wrestler_id', c),
    ])
    people.push(...(w ?? []))
    for (const r of last ?? []) if (r.weight) weight.set(r.wrestler_id, Number(r.weight))
    for (const r of now ?? []) if (r.weight) weight.set(r.wrestler_id, Number(r.weight))
  }
  const all = [...people.map(p => ({ ...p, weight: weight.get(p.id) ?? null, new: false })), ...fresh]
  const gap = (w: { weight: number | null }) => (w.weight && wNum ? Math.abs(w.weight - wNum) : 9999)
  all.sort((a, b) => gap(a) - gap(b) || a.last_name.localeCompare(b.last_name) || a.first_name.localeCompare(b.first_name))
  return NextResponse.json({ wrestlers: all })
}

/** POST { gender, line }: a Track roster kid with no profile, picked while scoring → their profile id */
export async function POST(req: NextRequest) {
  const auth = await createSupabaseServer()
  const { data: { user } } = await auth.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!(await isAdminUser(user.id))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const b = await req.json().catch(() => ({}))
  const g: 'M' | 'F' = b.gender === 'F' || b.gender === 'girls' ? 'F' : 'M'
  const line = String(b.line ?? '').replace(/^r:/, '')   // roster line ids are uuids
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(line)) return NextResponse.json({ error: 'Bad roster line' }, { status: 400 })
  const r = await profileForRosterLine(createSupabaseAdmin() as never, g, line)
  return NextResponse.json(r, { status: 'error' in r ? 400 : 200 })
}
