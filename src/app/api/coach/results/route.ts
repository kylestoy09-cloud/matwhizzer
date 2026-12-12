// Coach area → Results (Kyle 2026-12-11: "a results list that shows all submitted scores and gives them the ability to
// alter any past results - any edits would be astericks - and marked that it was edited later"). This season's duals
// of the coach's school (scored here, by the other coach, or imported), each one's bouts, and a bout changed after the
// fact (src/lib/resultEdit.ts).
//   GET ?school&program                     → { duals }
//   GET ?school&program&dual                → { dual, bouts }
//   GET ?school&program&dual&school_id&weight → who can go at a weight for either team (src/lib/wrestlersAtWeight.ts)
//   PATCH { school, program, dual, match, ...BoutEdit } → the bout changed, marked edited, the team score follows
//   POST { school, program, dual, side: 'a' (team1) | 'b' (team2), points, reason, weight?, wrestler_id? } → a team point
//     deduction (Kyle 2026-12-11), for the team or a wrestler; DELETE { school, program, dual, id } takes one added here off
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { requireCoach, type Program } from '@/lib/auth/coachAccess'
import { getWorkingSeason } from '@/lib/season-context'
import { editBout } from '@/lib/resultEdit'
import { wrestlersAtWeight } from '@/lib/wrestlersAtWeight'
import { logAdmin } from '@/lib/adminLog'
import { cleanDeduction } from '@/lib/deductionTypes'
import { addDualDeduction, dualDeductions, removeDualDeduction } from '@/lib/dualDeductions'

export const dynamic = 'force-dynamic'
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
type Dual = { id: string; meet_date: string; team1_school_id: number; team2_school_id: number; team1_score: number | null; team2_score: number | null; live_scored: boolean | null; edited_at?: string | null }

async function ownDual(program: Program, school: number, dual: string) {
  if (!UUID.test(dual)) return null
  const db = createSupabaseAdmin()
  const { data } = await db.from(program === 'F' ? 'dual_meets_girls' : 'dual_meets').select('*').eq('id', dual).maybeSingle()
  // this season's only: past seasons are archived (code review 2026-12-11)
  if (!data || data.season_id !== (await getWorkingSeason(program)).id) return null
  return data.team1_school_id === school || data.team2_school_id === school ? data as Dual : null
}

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams
  const school = Number(p.get('school')), program = p.get('program') as Program
  if (!(await requireCoach(school, program))) return bad('Unauthorized', 401)
  const db = createSupabaseAdmin()
  const side = program === 'F' ? 'girls' : 'boys'
  const T = program === 'F' ? { dm: 'dual_meets_girls', dmm: 'dual_meet_matches_girls' } : { dm: 'dual_meets', dmm: 'dual_meet_matches' }
  const dualId = p.get('dual')
  if (dualId) {
    const d = await ownDual(program, school, dualId)
    if (!d) return bad('Not one of your duals', 404)
    const sid = Number(p.get('school_id'))
    if (p.get('weight')) {
      if (sid !== d.team1_school_id && sid !== d.team2_school_id) return bad('Not in this dual')
      return NextResponse.json({ wrestlers: await wrestlersAtWeight(program, sid, Number(p.get('weight'))) })
    }
    const { data: bouts } = await db.from(T.dmm).select('*').eq('dual_meet_id', d.id).order('order_index').order('weight_class')
    const ids = [...new Set((bouts ?? []).flatMap(b => [b.wrestler_a_id, b.wrestler_b_id]).filter(Boolean))] as string[]
    const { data: ws } = ids.length ? await db.from('wrestlers').select('id, first_name, last_name').in('id', ids) : { data: [] }
    const nm = new Map((ws ?? []).map(w => [w.id, `${w.first_name ?? ''} ${w.last_name ?? ''}`.trim()]))
    const { data: sch } = await db.from(`${side}_schools`).select('school_id, display_name').in('school_id', [d.team1_school_id, d.team2_school_id])
    const sn = new Map((sch ?? []).map(s => [s.school_id as number, s.display_name as string]))
    const deductions = await dualDeductions(program, d.id, db)
    return NextResponse.json({
      deductions,
      dual: { ...d, team1_name: sn.get(d.team1_school_id) ?? 'TBD', team2_name: sn.get(d.team2_school_id) ?? 'TBD' },
      bouts: (bouts ?? []).map(b => ({
        id: b.id, weight: b.weight_class, school_a_id: b.school_a_id, school_b_id: b.school_b_id,
        wrestler_a_id: b.wrestler_a_id, wrestler_b_id: b.wrestler_b_id, a_name: b.wrestler_a_id ? nm.get(b.wrestler_a_id) ?? null : b.wrestler_a_name_raw ? '(unlinked)' : null, b_name: b.wrestler_b_id ? nm.get(b.wrestler_b_id) ?? null : b.wrestler_b_name_raw ? '(unlinked)' : null,
        winner: b.winner_id ? (b.winner_id === b.wrestler_a_id ? 'a' : 'b') : null, result_type: b.result_type, winner_score: b.winner_score, loser_score: b.loser_score,
        fall_time_seconds: b.fall_time_seconds, team1_points: b.team1_points, team2_points: b.team2_points, edited_at: b.edited_at ?? null,
      })),
    })
  }
  const season = await getWorkingSeason(program)
  const { data: duals } = await db.from(T.dm).select('*').eq('season_id', season.id).or(`team1_school_id.eq.${school},team2_school_id.eq.${school}`).order('meet_date', { ascending: false })
  const opp = [...new Set((duals ?? []).map(d => (d.team1_school_id === school ? d.team2_school_id : d.team1_school_id)))]
  const { data: sch } = opp.length ? await db.from(`${side}_schools`).select('school_id, display_name').in('school_id', opp) : { data: [] }
  const sn = new Map((sch ?? []).map(s => [s.school_id as number, s.display_name as string]))
  return NextResponse.json({
    season: season.label,
    duals: ((duals ?? []) as Dual[]).map(d => {
      const us = d.team1_school_id === school ? d.team1_score : d.team2_score, them = d.team1_school_id === school ? d.team2_score : d.team1_score
      const o = d.team1_school_id === school ? d.team2_school_id : d.team1_school_id
      return { id: d.id, date: d.meet_date, opponent: sn.get(o) ?? 'TBD', us, them, how: d.live_scored ? 'Scored live' : 'Imported', edited: !!d.edited_at }
    }),
  })
}

