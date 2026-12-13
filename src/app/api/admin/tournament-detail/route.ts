import { logAdmin } from '@/lib/adminLog'
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { createOosSchool, addOosAlias, isState } from '@/lib/oosSchool'
import { keepTournamentCodes } from '@/lib/tournamentCodes'
import { isAdminUser } from '@/lib/auth/isAdminUser'
import { ensureTournamentEvent, mirrorTournamentTeams } from '@/lib/tournamentSchedule'
import { projectTournaments } from '@/lib/tournamentProjection'
import { getWorkingSeason } from '@/lib/season-context'

export const dynamic = 'force-dynamic'

// GET /api/admin/tournament-detail?id={registry_id}
export async function GET(req: NextRequest) {
  const auth = await createSupabaseServer()
  const { data: { user } } = await auth.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!(await isAdminUser(user.id))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const registryId = req.nextUrl.searchParams.get('id')
  if (!registryId) return NextResponse.json({ error: 'id required' }, { status: 400 })

  const db = createSupabaseAdmin()

  const { data: reg, error: regErr } = await db
    .from('tournament_registry')
    .select('*')
    .eq('id', registryId)
    .single()

  if (regErr || !reg) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const tid = reg.in_season_tournament_id as string | null
  const regGender = (reg as any).gender as 'M' | 'F' | 'both' | null
  const isGirls   = regGender === 'F'
  const istTable          = isGirls ? 'in_season_tournaments_girls'              : 'in_season_tournaments'
  const participantsTable = isGirls ? 'in_season_tournament_participants_girls'  : 'in_season_tournament_participants'
  const seedsTable        = isGirls ? 'in_season_tournament_seeds_girls'         : 'in_season_tournament_seeds'
  const boutTable         = isGirls ? 'tournament_bouts_girls'                   : 'tournament_bouts'

  if (!tid) {
    return NextResponse.json({
      registry: reg,
      tournament: null,
      participants: [],
      seeds: [],
      placements: [],
      team_scores: [],
      bout_count: 0,
    })
  }

  const [tourRes, participantsRes, seedsRes, placementsRes, scoresRes, boutsRes] = await Promise.all([
    db.from(istTable).select('*').eq('id', tid).single(),
    db
      .from(participantsTable)
      .select('id, school_id, added_via, schools(id, display_name)')
      .eq('in_season_tournament_id', tid)
      .order('school_id'),
    db
      .from(seedsTable)
      .select('*')
      .eq('in_season_tournament_id', tid)
      .order('weight_class')
      .order('seed'),
    db
      .from('tournament_placements')
      .select('*')
      .eq('in_season_tournament_id', tid)
      .order('weight_class')
      .order('place'),
    db
      .from('in_season_tournament_team_scores')
      .select('*')
      .eq('tournament_id', tid)
      .order('place'),
    db
      .from(boutTable)
      .select('id', { count: 'exact', head: true })
      .eq('in_season_tournament_id', tid),
  ])

  // the data line (Kyle 2026-12-03: on the Overview under point value): who wrestled in it once it has bouts (the
  // Hub's tournament_strength_report), else projected from its teams (src/lib/tournamentProjection.ts)
  const g: 'M' | 'F' = isGirls ? 'F' : 'M'
  const seasonLabel = (tourRes.data as { season?: string } | null)?.season ?? null
  const { data: seasonRow } = seasonLabel ? await db.from('seasons').select('id').eq('year_label', seasonLabel).maybeSingle() : { data: null }
  let data_line: Record<string, unknown> | null = null
  if (seasonRow) {
    // projected only for the working season's tournaments with no bouts and no placements; past seasons and
    // placements-only events keep what was wrestled (code review 2026-12-03)
    const working = seasonLabel === (await getWorkingSeason(g)).label
    if (working && !(boutsRes.count ?? 0) && !(placementsRes.data ?? []).length) data_line = (await projectTournaments(g, seasonRow.id, [tid], db).catch(() => new Map())).get(tid) ?? null
    else {
      const { data: st } = await db.rpc('tournament_strength_report', { p_season: seasonLabel, p_postseason_season_id: seasonRow.id - 1, p_gender: g })
      const r = ((st ?? []) as { tournament_id: string; district_champs: number; region_top4: number; state_qualifiers: number; total_nj_wrestlers: number }[]).find(x => x.tournament_id === tid)
      if (r) data_line = { teams: (participantsRes.data ?? []).length, wrestlers: r.total_nj_wrestlers, district_champs: r.district_champs, region_top4: r.region_top4, state_qualifiers: r.state_qualifiers, state_placers: null, projected: false }
    }
  }

  return NextResponse.json({
    registry: reg,
    tournament: tourRes.data ?? null,
    participants: participantsRes.data ?? [],
    seeds: seedsRes.data ?? [],
    placements: placementsRes.data ?? [],
    team_scores: scoresRes.data ?? [],
    bout_count: boutsRes.count ?? 0,
    data_line,
  })
}

