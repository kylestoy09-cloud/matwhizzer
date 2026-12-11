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
import { profileForRosterLine } from '@/lib/rosterProfile'
import { wrestlersAtWeight } from '@/lib/wrestlersAtWeight'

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

  return NextResponse.json({ wrestlers: await wrestlersAtWeight(g, sid, wNum) })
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
