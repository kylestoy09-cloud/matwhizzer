// Roster Import (preseason step 3): this season's Track rosters against last season's rollover. Admin only.
// src/lib/trackIntake/rosterReview.ts has the rules.
//   GET  ?side=boys|girls  → every school's roster loads, the rows to review, each school's missing wrestlers
//   POST { side, action: 'load', rosters }  → matches and saves a file (a school read again: confirmed rows stay,
//          the rest are matched again; names not on the new copy are kept)
//   POST { side, action: 'resolve', id, pick: { kind: 'wrestler' | 'pool', id } | 'new', grade: 'track' | 'ours' }
//          → a picked wrestler at another school is logged as a transfer (src/lib/logTransfer.ts)
//   POST { side, action: 'accept-new', schoolId? }  → every new name with nothing suggested, stored as new
//   POST { side, action: 'dismiss', id }   → drops one row of the import (not a wrestler: Track's line only)
//   POST { side, action: 'recheck' }       → every line not settled by Kyle sorted again with today's rules (the hub kids,
//          last season's rosters at other schools, brand-new names stored); no new round
//   POST { side, action: 'resolve', id, pick: { kind: 'prospect', id, pool } } → a hub kid: the line is linked to him and
//          his class year set from Track's grade
//   POST { side, action: 'gender', id, gender }  → Track had the wrong gender on the line (a boy listed F): the line takes
//          the side's gender and is sorted again with its school (Kyle 2026-11-28)
//   POST { side, action: 'confirm-prospects' }  → every line whose only suggestion is one hub kid whose class year AND
//          place fit (his club is in this town, or other kids from it wrestle here); the rest Kyle looks at
import { logAdmin } from '@/lib/adminLog'
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { getPreviousSeason, getWorkingSeason } from '@/lib/season-context'
import { fetchAllRows } from '@/lib/fetchAllRows'
import { schoolIdsOfWrestlers } from '@/lib/hubSchools'
import { logTransfer } from '@/lib/logTransfer'
import { personKey, type TrackRoster } from '@/lib/trackIntake/rosters'
import { loadOurData, type Side } from '@/lib/trackIntake/teamReview'
import { planRosters, varsityIn, type PlannedRow, type Suggestion } from '@/lib/trackIntake/rosterReview'
import { hubTables, type HubGender } from '@/lib/hub'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

type Row = {
  id: string; season_id: number; school_id: number; name: string; weight: number | null; grade: string | null; track_gender: string | null
  eligible: string | null; record: string | null; wrestler_id: string | null; pool_id: string | null; match: 'wrestler' | 'pool' | 'new'
  expected_grade: string | null; varsity_last: boolean; last_weight: number | null; status: 'confirmed' | 'review'; review_reason: string | null
  suggestions: Suggestion[]; round: number; first_seen: string; last_seen: string; reviewed_by: string | null
  prospect_id?: number | null; prospect_pool?: string | null
}
const sideOf = (v: unknown): Side | null => (v === 'boys' || v === 'girls' ? v : null)
const split = (name: string) => { const p = name.trim().split(/\s+/); return { first: p[0] ?? '', last: p.slice(1).join(' ') } }