export async function PATCH(req: NextRequest) {
  const b = await req.json().catch(() => ({}))
  const school = Number(b.school), program = (b.program ?? null) as Program | null
  const c = await requireCoach(school, program)
  if (!c || !program) return bad('Unauthorized', 401)
  const d = await ownDual(program, school, String(b.dual ?? ''))
  if (!d) return bad('Not one of your duals', 404)
  const num = (v: unknown) => (v === '' || v == null ? null : Number(v))
  const r = await editBout(program, d.id, String(b.match ?? ''), {
    wrestler_a_id: b.wrestler_a_id ?? null, wrestler_b_id: b.wrestler_b_id ?? null, winner: b.winner === 'a' || b.winner === 'b' ? b.winner : null,
    result_type: String(b.result_type ?? ''), winner_score: num(b.winner_score), loser_score: num(b.loser_score), fall_time_seconds: num(b.fall_time_seconds),
  }, { email: c.email, schoolId: c.isAdmin ? null : school })
  if ('error' in r) return bad(r.error!)
  await logAdmin(createSupabaseAdmin(), { admin_email: c.email, action: 'coach_result_edit', entity_type: 'dual_meet', entity_id: d.id, details: { program, school, match: b.match, result_type: b.result_type } })
  return NextResponse.json(r)
}

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}))
  const school = Number(b.school), program = (b.program ?? null) as Program | null
  const c = await requireCoach(school, program)
  if (!c || !program) return bad('Unauthorized', 401)
  const d = await ownDual(program, school, String(b.dual ?? ''))
  if (!d) return bad('Not one of your duals', 404)
  const x = cleanDeduction(b)
  if ('error' in x) return bad(x.error)
  const r = await addDualDeduction(program, d.id, x, { email: c.email, schoolId: c.isAdmin ? null : school })
  return 'error' in r ? bad(r.error!) : NextResponse.json(r)
}

export async function DELETE(req: NextRequest) {
  const b = await req.json().catch(() => ({}))
  const school = Number(b.school), program = (b.program ?? null) as Program | null
  const c = await requireCoach(school, program)
  if (!c || !program) return bad('Unauthorized', 401)
  const d = await ownDual(program, school, String(b.dual ?? ''))
  if (!d) return bad('Not one of your duals', 404)
  const r = await removeDualDeduction(program, d.id, Number(b.id), { email: c.email, schoolId: c.isAdmin ? null : school })
  return 'error' in r ? bad(r.error!) : NextResponse.json(r)
}