// PATCH /api/admin/tournament-detail — update registry + tournament fields
export async function PATCH(req: NextRequest) {
  const auth = await createSupabaseServer()
  const { data: { user } } = await auth.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!(await isAdminUser(user.id))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const body = await req.json()
  const { registry_id, in_season_tournament_id, gender: patchGender, ...fields } = body

  if (!registry_id) return NextResponse.json({ error: 'registry_id required' }, { status: 400 })

  const db = createSupabaseAdmin()
  const patchIstTable = patchGender === 'F' ? 'in_season_tournaments_girls' : 'in_season_tournaments'

  const regFields: Record<string, unknown> = {}
  const tourFields: Record<string, unknown> = {}

  const REG_COLS = ['name', 'date_start', 'date_end', 'point_value', 'event_type', 'notes', 'imported']
  const TOUR_COLS = ['name', 'start_date', 'end_date', 'location', 'tournament_type', 'source_format', 'point_value', 'kind']

  for (const [k, v] of Object.entries(fields)) {
    if (REG_COLS.includes(k)) regFields[k] = v
    if (TOUR_COLS.includes(k)) tourFields[k] = v
  }
  // a dual tournament is a tournament of that kind (Kyle 2026-12-02)
  if (fields.event_type === 'tournament' || fields.event_type === 'dual_tournament') tourFields.kind = fields.event_type

  const saves: PromiseLike<unknown>[] = []

  // the Overview's Save sends the point value every time: only a changed one becomes Kyle's (the scale then leaves it)
  if ('point_value' in regFields) {
    const { data: cur } = await db.from('tournament_registry').select('point_value').eq('id', registry_id).maybeSingle()
    if (cur && cur.point_value !== regFields.point_value) saves.push(db.from('tournament_registry').update({ point_value_auto: false }).eq('id', registry_id).then(() => {}, () => {}))
  }

  if (Object.keys(regFields).length > 0) {
    saves.push(
      db.from('tournament_registry').update(regFields).eq('id', registry_id).then(r => {
        if (r.error) throw new Error(r.error.message)
      })
    )
  }

  if (in_season_tournament_id && Object.keys(tourFields).length > 0) {
    saves.push(
      db.from(patchIstTable).update(tourFields).eq('id', in_season_tournament_id).then(r => {
        if (r.error) throw new Error(r.error.message)
      })
    )
  }

  await Promise.all(saves.map(s => Promise.resolve(s)))
  // the schedule follows the Hub's name, dates and kind
  if (in_season_tournament_id && ['name', 'start_date', 'end_date', 'kind'].some(k => k in tourFields)) await ensureTournamentEvent(db, patchGender === 'F' ? 'girls' : 'boys', in_season_tournament_id)
  return NextResponse.json({ ok: true })
}

