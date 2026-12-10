// New wrestler by hand (Kyle 2026-12-10: "do i have a way to manually add a wrestler? … make sure i can link the wrestler
// to a school, class and weight — when i create, let's search off season records to see if we have any matches").
// Admin only, one side at a time.
//   GET  ?gender=M|F                                  → the side's working season, its weights and class years
//   GET  ?gender&first&last&school_id                 → what we may already have before making him:
//          onFile    this side's wrestlers with that name (open the profile instead of making a second one)
//          track     this season's Track roster lines at that school with that name and no profile (his line: linked)
//          prospects Middle School / Offseason Hub kids not linked yet whose name fits (linked when ticked)
//   POST { gender, first, last, school_id, class_year, weight, track_line?, prospects: [{ pool, prospect_id }] } → { id }
//          makes the profile (class year, this season's grade, projected weight, out of state from the school), puts him
//          on the school for this season (his Track line linked, else a roster line of our own, confirmed), opens his
//          school history, adds the name+school so later imports find him, links the ticked hub kids. Logged.
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { getWorkingSeason } from '@/lib/season-context'
import { WEIGHT_ORDER_BOYS, WEIGHT_ORDER_GIRLS } from '@/lib/hammerScore'
import { searchWrestlers, hitLine } from '@/lib/wrestlerSearch'
import { findProspectCandidates, loadUnlinkedProspects } from '@/lib/matchProspect'
import { hubTables, type HubGender } from '@/lib/hub'
import { logAdmin } from '@/lib/adminLog'

export const dynamic = 'force-dynamic'
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })
const side = (g: unknown) => (g === 'M' || g === 'F' ? g : null)
const letters = (s: string) => s.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '')
const clean = (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 60)
const GRADES = ['Fr', 'So', 'Jr', 'Sr'] as const
/** class of 2030 in the 2026-27 season (id 2027) = Fr */
const gradeOf = (classYear: number, seasonId: number) => GRADES[12 - (classYear - seasonId) - 9] ?? null

export async function GET(req: NextRequest) {
  if (!(await getAdminUser())) return bad('Forbidden', 403)
  const p = req.nextUrl.searchParams
  const g = side(p.get('gender'))
  if (!g) return bad('gender must be M or F')
  const season = await getWorkingSeason(g)
  const first = clean(p.get('first')), last = clean(p.get('last'))
  if (!first && !last) {
    return NextResponse.json({
      season: { id: season.id, label: season.label },
      weights: g === 'F' ? WEIGHT_ORDER_GIRLS : WEIGHT_ORDER_BOYS,
      classes: [0, 1, 2, 3].map(i => ({ year: season.id + i, grade: gradeOf(season.id + i, season.id) })),
    })
  }
  const db = createSupabaseAdmin()
  const name = `${first} ${last}`.trim()
  const key = letters(name)
  const schoolId = Number(p.get('school_id')) || null
  const T = g === 'F' ? 'girls_season_rosters' : 'boys_season_rosters'
  const [found, lines, pool] = await Promise.all([
    letters(name).length >= 3 ? searchWrestlers(db, name, g, { limit: 8 }) : Promise.resolve({ total: 0, rows: [] }),
    schoolId && last
      ? db.from(T).select('id, name, weight, grade').eq('season_id', season.id).eq('school_id', schoolId).is('wrestler_id', null).ilike('name', `%${last.replace(/[%_]/g, '')}%`)
      : Promise.resolve({ data: [], error: null }),
    first && last ? loadUnlinkedProspects(db, g) : Promise.resolve([]),
  ])
  // on file: the same name (a nickname or a letter off still shows: the header search's ranking), best first
  const onFile = found.rows.slice(0, 6).map(h => ({ id: h.id, name: h.name, line: hitLine(h), same: letters(h.name) === key }))
  const track = ((lines.data ?? []) as { id: string; name: string; weight: number | null; grade: string | null }[])
    .map(l => ({ ...l, same: letters(l.name) === key }))
    .filter(l => l.same || letters(l.name).endsWith(letters(last)))
  const prospects = first && last ? findProspectCandidates(name, pool) : []
  return NextResponse.json({ onFile, track, prospects })
}

