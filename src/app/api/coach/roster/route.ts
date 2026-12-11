// Coach area → Roster (Kyle 2026-12-11: "roster - this is where they can add/edit roster data"), this season's roster
// lines at the coach's school for their program ({side}_season_rosters, the same lines the school page shows).
//   GET ?school&program               → { season, weights, lines, returning } (returning: last season's wrestlers here, not Sr,
//                                        not on this season's roster yet: one click adds them)
//   GET ?school&program&q=name        → wrestlers on file with that name (add one instead of making a second profile)
//   POST { school, program, wrestler_id, weight }  → adds a wrestler on file. Last at this school (or new to the sport
//          here): on the roster now. Last at another school: the line waits for Mat Whizzer (a transfer to settle).
//   POST { school, program, first, last, grade, weight } → a kid not on file: waits for Mat Whizzer, who makes the profile
//          (the Roster Import review), so one kid never gets two profiles
//   PATCH { school, program, id, weight } → a line's weight (grades come from the wrestler's class year: not changed here)
//   DELETE { school, program, id }     → off the roster (the whole line is in the admin log, to put back if needed)
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { requireCoach, type Program } from '@/lib/auth/coachAccess'
import { getWorkingSeason } from '@/lib/season-context'
import { WEIGHT_ORDER_BOYS, WEIGHT_ORDER_GIRLS } from '@/lib/hammerScore'
import { searchWrestlers } from '@/lib/wrestlerSearch'
import { logAdmin } from '@/lib/adminLog'

export const dynamic = 'force-dynamic'
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })
const GRADES = ['Fr', 'So', 'Jr', 'Sr'] as const
const gradeOf = (classYear: number | null, seasonId: number) => (classYear ? GRADES[12 - (classYear - seasonId) - 9] ?? null : null)
const clean = (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 60)
type Line = { id: string; name: string; weight: number | null; last_weight: number | null; grade: string | null; wrestler_id: string | null; status: string; review_reason: string | null }

async function ctx(school: number, program: Program) {
  const db = createSupabaseAdmin()
  const season = await getWorkingSeason(program)
  return { db, season, T: program === 'F' ? 'girls_season_rosters' : 'boys_season_rosters', weights: program === 'F' ? WEIGHT_ORDER_GIRLS : WEIGHT_ORDER_BOYS, school }
}

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams
  const school = Number(p.get('school')), program = p.get('program') as Program
  if (!(await requireCoach(school, program))) return bad('Unauthorized', 401)
  const { db, season, T, weights } = await ctx(school, program)
  const q = clean(p.get('q'))
  if (q) {
    const found = await searchWrestlers(db, q, program, { limit: 8 })
    return NextResponse.json({ found: found.rows.map(h => ({ id: h.id, name: h.name, school: h.school, school_id: h.school_id })) })
  }
  const { data: lines } = await db.from(T).select('id, name, weight, last_weight, grade, wrestler_id, status, review_reason').eq('season_id', season.id).eq('school_id', school).order('name') as { data: Line[] | null }
  const onIds = new Set((lines ?? []).map(l => l.wrestler_id).filter(Boolean))
  const { data: last } = await db.from('roster_grade_import').select('wrestler_id, grade').eq('gender', program).eq('season_id', season.id - 1).eq('school_id', school).not('wrestler_id', 'is', null)
  const back = (last ?? []).filter(l => l.grade !== 'Sr' && !onIds.has(l.wrestler_id))
  const ids = [...new Set([...(lines ?? []).map(l => l.wrestler_id), ...back.map(b => b.wrestler_id)].filter((x): x is string => !!x))]
  const { data: ws } = ids.length ? await db.from('wrestlers').select('id, first_name, last_name, graduation_year').in('id', ids) : { data: [] }
  const prof = new Map((ws ?? []).map(w => [w.id as string, w]))
  const nm = (id: string | null, fallback: string) => { const w = id ? prof.get(id) : null; return w ? `${w.first_name ?? ''} ${w.last_name ?? ''}`.trim() : fallback }
  return NextResponse.json({
    season: { id: season.id, label: season.label }, weights,
    lines: (lines ?? []).map(l => ({ id: l.id, name: nm(l.wrestler_id, l.name), weight: l.weight ?? l.last_weight, grade: gradeOf(prof.get(l.wrestler_id ?? '')?.graduation_year ?? null, season.id) ?? l.grade, profile: l.wrestler_id, waiting: l.status !== 'confirmed' })),
    returning: [...new Map(back.map(b => [b.wrestler_id as string, b])).values()].map(b => ({ id: b.wrestler_id as string, name: nm(b.wrestler_id, ''), grade: gradeOf(prof.get(b.wrestler_id)?.graduation_year ?? null, season.id), weight: null as number | null })).filter(r => r.name).sort((a, b) => a.name.localeCompare(b.name)),
  })
}

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({})) as { school?: number; program?: Program; wrestler_id?: string; first?: string; last?: string; grade?: string; weight?: number | string | null }
  const school = Number(b.school), program = b.program ?? null
  const c = await requireCoach(school, program)
  if (!c || !program) return bad('Unauthorized', 401)
  const { db, season, T, weights } = await ctx(school, program)
  const weight = b.weight == null || b.weight === '' ? null : Number(b.weight)
  if (weight != null && !weights.includes(weight)) return bad('Pick one of the weights')
  const now = new Date().toISOString()
  let row: Record<string, unknown>
  if (b.wrestler_id) {
    const { data: w } = await db.from('wrestlers').select('id, first_name, last_name, gender, graduation_year').eq('id', b.wrestler_id).maybeSingle()
    if (!w || w.gender !== program) return bad('No such wrestler')
    const grade = gradeOf(w.graduation_year, season.id)
    if (w.graduation_year && !grade) return bad('That wrestler isn’t in high school this season')
    const { data: dup } = await db.from(T).select('school_id').eq('season_id', season.id).eq('wrestler_id', w.id)
    if (dup?.some(d => d.school_id === school)) return bad('Already on your roster')
    // last at this school (last season's roster or his school history), or nowhere yet: on now; elsewhere: a transfer we settle
    const [{ data: lastLine }, { data: hist }] = await Promise.all([
      db.from('roster_grade_import').select('school_id').eq('wrestler_id', w.id).order('season_id', { ascending: false }).limit(1).maybeSingle(),
      db.from('wrestler_school_history').select('school_id').eq('wrestler_id', w.id).order('start_date', { ascending: false }).limit(1).maybeSingle(),
    ])
    const lastSchool = lastLine?.school_id ?? hist?.school_id ?? null
    const elsewhere = (dup?.length ?? 0) > 0 || (lastSchool != null && lastSchool !== school)
    row = { name: `${w.first_name ?? ''} ${w.last_name ?? ''}`.trim(), wrestler_id: w.id, grade, match: 'wrestler', status: elsewhere ? 'review' : 'confirmed', review_reason: elsewhere ? `Added by coach (${c.email}); last at another school` : null }
  } else {
    const first = clean(b.first), last = clean(b.last)
    if (!first || !last) return bad('First and last name, please')
    if (!GRADES.includes(b.grade as typeof GRADES[number])) return bad('Pick a grade')
    row = { name: `${first} ${last}`, wrestler_id: null, grade: b.grade, match: 'new', status: 'review', review_reason: `Added by coach (${c.email}); new to us` }
  }
  const { data, error } = await db.from(T).insert({ ...row, season_id: season.id, school_id: school, weight, reviewed_at: row.status === 'confirmed' ? now : null, reviewed_by: row.status === 'confirmed' ? c.email : null }).select('id').single()
  if (error) return bad(/duplicate|unique/i.test(error.message) ? 'That name is already on your roster' : error.message, 500)
  await logAdmin(db, { admin_email: c.email, action: 'coach_roster_add', entity_type: 'school', entity_id: String(school), details: { program, season: season.id, line: data.id, ...row, weight } })
  return NextResponse.json({ ok: true, waiting: row.status !== 'confirmed' })
}

