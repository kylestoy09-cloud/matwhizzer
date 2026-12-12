// Coach area → Score: who can go at a weight (src/lib/wrestlersAtWeight.ts), for either school of the coach's card.
//   GET ?school&program&card&school_id&weight_class → { wrestlers }
//   POST { school, program, card, line } → a roster kid with no profile yet, picked while scoring → their profile id
//          (src/lib/rosterProfile.ts; the line must be one of the card's two schools, this season)
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { type Program } from '@/lib/auth/coachAccess'
import { requireScorer } from '@/lib/auth/parentScorer'
import { cardSchools } from '@/lib/coachSchedule'
import { wrestlersAtWeight } from '@/lib/wrestlersAtWeight'
import { profileForRosterLine } from '@/lib/rosterProfile'
import { getWorkingSeason } from '@/lib/season-context'
import { logAdmin } from '@/lib/adminLog'

export const dynamic = 'force-dynamic'
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })

async function gate(school: number, program: Program | null, card: string) {
  const c = await requireScorer(school, program)   // a coach (requireCoach) or a parent scorer
  if (!c || !program) return null
  const teams = await cardSchools(program, card)
  return teams?.includes(school) ? { c, teams } : null
}

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams
  const school = Number(p.get('school')), program = p.get('program') as Program
  const g = await gate(school, program, p.get('card') ?? '')
  const sid = Number(p.get('school_id'))
  if (!g || !g.teams.includes(sid)) return bad('Unauthorized', 401)
  return NextResponse.json({ wrestlers: await wrestlersAtWeight(program, sid, Number(p.get('weight_class'))) })
}

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}))
  const school = Number(b.school), program = (b.program ?? null) as Program | null
  const g = await gate(school, program, String(b.card ?? ''))
  if (!g || !program) return bad('Unauthorized', 401)
  const line = String(b.line ?? '').replace(/^r:/, '')
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(line)) return bad('Bad roster line')
  const db = createSupabaseAdmin()
  const { data: l } = await db.from(program === 'F' ? 'girls_season_rosters' : 'boys_season_rosters').select('school_id, season_id, name').eq('id', line).maybeSingle()
  if (!l || !g.teams.includes(l.school_id) || l.season_id !== (await getWorkingSeason(program)).id) return bad('That kid isn’t on either team’s roster')
  const r = await profileForRosterLine(db as never, program, line)
  if (!('error' in r)) await logAdmin(db, { admin_email: g.c.email, action: 'coach_profile_from_roster_line', entity_type: 'wrestler', entity_id: String((r as { id?: string }).id ?? ''), details: { line, name: l.name, school_id: l.school_id, program } })
  return NextResponse.json(r, { status: 'error' in r ? 400 : 200 })
}