export async function POST(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return bad('Forbidden', 403)
  const b = await req.json().catch(() => ({}))
  const g = side(b.gender)
  if (!g) return bad('gender must be M or F')
  const first = clean(b.first), last = clean(b.last)
  if (!first || !last) return bad('First and last name, please')
  const season = await getWorkingSeason(g)
  const classYear = Number(b.class_year)
  const grade = gradeOf(classYear, season.id)
  if (!grade) return bad(`Class year must be ${season.id}–${season.id + 3}`)
  const weights = g === 'F' ? WEIGHT_ORDER_GIRLS : WEIGHT_ORDER_BOYS
  const weight = b.weight == null || b.weight === '' ? null : Number(b.weight)
  if (weight != null && !weights.includes(weight)) return bad('Pick one of the weights')
  const db = createSupabaseAdmin()
  const schoolId = Number(b.school_id)
  const { data: school } = await db.from('schools').select('id, display_name, is_nj').eq('id', schoolId).maybeSingle()
  if (!school) return bad('Pick a school')
  const T = g === 'F' ? 'girls_season_rosters' : 'boys_season_rosters'
  const name = `${first} ${last}`

  // his Track line, if Kyle picked one: still this school's, this season's, and unlinked
  let trackLine: { id: string; name: string; pool_id: string | null } | null = null
  if (b.track_line) {
    const { data } = await db.from(T).select('id, name, school_id, season_id, wrestler_id, pool_id').eq('id', String(b.track_line)).maybeSingle()
    if (!data || data.school_id !== schoolId || data.season_id !== season.id) return bad("That Track line isn't this school's this season")
    if (data.wrestler_id) return bad('That Track line is already linked to a profile')
    trackLine = { id: data.id, name: data.name, pool_id: data.pool_id ?? null }
  }

  const now = new Date().toISOString()
  const { data: w, error } = await db.from('wrestlers').insert({
    first_name: first, last_name: last, gender: g, is_stub: false, is_oos: school.is_nj === false,
    graduation_year: classYear, grade, grade_confirmed_at: now, grade_confirmed_source: 'manual',
    ...(weight != null ? { projected_weight_class: weight } : {}),
  }).select('id').single()
  if (error || !w) return bad(`Profile not made: ${error?.message ?? 'unknown'}`, 500)
  const id = w.id as string
  const problems: string[] = []

  // this season's roster: his Track line linked, or a line of our own (Kyle's word, so confirmed; a later Track copy
  // with the same name keeps it, confirmed lines stay)
  if (trackLine) {
    const { error: e } = await db.from(T).update({ wrestler_id: id, match: 'wrestler', status: 'confirmed', review_reason: null, reviewed_at: now, reviewed_by: user.email ?? null }).eq('id', trackLine.id).is('wrestler_id', null)
    if (e) problems.push(`Track line: ${e.message}`)
    // and the line's entry in the roster pool (roster_grade_import), as scripts/tie_all_track_lines_20261204.mts does —
    // left untied, the integrity check flags it (Peter Velardi, 2026-12-10)
    if (trackLine.pool_id) {
      const { error: pe } = await db.from('roster_grade_import').update({ status: 'confirmed', wrestler_id: id, confirmed_by: user.email ?? null, confirmed_at: now }).eq('id', trackLine.pool_id).is('wrestler_id', null)
      if (pe) problems.push(`Roster pool: ${pe.message}`)
    }
  } else {
    const { error: e } = await db.from(T).insert({ season_id: season.id, school_id: schoolId, name, weight, grade, wrestler_id: id, match: 'wrestler', status: 'confirmed', reviewed_at: now, reviewed_by: user.email ?? null })
    if (e) problems.push(`Roster line: ${e.message}`)
  }
  const { error: hErr } = await db.from('wrestler_school_history').insert({ wrestler_id: id, school_id: schoolId, start_date: now.slice(0, 10), is_confirmed_transfer: false, created_via: 'initial' })
  if (hErr) problems.push(`School history: ${hErr.message}`)
  // later imports: this name at this school is him (and Track's spelling, when his line was picked)
  const aliases = [...new Set([name, trackLine?.name].filter((x): x is string => !!x))].map(raw_name => ({ raw_name, school_id: schoolId, wrestler_id: id }))
  const { error: aErr } = await db.from('wrestler_name_aliases').upsert(aliases, { onConflict: 'raw_name,school_id' })
  if (aErr) problems.push(`Name match: ${aErr.message}`)

  // the hub kids he was (Middle School pool or this side's Offseason list), with his class year
  const linked: string[] = []
  for (const k of (Array.isArray(b.prospects) ? b.prospects : []) as { pool: string; prospect_id: number }[]) {
    if (k.pool !== 'X' && k.pool !== g) { problems.push('A hub kid from the other side was skipped'); continue }
    const { data, error: e } = await db.from(hubTables(k.pool as HubGender).prospects).update({ wrestler_id: id, class_year: classYear })
      .eq('id', Number(k.prospect_id)).is('wrestler_id', null).select('first_name, last_name')
    if (e) problems.push(`Hub link: ${e.message}`)
    else if (!data?.length) problems.push('A hub kid was already linked to someone else')
    else linked.push(`${data[0].first_name} ${data[0].last_name}`)
  }

  await logAdmin(db, {
    admin_email: user.email ?? null, action: `wrestler_create_manual_${g === 'F' ? 'girls' : 'boys'}`, entity_type: 'wrestler', entity_id: id,
    details: { name, school_id: schoolId, school: school.display_name, class_year: classYear, grade, weight, season: season.id, track_line: trackLine?.id ?? null, hub_links: linked, problems },
  })
  return NextResponse.json({ id, linked, problems })
}