export async function GET(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const side = sideOf(req.nextUrl.searchParams.get('side'))
  if (!side) return NextResponse.json({ error: 'side must be boys or girls' }, { status: 400 })
  const season = await getWorkingSeason(side === 'boys' ? 'M' : 'F')
  const db = createSupabaseAdmin()
  const probe = await db.from(`${side}_season_rosters`).select('id').limit(1)
  if (probe.error) return NextResponse.json({ migrationPending: true, season, error: probe.error.message })
  return NextResponse.json({ season, ...(await state(db, side, season.id)) })
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function state(db: any, side: Side, seasonId: number) {
  const [rows, loads] = await Promise.all([
    fetchAllRows<Row>((f, t) => db.from(`${side}_season_rosters`).select('*').eq('season_id', seasonId).order('id').range(f, t)),
    fetchAllRows<{ id: number; school_id: number; track_team: string; round: number; listed: number; missing: { id: string; name: string; grade: string | null; kind: string }[]; loaded_at: string }>((f, t) => db.from(`${side}_roster_loads`).select('*').eq('season_id', seasonId).order('id').range(f, t)),
  ])
  if (rows.error || loads.error) return { error: (rows.error ?? loads.error)!.message }
  const our = await loadOurData(db, side, seasonId)
  const latest = new Map<number, (typeof loads.data)[number]>()
  for (const l of loads.data) latest.set(l.school_id, l)
  // a missing wrestler resolved since the load (picked on another roster, a transfer) isn't missing any more
  const placed = new Set(rows.data.map(r => r.wrestler_id).concat(rows.data.map(r => r.pool_id)).filter(Boolean))
  const schools = [...latest.values()].map(l => {
    const mine = rows.data.filter(r => r.school_id === l.school_id)
    return {
      schoolId: l.school_id, name: our.schools.get(l.school_id)?.name ?? l.track_team, team: l.track_team, round: l.round, loadedAt: l.loaded_at,
      listed: l.listed, confirmed: mine.filter(r => r.status === 'confirmed').length, review: mine.filter(r => r.status === 'review').length,
      shown: mine.filter(r => r.status === 'confirmed' && r.wrestler_id && r.varsity_last).length,
      dropped: mine.filter(r => r.last_seen < l.loaded_at).length,
      missing: l.missing.filter(m => !placed.has(m.id)),
    }
  }).sort((a, b) => a.name.localeCompare(b.name))
  const review = rows.data.filter(r => r.status === 'review').map(r => ({ ...r, schoolName: our.schools.get(r.school_id)?.name ?? '' })).sort((a, b) => a.schoolName.localeCompare(b.schoolName) || a.name.localeCompare(b.name))
  // every school on the NJSIAA district list must have a roster (Kyle 2026-11-28): the district schools with none yet
  const noRoster = [...our.district.keys()].filter(id => our.programs.has(id) && !our.inactive.has(id) && !latest.has(id)).map(id => ({ id, name: our.schools.get(id)?.name ?? `school ${id}`, district: our.district.get(id)! })).sort((a, b) => a.name.localeCompare(b.name))
  return { schools, review, total: rows.data.length, noRoster, districtSchools: [...our.district.keys()].filter(id => our.programs.has(id) && !our.inactive.has(id)).length }
}

export async function POST(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = await req.json()
  const side = sideOf(body.side)
  if (!side) return NextResponse.json({ error: 'side must be boys or girls' }, { status: 400 })
  const g = side === 'boys' ? 'M' : 'F'
  const season = await getWorkingSeason(g)
  const prev = await getPreviousSeason(season)
  const db = createSupabaseAdmin()
  const table = `${side}_season_rosters`
  const who = user.email ?? null
  const now = new Date().toISOString()
  const fail = (m: string, status = 500) => NextResponse.json({ error: m }, { status })

  // a new name stored as a Track roster player, so match uploads find its grade (src/lib/rosterGradeSuggest.ts)
  const storePlayer = async (r: { name: string; weight: number | null; grade: string | null; school_id: number }, team: string, round: number) => {
    if (!r.grade) return null
    const { first, last } = split(r.name)
    const { data, error } = await db.from('roster_grade_import').insert({
      school_name_raw: team, first_name_raw: first, last_name_raw: last, weight_class: r.weight, grade: r.grade, school_id: r.school_id,
      status: 'no_match', import_batch: `${now.slice(0, 10)}_track_roster_r${round}`, season_id: season.id, gender: g,
    }).select('id').single()
    if (error) throw new Error(`roster_grade_import: ${error.message}`)
    return data.id as string
  }
  // a hub kid: his class year from Track's grade (Fr in 2026-27 = class of 2030), logged with the old one
  const linkProspect = async (row: Row, prospectId: number, pool: string): Promise<string | null> => {
    if (!['M', 'F', 'X'].includes(pool)) return 'Bad hub list'
    if (pool !== 'X' && pool !== g) return 'That hub list is the other side'
    const T = hubTables(pool as HubGender)
    const { data: k, error } = await db.from(T.prospects).select('id, class_year').eq('id', prospectId).maybeSingle()
    if (error) return error.message
    if (!k) return 'No such hub kid'
    const n = ({ Fr: 9, So: 10, Jr: 11, Sr: 12 } as Record<string, number>)[row.grade ?? '']
    if (n) {
      const cy = season.id + (12 - n)
      if (k.class_year !== cy) { const { error: e } = await db.from(T.prospects).update({ class_year: cy }).eq('id', prospectId); if (e) return e.message }
      await logAdmin(db, { admin_email: who, action: `season_roster_link_prospect_${side}`, details: { line: row.id, name: row.name, prospectId, pool, classYearWas: k.class_year, classYear: cy } })
    }
    return null
  }
  // an exact match whose grade we didn't have: Track's fills it (never over a grade we have)
  const fillGrade = async (wrestlerId: string, grade: string | null) => {
    if (!grade) return
    await db.from('wrestlers').update({ grade, grade_confirmed_at: now, grade_confirmed_source: 'roster_upload' }).eq('id', wrestlerId).is('grade', null)
  }

  try {
    switch (body.action) {
      case 'recheck':
      case 'load': {
        const recheck = body.action === 'recheck'
        const have = (await fetchAllRows<Row>((f, t) => db.from(table).select('*').eq('season_id', season.id).order('id').range(f, t))).data
        let rosters = (body.rosters ?? []) as TrackRoster[]
        if (recheck) {
          // the rosters as loaded: each school's lines (its Track team name from its newest load)
          const { data: lds } = await db.from(`${side}_roster_loads`).select('school_id, track_team, loaded_at').eq('season_id', season.id).order('loaded_at').limit(50000)
          const teamOf = new Map((lds ?? []).map((l: { school_id: number; track_team: string }) => [l.school_id, l.track_team]))
          const by = new Map<number, TrackRoster>()
          for (const r of have) { const t = by.get(r.school_id) ?? { team: teamOf.get(r.school_id) ?? '', rows: [] }; t.rows.push({ name: r.name, eligible: r.eligible ?? '', weight: r.weight, gender: r.track_gender ?? g, grade: r.grade, record: r.record ?? '' }); by.set(r.school_id, t) }
          rosters = [...by.values()].filter(r => r.team)
          // one school only (a line fixed by hand, e.g. its gender): its roster, sorted again
          if (body.schoolId != null) { const one = by.get(Number(body.schoolId)); rosters = one && one.team ? [one] : [] }
        }
        if (!rosters.length) return fail('No rosters in the file', 400)
        const our = await loadOurData(db, side, season.id)
        const loadedElsewhere = new Map<string, { schoolId: number; name: string }[]>()
        for (const r of have) { const k = personKey(r.name); loadedElsewhere.set(k, [...(loadedElsewhere.get(k) ?? []), { schoolId: r.school_id, name: r.name }]) }
        const plan = await planRosters(db, side, season, prev.label, rosters, our, loadedElsewhere)
        const { data: priorLoads } = await db.from(`${side}_roster_loads`).select('school_id, round').eq('season_id', season.id).limit(50000)
        // every write in batches (Kyle 2026-11-28: "will the roster import be too much too?" — the first load, 260 schools,
        // took 2.5 minutes one write at a time, and a second round would re-save ~9,600 lines one by one)
        let inserted = 0, updated = 0
        const writes: Record<string, unknown>[] = []                   // the season roster lines (new or read again)
        const players: { line: Record<string, unknown>; row: Record<string, unknown> }[] = []   // new names to store
        const grades = new Map<string, string[]>()                      // grade → our wrestlers to fill (where empty)
        const loadRows: Record<string, unknown>[] = []
        for (const sp of plan.schools) {
          const round = Math.max(0, ...(priorLoads ?? []).filter(l => l.school_id === sp.schoolId).map(l => l.round)) + 1
          const mine = new Map(have.filter(r => r.school_id === sp.schoolId).map(r => [r.name, r]))
          for (const p of sp.rows) {
            const old = mine.get(p.row.name)
            // settled by Kyle: kept (an automatic match is sorted again)
            if (old?.status === 'confirmed' && old.reviewed_by) {
              // settled before: Track's current weight / grade / record; the match stays
              writes.push({ ...old, weight: p.row.weight, grade: p.row.grade, record: p.row.record || null, eligible: p.row.eligible || null, last_seen: now })
              updated++; continue
            }
            const line: Record<string, unknown> = old
              // a name stored before keeps its stored player (no second copy)
              ? { ...old, ...rowFields(p), ...(old.pool_id && p.match === 'new' ? { pool_id: old.pool_id } : {}), last_seen: recheck ? old.last_seen : now }
              : { ...rowFields(p), season_id: season.id, school_id: sp.schoolId, name: p.row.name, round, first_seen: now, last_seen: now }
            if (old) updated++; else inserted++
            if (p.status === 'confirmed' && p.match === 'new' && p.row.grade && !line.pool_id) {
              const { first, last } = split(p.row.name)
              players.push({ line, row: { school_name_raw: sp.team, first_name_raw: first, last_name_raw: last, weight_class: p.row.weight, grade: p.row.grade, school_id: sp.schoolId, status: 'no_match', import_batch: `${now.slice(0, 10)}_track_roster_r${round}`, season_id: season.id, gender: g } })
            }
            if (p.status === 'confirmed' && p.wrestlerId && p.row.grade) grades.set(p.row.grade, [...(grades.get(p.row.grade) ?? []), p.wrestlerId])
            writes.push(line)
          }
          if (!recheck) loadRows.push({ season_id: season.id, school_id: sp.schoolId, track_team: sp.team, round, listed: sp.rows.length, missing: sp.missing, loaded_by: who })
        }
        // new names → stored Track roster players; each line keeps its player's id (matched by school + name)
        for (let i = 0; i < players.length; i += 500) {
          const chunk = players.slice(i, i + 500)
          const { data, error } = await db.from('roster_grade_import').insert(chunk.map(c => c.row)).select('id, school_id, first_name_raw, last_name_raw')
          if (error) return fail(`roster_grade_import: ${error.message}`)
          const idOf = new Map((data ?? []).map((d: { id: string; school_id: number; first_name_raw: string; last_name_raw: string }) => [`${d.school_id}|${d.first_name_raw}|${d.last_name_raw}`, d.id]))
          for (const c of chunk) c.line.pool_id = idOf.get(`${c.row.school_id}|${c.row.first_name_raw}|${c.row.last_name_raw}`) ?? null
        }
        // Track's grade fills our wrestlers' empty grades (never over one we have)
        for (const [grade, ids] of grades) for (let i = 0; i < ids.length; i += 300) {
          const { error } = await db.from('wrestlers').update({ grade, grade_confirmed_at: now, grade_confirmed_source: 'roster_upload' }).in('id', ids.slice(i, i + 300)).is('grade', null)
          if (error) return fail(`wrestlers: ${error.message}`)
        }
        // lines read again (they have an id: every column sent) apart from new lines (no id): a batch mixing the two
        // would send a null id for the new ones
        const again = writes.filter(w => w.id), fresh = writes.filter(w => !w.id)
        for (let i = 0; i < again.length; i += 500) {
          const { error } = await db.from(table).upsert(again.slice(i, i + 500), { onConflict: 'id' })
          if (error) return fail(error.message)
        }
        for (let i = 0; i < fresh.length; i += 500) {
          const { error } = await db.from(table).insert(fresh.slice(i, i + 500))
          if (error) return fail(error.message)
        }
        for (let i = 0; i < loadRows.length; i += 500) {
          const { error } = await db.from(`${side}_roster_loads`).insert(loadRows.slice(i, i + 500))
          if (error) return fail(error.message)
        }
        await logAdmin(db, { admin_email: who, action: `season_roster_load_${side}`, details: { schools: plan.schools.length, inserted, updated, unmatched: plan.unmatchedTeams.map(u => u.team) } })
        return NextResponse.json({ inserted, updated, unmatchedTeams: plan.unmatchedTeams, ...(await state(db, side, season.id)) })
      }
      case 'resolve': {
        const { data: r, error } = await db.from(table).select('*').eq('id', body.id).maybeSingle()
        if (error) return fail(error.message)
        if (!r) return fail('No such row', 404)
        const row = r as Row
        const patch: Record<string, unknown> = { status: 'confirmed', review_reason: null, reviewed_at: now, reviewed_by: who }
        let note = ''
        if (body.pick === 'new') {
          Object.assign(patch, { match: 'new', wrestler_id: null, expected_grade: null, varsity_last: false, last_weight: null, pool_id: row.pool_id ?? await storePlayer(row, String(row.school_id), row.round) })
        } else if (body.pick?.kind === 'wrestler') {
          const wid = String(body.pick.id)
          const { data: w } = await db.from('wrestlers').select('id, grade, gender').eq('id', wid).maybeSingle()
          if (!w || w.gender !== g) return fail('That wrestler is not on this side', 400)
          const from = (await schoolIdsOfWrestlers(db, [wid])).get(wid) ?? null
          if (from !== row.school_id) {
            const t = await logTransfer(db, g, wid, row.school_id, `Track ${season.label} roster`, who)
            if (!t.ok) return fail(`Transfer not logged: ${t.error}`, t.status)
            note = 'transfer logged'
          }
          const v = await varsityIn(db, side, prev.id, prev.label, [wid])
          Object.assign(patch, { match: 'wrestler', wrestler_id: wid, pool_id: null, expected_grade: w.grade, varsity_last: v.has(wid), last_weight: v.get(wid) ?? null })
          if (body.grade === 'track' && row.grade) await db.from('wrestlers').update({ grade: row.grade, grade_confirmed_at: now, grade_confirmed_source: 'roster_upload' }).eq('id', wid)
          else await fillGrade(wid, row.grade)
        } else if (body.pick?.kind === 'pool') {
          const pid = String(body.pick.id)
          const { data: p } = await db.from('roster_grade_import').select('id, grade, school_id').eq('id', pid).maybeSingle()
          if (!p) return fail('No such roster player', 400)
          if (p.school_id !== row.school_id) {
            // last season's roster player at another school, who never wrestled varsity (no profile on the site): no
            // transfer to log (Kyle 2026-11-28) — he's stored as a new name at the new school, and the old name leaves the
            // pool we match against (status 'skipped')
            const { error: e } = await db.from('roster_grade_import').update({ status: 'skipped' }).eq('id', pid)
            if (e) return fail(`roster_grade_import: ${e.message}`)
            Object.assign(patch, { match: 'new', pool_id: row.match === 'new' && row.pool_id ? row.pool_id : await storePlayer(row, String(row.school_id), row.round), wrestler_id: null, expected_grade: null, varsity_last: false, last_weight: null })
            note = `same kid as last season's ${p.school_id} roster name (retired); stored at the new school`
          } else {
            Object.assign(patch, { match: 'pool', pool_id: pid, wrestler_id: null, expected_grade: p.grade, varsity_last: false, last_weight: null })
            if (body.grade === 'track' && row.grade) await db.from('roster_grade_import').update({ grade: row.grade }).eq('id', pid)
          }
        } else if (body.pick?.kind === 'prospect' || body.pick?.kind === 'prospects') {
          // one hub record, or several that are the same kid (a Middle School one and an Off-Season one)
          const links = (body.pick.kind === 'prospects' ? body.pick.links : [{ id: body.pick.id, pool: body.pick.pool }]) as { id: string | number; pool: string }[]
          if (!links?.length) return fail('Pick the hub kid', 400)
          for (const l of links) { const err = await linkProspect(row, Number(l.id), l.pool); if (err) return fail(err, 400) }
          Object.assign(patch, { match: 'new', wrestler_id: null, expected_grade: null, varsity_last: false, last_weight: null, prospect_id: Number(links[0].id), prospect_pool: links[0].pool, prospect_links: links.map(l => ({ id: Number(l.id), pool: l.pool })), pool_id: row.pool_id ?? await storePlayer(row, String(row.school_id), row.round) })
          note = links.length > 1 ? `linked to ${links.length} hub records` : 'linked to the hub kid'
        } else return fail('Pick who this is', 400)
        const { error: uErr } = await db.from(table).update(patch).eq('id', row.id)
        if (uErr) return fail(uErr.message)
        await logAdmin(db, { admin_email: who, action: `season_roster_resolve_${side}`, details: { id: row.id, name: row.name, pick: body.pick, grade: body.grade ?? null, note } })
        return NextResponse.json({ note, ...(await state(db, side, season.id)) })
      }
      case 'accept-new': {
        const rows = (await fetchAllRows<Row>((f, t) => db.from(table).select('*').eq('season_id', season.id).eq('status', 'review').order('id').range(f, t))).data
          .filter(r => r.match === 'new' && !r.suggestions.length && (body.schoolId == null || r.school_id === Number(body.schoolId)) && r.track_gender === g)
        // in batches (about 1,260 new names in the first boys load): the stored players, then the lines
        const { data: names } = await db.from(`${side}_roster_loads`).select('school_id, track_team').eq('season_id', season.id).limit(50000)
        const teamOf = new Map((names ?? []).map((n: { school_id: number; track_team: string }) => [n.school_id, n.track_team]))
        const need = rows.filter(r => !r.pool_id && r.grade)
        const poolOf = new Map<string, string>()
        for (let i = 0; i < need.length; i += 500) {
          const chunk = need.slice(i, i + 500)
          const { data, error } = await db.from('roster_grade_import').insert(chunk.map(r => { const { first, last } = split(r.name); return { school_name_raw: teamOf.get(r.school_id) ?? '', first_name_raw: first, last_name_raw: last, weight_class: r.weight, grade: r.grade, school_id: r.school_id, status: 'no_match', import_batch: `${now.slice(0, 10)}_track_roster_r${r.round}`, season_id: season.id, gender: g } })).select('id, school_id, first_name_raw, last_name_raw')
          if (error) return fail(`roster_grade_import: ${error.message}`)
          for (const d of data ?? []) poolOf.set(`${d.school_id}|${d.first_name_raw}|${d.last_name_raw}`, d.id)
        }
        const lines = rows.map(r => { const { first, last } = split(r.name); return { ...r, status: 'confirmed', review_reason: null, pool_id: r.pool_id ?? poolOf.get(`${r.school_id}|${first}|${last}`) ?? null, reviewed_at: now, reviewed_by: who } })
        for (let i = 0; i < lines.length; i += 500) {
          const { error } = await db.from(table).upsert(lines.slice(i, i + 500), { onConflict: 'id' })
          if (error) return fail(error.message)
        }
        await logAdmin(db, { admin_email: who, action: `season_roster_accept_new_${side}`, details: { accepted: rows.length, stored: poolOf.size } })
        return NextResponse.json({ accepted: rows.length, ...(await state(db, side, season.id)) })
      }
      case 'gender': {
        const want = String(body.gender)
        if (want !== g) return fail(`Only this side's gender (${g}) can be set here; a line of the other side is dropped`, 400)
        const { data: r } = await db.from(table).select('id, school_id, name, track_gender').eq('id', body.id).maybeSingle()
        if (!r) return fail('No such row', 404)
        const { error } = await db.from(table).update({ track_gender: want }).eq('id', r.id)
        if (error) return fail(error.message)
        await logAdmin(db, { admin_email: who, action: `season_roster_gender_${side}`, details: { id: r.id, name: r.name, was: r.track_gender, now: want } })
        // sorted again with its school (the recheck path, one school)
        return POST(new NextRequest(req.url, { method: 'POST', headers: req.headers, body: JSON.stringify({ side, action: 'recheck', schoolId: r.school_id }) }))
      }
      case 'confirm-prospects': {
        // the lines whose only suggestion is one hub kid with a fitting class year and place
        const rows = (await fetchAllRows<Row>((f, t) => db.from(table).select('*').eq('season_id', season.id).eq('status', 'review').order('id').range(f, t))).data
          .filter(r => hubBulk(r.suggestions) != null)
        let done = 0
        for (let i = 0; i < rows.length; i += 20) {
          const errs = (await Promise.all(rows.slice(i, i + 20).map(async r => {
            const links = hubBulk(r.suggestions)!
            for (const l of links) { const e = await linkProspect(r, Number(l.id), l.pool); if (e) return `${r.name}: ${e}` }
            const { error } = await db.from(table).update({ status: 'confirmed', review_reason: null, prospect_id: Number(links[0].id), prospect_pool: links[0].pool, prospect_links: links.map(l => ({ id: Number(l.id), pool: l.pool })), pool_id: r.pool_id ?? await storePlayer(r, String(r.school_id), r.round), reviewed_at: now, reviewed_by: who }).eq('id', r.id)
            if (error) return `${r.name}: ${error.message}`
            done++; return null
          }))).filter(Boolean)
          if (errs.length) return fail(errs.join('; '))
        }
        await logAdmin(db, { admin_email: who, action: `season_roster_confirm_prospects_${side}`, details: { linked: done } })
        return NextResponse.json({ linked: done, ...(await state(db, side, season.id)) })
      }
      case 'dismiss': {
        const { data: r } = await db.from(table).select('*').eq('id', body.id).maybeSingle()
        if (!r) return fail('No such row', 404)
        await logAdmin(db, { admin_email: who, action: `season_roster_dismiss_${side}`, details: r })
        const { error } = await db.from(table).delete().eq('id', body.id)
        return error ? fail(error.message) : NextResponse.json(await state(db, side, season.id))
      }
    }
  } catch (e) {
    return fail(e instanceof Error ? e.message : String(e))
  }
  return fail('Unknown action', 400)
}

/** the hub links the bulk confirm may make on its own: one hub kid, or exactly one Middle School and one Off-Season
 *  record (the same kid in both hubs) — each with a fitting class year and place */
function hubBulk(sug: Suggestion[]): { id: string; pool: string }[] | null {
  if (!sug.length || sug.some(s => s.kind !== 'prospect' || s.weak || s.place !== 'fits')) return null
  if (sug.length === 1) return [{ id: sug[0].id, pool: sug[0].pool ?? 'X' }]
  if (sug.length === 2 && sug.filter(s => s.pool === 'X').length === 1) return sug.map(s => ({ id: s.id, pool: s.pool ?? 'X' }))
  return null
}

function rowFields(p: PlannedRow): Record<string, unknown> {
  return {
    weight: p.row.weight, grade: p.row.grade, track_gender: p.row.gender, eligible: p.row.eligible || null, record: p.row.record || null,
    wrestler_id: p.wrestlerId, pool_id: p.poolId, match: p.match, expected_grade: p.expectedGrade, varsity_last: p.varsity, last_weight: p.lastWeight,
    status: p.status, review_reason: p.reason, suggestions: p.suggestions,
  }
}