async function ownLine(db: ReturnType<typeof createSupabaseAdmin>, T: string, id: string, school: number, seasonId: number) {
  const { data } = await db.from(T).select('*').eq('id', id).maybeSingle()
  return data && data.school_id === school && data.season_id === seasonId ? data : null
}

export async function PATCH(req: NextRequest) {
  const b = await req.json().catch(() => ({})) as { school?: number; program?: Program; id?: string; weight?: number | string | null }
  const school = Number(b.school), program = b.program ?? null
  const c = await requireCoach(school, program)
  if (!c || !program) return bad('Unauthorized', 401)
  const { db, season, T, weights } = await ctx(school, program)
  const weight = b.weight == null || b.weight === '' ? null : Number(b.weight)
  if (weight != null && !weights.includes(weight)) return bad('Pick one of the weights')
  const line = b.id ? await ownLine(db, T, b.id, school, season.id) : null
  if (!line) return bad('Not on your roster')
  const { error } = await db.from(T).update({ weight }).eq('id', line.id)
  if (error) return bad(error.message, 500)
  await logAdmin(db, { admin_email: c.email, action: 'coach_roster_weight', entity_type: 'school', entity_id: String(school), details: { program, line: line.id, name: line.name, before: line.weight, after: weight } })
  return NextResponse.json({ ok: true })
}

export async function DELETE(req: NextRequest) {
  const b = await req.json().catch(() => ({})) as { school?: number; program?: Program; id?: string }
  const school = Number(b.school), program = b.program ?? null
  const c = await requireCoach(school, program)
  if (!c || !program) return bad('Unauthorized', 401)
  const { db, season, T } = await ctx(school, program)
  const line = b.id ? await ownLine(db, T, b.id, school, season.id) : null
  if (!line) return bad('Not on your roster')
  const { error } = await db.from(T).delete().eq('id', line.id)
  if (error) return bad(error.message, 500)
  // the whole line, so it can be put back (a roster line only: the wrestler, his bouts and history stay)
  await logAdmin(db, { admin_email: c.email, action: 'coach_roster_remove', entity_type: 'school', entity_id: String(school), details: { program, line } })
  return NextResponse.json({ ok: true })
}