// POST /api/admin/tournament-detail — seed/participant/placement upsert + create/link
export async function POST(req: NextRequest) {
  const auth = await createSupabaseServer()
  const { data: { user } } = await auth.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!(await isAdminUser(user.id))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const body = await req.json()
  const { action, in_season_tournament_id, gender: postGender } = body

  const db = createSupabaseAdmin()

  // ── Create a new in_season_tournament and link it to the registry row ──
  // ── Inactive for this season (Kyle 2026-12-13): the record stays; off the public list and schedule, no tasks ──
  // in state / out of state, set by hand on the Overview (Kyle 2026-12-13: one was listed out of state with a NJ
  // address). The three places that say it are set together: the tournament's is_oos and type, and the registry's state
  if (action === 'set_oos') {
    if (!in_season_tournament_id) return NextResponse.json({ error: 'in_season_tournament_id required' }, { status: 400 })
    const girls = postGender === 'F', T = girls ? 'in_season_tournaments_girls' : 'in_season_tournaments'
    const on = body.on === true
    const { error } = await db.from(T).update({ is_oos: on, tournament_type: on ? 'outside' : 'inside' }).eq('id', in_season_tournament_id)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    const { data: regs } = await db.from('tournament_registry').select('id, state').eq('in_season_tournament_id', in_season_tournament_id)
    for (const r of regs ?? []) {
      const state = on ? (r.state && r.state !== 'NJ' ? r.state : 'OOS') : 'NJ'
      const e = (await db.from('tournament_registry').update({ state }).eq('id', r.id)).error
      if (e) return NextResponse.json({ error: e.message }, { status: 500 })
    }
    await ensureTournamentEvent(db, girls ? 'girls' : 'boys', in_season_tournament_id).catch(() => {})
    await logAdmin(db, { admin_email: user.email ?? null, action: on ? 'tournament_marked_out_of_state' : 'tournament_marked_in_state', entity_type: T, entity_id: in_season_tournament_id })
    return NextResponse.json({ ok: true })
  }

  // complete: marked by hand when everything for the tournament is in (Kyle 2026-12-13)
  if (action === 'set_complete') {
    if (!in_season_tournament_id) return NextResponse.json({ error: 'in_season_tournament_id required' }, { status: 400 })
    const T = postGender === 'F' ? 'in_season_tournaments_girls' : 'in_season_tournaments'
    const on = body.on !== false, now = new Date().toISOString()
    const { error } = await db.from(T).update({ completed_at: on ? now : null, completed_by: on ? user.email ?? null : null }).eq('id', in_season_tournament_id)
    if (error) return NextResponse.json({ error: /completed_/.test(error.message) ? 'Run docs/migrations/20261213_tournament_completed.sql in the Supabase SQL editor first.' : error.message }, { status: 500 })
    await logAdmin(db, { admin_email: user.email ?? null, action: on ? 'tournament_marked_complete' : 'tournament_marked_incomplete', entity_type: T, entity_id: in_season_tournament_id })
    return NextResponse.json({ ok: true, completed_at: on ? now : null })
  }

  if (action === 'set_inactive') {
    if (!in_season_tournament_id) return NextResponse.json({ error: 'in_season_tournament_id required' }, { status: 400 })
    const girls = postGender === 'F'
    const T = girls ? 'in_season_tournaments_girls' : 'in_season_tournaments', evT = `${girls ? 'girls' : 'boys'}_schedule_events`
    const on = body.on !== false, now = new Date().toISOString()
    const { error } = await db.from(T).update({ inactive_at: on ? now : null, inactive_by: on ? user.email ?? null : null }).eq('id', in_season_tournament_id)
    if (error) return NextResponse.json({ error: /inactive_/.test(error.message) ? 'Run docs/migrations/20261213_tournament_inactive.sql in the Supabase SQL editor first.' : error.message }, { status: 500 })
    // its schedule event: hidden while inactive (so it is off the schedule and no Seed / Results task is made); back on
    // only if this is what hid it
    const REASON = 'inactive this season (Tournament Hub)'
    if (on) await db.from(evT).update({ status: 'hidden', reason: REASON, decided_by: user.email ?? null, decided_at: now, updated_at: now }).eq('tournament_id', in_season_tournament_id).eq('status', 'pushed')
    else await db.from(evT).update({ status: 'pushed', reason: null, pushed_at: now, decided_by: user.email ?? null, decided_at: now, updated_at: now }).eq('tournament_id', in_season_tournament_id).eq('status', 'hidden').eq('reason', REASON)
    await logAdmin(db, { admin_email: user.email ?? null, action: on ? 'tournament_marked_inactive' : 'tournament_marked_active', entity_type: T, entity_id: in_season_tournament_id })
    return NextResponse.json({ ok: true, inactive_at: on ? now : null })
  }

  if (action === 'create_and_link') {
    const { registry_id } = body
    if (!registry_id) return NextResponse.json({ error: 'registry_id required' }, { status: 400 })

    const { data: reg, error: regErr } = await db
      .from('tournament_registry').select('*').eq('id', registry_id).single()
    if (regErr || !reg) return NextResponse.json({ error: 'Registry row not found' }, { status: 404 })

    const createTable = (reg as any).gender === 'F' ? 'in_season_tournaments_girls' : 'in_season_tournaments'
    const { data: created, error: createErr } = await db
      .from(createTable)
      .insert({
        name:       reg.name,
        start_date: reg.date_start ?? new Date().toISOString().slice(0, 10),
        end_date:   reg.date_end ?? null,
        season:     reg.season,
      })
      .select('id')
      .single()
    if (createErr) return NextResponse.json({ error: createErr.message }, { status: 500 })

    const { error: linkErr } = await db
      .from('tournament_registry')
      .update({ in_season_tournament_id: created.id, imported: true })
      .eq('id', registry_id)
    if (linkErr) return NextResponse.json({ error: linkErr.message }, { status: 500 })
    await ensureTournamentEvent(db, (reg as { gender?: string }).gender === 'F' ? 'girls' : 'boys', created.id)   // set up = on the schedule

    return NextResponse.json({ ok: true, in_season_tournament_id: created.id })
  }

  // ── Link an existing in_season_tournament to a registry row ──
  if (action === 'link_existing') {
    const { registry_id, existing_tournament_id } = body
    if (!registry_id || !existing_tournament_id)
      return NextResponse.json({ error: 'registry_id and existing_tournament_id required' }, { status: 400 })
    const { error } = await db
      .from('tournament_registry')
      .update({ in_season_tournament_id: existing_tournament_id, imported: true })
      .eq('id', registry_id)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ ok: true })
  }

  if (!in_season_tournament_id) return NextResponse.json({ error: 'in_season_tournament_id required' }, { status: 400 })

  const postIsGirls       = postGender === 'F'
  const postSeedsTable    = postIsGirls ? 'in_season_tournament_seeds_girls'        : 'in_season_tournament_seeds'
  const postPartTable     = postIsGirls ? 'in_season_tournament_participants_girls'  : 'in_season_tournament_participants'
  const postBoutTable     = postIsGirls ? 'tournament_bouts_girls'                  : 'tournament_bouts'

  if (action === 'save_seeds') {
    const seeds: Array<{ weight_class: number; seed: number; wrestler_name_raw: string; school_name_raw: string }> = body.seeds ?? []
    await db.from(postSeedsTable).delete().eq('in_season_tournament_id', in_season_tournament_id)
    if (seeds.length > 0) {
      const rows = seeds.map(s => ({ ...s, in_season_tournament_id }))
      const { error } = await db.from(postSeedsTable).insert(rows)
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    }
    return NextResponse.json({ ok: true, count: seeds.length })
  }

  if (action === 'add_participant') {
    const { school_id } = body
    if (!school_id) return NextResponse.json({ error: 'school_id required' }, { status: 400 })
    const { error } = await db.from(postPartTable).upsert(
      { in_season_tournament_id, school_id, added_via: 'manual' },
      { onConflict: 'in_season_tournament_id,school_id' }
    )
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    await mirrorTournamentTeams(db, postIsGirls ? 'girls' : 'boys', in_season_tournament_id)   // the schedule shows the Schools list
    return NextResponse.json({ ok: true })
  }

  // a school from outside NJSIAA that isn't on file yet (Schools tab): made with its state, then put on the team list
  if (action === 'add_oos_participant') {
    const name = String(body.name ?? '').trim(), state = String(body.state ?? '').toUpperCase()
    if (name.length < 2) return NextResponse.json({ error: 'School name required' }, { status: 400 })
    if (!isState(state)) return NextResponse.json({ error: 'Choose the state' }, { status: 400 })
    let school: { id: number; display_name: string }
    try { school = await createOosSchool(db, name, state) } catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 }) }
    const { error } = await db.from(postPartTable).upsert(
      { in_season_tournament_id, school_id: school.id, added_via: 'manual' },
      { onConflict: 'in_season_tournament_id,school_id' }
    )
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    await mirrorTournamentTeams(db, postIsGirls ? 'girls' : 'boys', in_season_tournament_id)
    return NextResponse.json({ ok: true, school })
  }

  // a pasted team list (Schools tab): every school picked there goes on in one write
  if (action === 'add_participants') {
    const ids = [...new Set<number>((Array.isArray(body.school_ids) ? body.school_ids : []).map(Number).filter((n: number) => Number.isInteger(n) && n > 0))]
    const codes = ((Array.isArray(body.codes) ? body.codes : []) as { code?: unknown; school_id?: unknown }[]).map(c => ({ alias: String(c.code ?? '').trim(), school_id: Number(c.school_id) }))
    // schools from other states that aren't on file: each made with its state ("Name (ST)"), the name as pasted kept as its alias
    const fresh = ((Array.isArray(body.new_oos) ? body.new_oos : []) as { name?: unknown; state?: unknown; printed?: unknown; code?: unknown }[])
      .map(n => ({ name: String(n.name ?? '').trim(), state: String(n.state ?? '').toUpperCase(), printed: String(n.printed ?? '').trim(), code: String(n.code ?? '').trim() }))
    const badNew = fresh.filter(n => n.name.length < 2 || !isState(n.state))
    if (badNew.length) return NextResponse.json({ error: `Give every new school a name and a state (${badNew.map(n => n.name || '?').join(', ')})` }, { status: 400 })
    if (!ids.length && !fresh.length) return NextResponse.json({ error: 'school_ids required' }, { status: 400 })
    const { data: before } = await db.from('schools').select('id').eq('is_nj', false).limit(100000)
    const wasOnFile = new Set((before ?? []).map(r => r.id as number))
    let created = 0
    for (const n of fresh) {
      let school: { id: number; display_name: string }
      try { school = await createOosSchool(db, n.name, n.state) } catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 }) }
      if (!wasOnFile.has(school.id)) { created++; wasOnFile.add(school.id) }
      if (n.printed && n.printed !== n.name) await addOosAlias(db, `${n.printed} (${n.state})`, school.id, school.display_name)
      if (!ids.includes(school.id)) ids.push(school.id)
      if (n.code) codes.push({ alias: n.code, school_id: school.id })
    }
    const { data: have } = await db.from(postPartTable).select('school_id').eq('in_season_tournament_id', in_season_tournament_id)
    const on = new Set((have ?? []).map(r => r.school_id as number))
    const add = ids.filter(id => !on.has(id))
    if (add.length) {
      const { error } = await db.from(postPartTable).insert(add.map(school_id => ({ in_season_tournament_id, school_id, added_via: 'manual' })))
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    }
    await mirrorTournamentTeams(db, postIsGirls ? 'girls' : 'boys', in_season_tournament_id)
    // Flo's Teams page lists each school's bracket code: kept for this tournament only, so its bracket's initials
    // match on their own (src/lib/tournamentCodes.ts)
    const all = codes.filter(c => ids.includes(c.school_id)).map(c => ({ code: c.alias, school_id: c.school_id }))
    // a code two teams in this paste share is kept for neither: it is picked on the Seed step
    const shared = new Set(all.filter(c => all.some(x => x.code === c.code && x.school_id !== c.school_id)).map(c => c.code))
    const pairs = all.filter(c => !shared.has(c.code))
    const kept = await keepTournamentCodes(db, postIsGirls ? 'F' : 'M', in_season_tournament_id, pairs)
    const codesKept = kept.ready ? pairs.length - kept.taken.length : 0
    kept.taken = [...new Set([...kept.taken, ...shared])]
    return NextResponse.json({ ok: true, added: add.length, already: ids.length - add.length, created, codes: codesKept, codesSaved: kept.saved, codesTaken: kept.taken, codesOff: !kept.ready && pairs.length > 0 })
  }

  if (action === 'remove_participant') {
    const { school_id } = body
    await db.from(postPartTable)
      .delete()
      .eq('in_season_tournament_id', in_season_tournament_id)
      .eq('school_id', school_id)
    await mirrorTournamentTeams(db, postIsGirls ? 'girls' : 'boys', in_season_tournament_id)
    return NextResponse.json({ ok: true })
  }

  if (action === 'sync_participants_from_bouts') {
    const { data: boutRows, error: boutErr } = await db
      .from(postBoutTable)
      .select('wrestler1_school_id, wrestler2_school_id')
      .eq('in_season_tournament_id', in_season_tournament_id)
    if (boutErr) return NextResponse.json({ error: boutErr.message }, { status: 500 })
    const schoolIds = new Set<number>()
    for (const row of boutRows ?? []) {
      if (row.wrestler1_school_id) schoolIds.add(row.wrestler1_school_id)
      if (row.wrestler2_school_id) schoolIds.add(row.wrestler2_school_id)
    }
    if (schoolIds.size > 0) {
      const rows = [...schoolIds].map(school_id => ({ in_season_tournament_id, school_id, added_via: 'manual' }))
      const { error } = await db.from(postPartTable).upsert(rows, { onConflict: 'in_season_tournament_id,school_id' })
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    }
    await mirrorTournamentTeams(db, postIsGirls ? 'girls' : 'boys', in_season_tournament_id)
    return NextResponse.json({ ok: true, synced: schoolIds.size })
  }

  if (action === 'save_placements') {
    const placements: Array<{ weight_class: number; place: number; wrestler_name_raw: string; school_name_raw: string; school_id: number | null; wrestler_id: string | null }> = body.placements ?? []
    await db.from('tournament_placements').delete().eq('in_season_tournament_id', in_season_tournament_id)
    if (placements.length > 0) {
      const rows = placements.map(p => ({ ...p, in_season_tournament_id }))
      const { error } = await db.from('tournament_placements').insert(rows)
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    }
    return NextResponse.json({ ok: true, count: placements.length })
  }

  return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
}
