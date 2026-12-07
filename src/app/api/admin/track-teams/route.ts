// School Data Review (preseason step 1): Track's season Teams page against our schools. Admin only.
//   GET  ?side=boys|girls                       → the season's review (every Track team read so far)
//   POST { side, action: 'load', teams, total }  → saves the teams read from a file (new ones added; a team already
//                                                  reviewed keeps its status) and returns the review
//   POST { side, action: 'confirm', key, schoolId, district?: number, region?: number }
//                                                → links the team to the school, saves Track's names + abbreviation as
//                                                  the school's aliases, and (when chosen) writes Track's district /
//                                                  region for the season
//   POST { side, action: 'confirm-clean' }       → confirms every pending team matched by its exact name with nothing
//                                                  to settle
//   POST { side, action: 'add-program', key, schoolId, district?, region? } → the school becomes a program on this side
//   POST { side, action: 'new-school', key, name, district?, region? }      → a new school; Track's district / region when chosen
//   POST { side, action: 'skip', key, note } | { action: 'reopen', key }
//   POST { side, action: 'make-coop', key?, primaryId, partnerIds, name }  → a new co-op this season (src/lib/coops.ts)
//   POST { side, action: 'reactivate', schoolId }   → active again this season (a co-op split, or an inactive mark undone)
// district / region on 'confirm' / 'add-program' / 'new-school': numbers Kyle picked for a program with none this season
// (Track's are last season's: never compared, never copied on their own)
import { logAdmin } from '@/lib/adminLog'
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { getWorkingSeason } from '@/lib/season-context'
import { fetchAllRows } from '@/lib/fetchAllRows'
import type { TrackTeam } from '@/lib/trackIntake/teams'
import { loadOurData, reviewTeam, summarize, type Side, type StoredTeam, type ReviewRow } from '@/lib/trackIntake/teamReview'
import { makeCoop, reactivate } from '@/lib/coops'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

const sideOf = (v: unknown): Side | null => (v === 'boys' || v === 'girls' ? v : null)
const teamOf = (r: StoredTeam): TrackTeam => {
  const num = (re: RegExp) => [...new Set(r.leagues.map(l => re.exec(l)?.[1]).filter((x): x is string => !!x).map(Number))]
  return {
    seasonName: r.season_name, globalName: r.global_name, state: r.state, abbr: r.abbr ?? '', govBody: r.gov_body ?? '', leagues: r.leagues,
    districts: num(/^NJ District (\d+)$/i), regions: num(/^NJ Region (\d+)$/i), others: r.leagues.filter(l => !/^NJ (District|Region) \d+$/i.test(l)),
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function review(db: any, side: Side, seasonId: number) {
  const { data, error } = await fetchAllRows<StoredTeam>((f, t) => db.from(`${side}_track_teams`).select('*').eq('season_id', seasonId).order('season_name').order('global_name').range(f, t))
  if (error) return { error: error.message }
  const our = await loadOurData(db, side, seasonId)
  const rows = data.map(r => reviewTeam(teamOf(r), r, our))
  const { data: meta } = await db.from('admin_activity_log').select('details').eq('action', `track_teams_load_${side}`).order('created_at', { ascending: false }).limit(1)
  return { summary: summarize(rows, our, meta?.[0]?.details?.total ?? null) }
}

export async function GET(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const side = sideOf(req.nextUrl.searchParams.get('side'))
  if (!side) return NextResponse.json({ error: 'side must be boys or girls' }, { status: 400 })
  const season = await getWorkingSeason(side === 'boys' ? 'M' : 'F')
  const db = createSupabaseAdmin()
  const probe = await db.from(`${side}_track_teams`).select('season_id').limit(1)
  if (probe.error) return NextResponse.json({ migrationPending: true, season, error: probe.error.message })
  const r = await review(db, side, season.id)
  // every NJ school, for linking a team by hand (programs on this side first)
  const our = await loadOurData(db, side, season.id)
  const schools = [...our.schools.values()].map(s => ({ id: s.id, name: s.name, program: our.programs.has(s.id) })).sort((a, b) => Number(b.program) - Number(a.program) || a.name.localeCompare(b.name))
  return NextResponse.json({ season, schools, ...r })
}

export async function POST(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = await req.json()
  const side = sideOf(body.side)
  if (!side) return NextResponse.json({ error: 'side must be boys or girls' }, { status: 400 })
  const season = await getWorkingSeason(side === 'boys' ? 'M' : 'F')
  const db = createSupabaseAdmin()
  const table = `${side}_track_teams`
  const who = user.email ?? null
  const now = new Date().toISOString()
  const [seasonName, globalName] = String(body.key ?? '').split('|')
  const keyMatch = { season_id: season.id, season_name: seasonName, global_name: globalName }
  const fail = (m: string, status = 500) => NextResponse.json({ error: m }, { status })

  const current = async (): Promise<ReviewRow | null> => {
    const r = await review(db, side, season.id)
    return r.summary?.rows.find(x => x.key === body.key) ?? null
  }
  // links a team to a school: aliases, then (if chosen) Track's district / region, then the row
  // one team → its school. `ours` is passed in by the bulk confirm (loaded once); the row is found by ITS OWN key
  const confirm = async (row: ReviewRow, schoolId: number, opts: { district?: number | null; region?: number | null; status?: StoredTeam['status'] }, ours?: Awaited<ReturnType<typeof loadOurData>>) => {
    const our = ours ?? await loadOurData(db, side, season.id)
    const again = reviewTeam(row.team, { season_id: season.id, season_name: row.team.seasonName, global_name: row.team.globalName, state: row.team.state, abbr: row.team.abbr, gov_body: row.team.govBody, leagues: row.team.leagues, school_id: schoolId, status: 'pending', note: null, reviewed_at: null, reviewed_by: null, first_seen: now }, our)
    for (const alias of again.newAliases) {
      const { error } = await db.from('school_aliases').insert({ school_id: schoolId, alias, alias_type: alias === row.team.abbr ? 'abbreviation' : 'track_name', notes: `Track Teams page ${season.label}`, confirmed_at: now })
      if (error && !/duplicate|unique/i.test(error.message)) return error.message
    }
    if (opts.district) {
      const { error } = await db.from(`${side}_school_districts`).upsert({ school_id: schoolId, season_id: season.id, district_id: opts.district }, { onConflict: 'school_id,season_id' })
      if (error) return error.message
    }
    if (opts.region) {
      const { error } = await db.from(`${side}_school_regions`).upsert({ school_id: schoolId, season_id: season.id, region_id: opts.region }, { onConflict: 'school_id,season_id' })
      if (error) return error.message
    }
    const note = [opts.district ? `district set to ${opts.district}` : '', opts.region ? `region set to ${opts.region}` : ''].filter(Boolean).join('; ') || null
    const { error } = await db.from(table).update({ school_id: schoolId, status: opts.status ?? 'confirmed', note, reviewed_at: now, reviewed_by: who, updated_at: now }).match({ season_id: season.id, season_name: row.team.seasonName, global_name: row.team.globalName })
    if (error) return error.message
    if (!ours) await logAdmin(db, { admin_email: who, action: `track_teams_confirm_${side}`, details: { key: row.key, schoolId, aliases: again.newAliases, ...opts } })
    return null
  }

  switch (body.action) {
    case 'load': {
      const teams = (body.teams ?? []) as TrackTeam[]
      if (!teams.length) return fail('No teams in the file', 400)
      const { data: have, error } = await fetchAllRows<{ season_name: string; global_name: string }>((f, t) => db.from(table).select('season_name, global_name').eq('season_id', season.id).order('season_name').order('global_name').range(f, t))
      if (error) return fail(error.message)
      const old = new Set(have.map(h => `${h.season_name}|${h.global_name}`))
      const fresh = teams.filter(t => !old.has(`${t.seasonName}|${t.globalName}`))
      const seen = teams.filter(t => old.has(`${t.seasonName}|${t.globalName}`))
      for (let i = 0; i < fresh.length; i += 200) {
        const { error: e } = await db.from(table).insert(fresh.slice(i, i + 200).map(t => ({ season_id: season.id, season_name: t.seasonName, global_name: t.globalName, state: t.state, abbr: t.abbr || null, gov_body: t.govBody || null, leagues: t.leagues })))
        if (e) return fail(e.message)
      }
      // a team read again: its abbreviation / leagues as Track has them now (the review status stays)
      for (const t of seen) {
        const { error: e } = await db.from(table).update({ abbr: t.abbr || null, gov_body: t.govBody || null, leagues: t.leagues, state: t.state, updated_at: now }).match({ season_id: season.id, season_name: t.seasonName, global_name: t.globalName })
        if (e) return fail(e.message)
      }
      await logAdmin(db, { admin_email: who, action: `track_teams_load_${side}`, details: { total: body.total ?? null, read: teams.length, added: fresh.length } })
      return NextResponse.json({ added: fresh.length, again: seen.length, ...(await review(db, side, season.id)) })
    }
    case 'confirm': {
      const row = await current()
      if (!row) return fail('No such team', 404)
      const schoolId = Number(body.schoolId ?? row.schoolId)
      if (!schoolId) return fail('Pick the school', 400)
      const err = await confirm(row, schoolId, { district: Number(body.district) || null, region: Number(body.region) || null })
      return err ? fail(err) : NextResponse.json(await review(db, side, season.id))
    }
    case 'confirm-clean': {
      const r = await review(db, side, season.id)
      const clean = (r.summary?.rows ?? []).filter(x => x.status === 'pending' && x.how === 'name' && x.schoolId && !x.noProgram && !x.skipHint && !x.diffs.length && !x.coop && !x.aliasClash.length)
      // our data loaded once; 20 at a time (Kyle 2026-11-28: confirming 281 one by one ran past the time limit)
      const our = await loadOurData(db, side, season.id)
      for (let i = 0; i < clean.length; i += 20) {
        const errs = (await Promise.all(clean.slice(i, i + 20).map(row => confirm(row, row.schoolId!, {}, our).then(e => (e ? `${row.team.seasonName}: ${e}` : null))))).filter(Boolean)
        if (errs.length) return fail(errs.join('; '))
      }
      await logAdmin(db, { admin_email: who, action: `track_teams_confirm_clean_${side}`, details: { count: clean.length, keys: clean.map(r => r.key) } })
      return NextResponse.json({ confirmed: clean.length, ...(await review(db, side, season.id)) })
    }
    case 'add-program': {
      const row = await current()
      if (!row) return fail('No such team', 404)
      const schoolId = Number(body.schoolId ?? row.schoolId)
      const our = await loadOurData(db, side, season.id)
      const name = our.schools.get(schoolId)?.name
      if (!name) return fail('No such school', 400)
      const { error } = await db.from(`${side}_schools`).insert({ school_id: schoolId, display_name: name, is_combined: false })
      if (error && !/duplicate|unique/i.test(error.message)) return fail(`${side}_schools: ${error.message}`)
      const err = await confirm(row, schoolId, { district: Number(body.district) || null, region: Number(body.region) || null, status: 'added' })
      return err ? fail(err) : NextResponse.json(await review(db, side, season.id))
    }
    case 'new-school': {
      const row = await current()
      if (!row) return fail('No such team', 404)
      const name = String(body.name ?? '').trim()
      if (!name) return fail('Name the school', 400)
      const our = await loadOurData(db, side, season.id)
      if ([...our.namesBySchool.values()].some(ns => ns.has(name.toLowerCase()))) return fail(`We already have a school called “${name}”: link to it instead`, 400)
      // schools has no is_active column (Kyle 2026-12-06: "Could not find the 'is_active' column" — the add failed on it)
      const { data: made, error } = await db.from('schools').insert({ display_name: name, is_nj: true, is_combined: false }).select('id').single()
      if (error) return fail(error.message)
      const { error: pe } = await db.from(`${side}_schools`).insert({ school_id: made.id, display_name: name, is_combined: false })
      if (pe) return fail(`${side}_schools: ${pe.message}`)
      const err = await confirm(row, made.id, { district: Number(body.district) || null, region: Number(body.region) || null, status: 'added' })
      return err ? fail(err) : NextResponse.json({ schoolId: made.id, ...(await review(db, side, season.id)) })
    }
    case 'make-coop': {
      const primary = Number(body.primaryId), partners = ((body.partnerIds ?? []) as number[]).map(Number).filter(p => p && p !== primary)
      if (!primary || !partners.length) return fail('Pick the co-op school and its partner', 400)
      const err = await makeCoop(db, side, season.id, primary, partners, String(body.name ?? ''), who)
      if (err) return fail(err)
      // the Track team is this co-op: confirmed against the primary school
      if (body.key) { const row = await current(); if (row) { const e = await confirm(row, primary, {}); if (e) return fail(e) } }
      return NextResponse.json(await review(db, side, season.id))
    }
    case 'reactivate': {
      const err = await reactivate(db, side, season.id, Number(body.schoolId), who)
      return err ? fail(err, 400) : NextResponse.json(await review(db, side, season.id))
    }
    case 'skip':
    case 'reopen': {
      const patch = body.action === 'skip'
        ? { status: 'skipped', note: String(body.note ?? '') || null, reviewed_at: now, reviewed_by: who, updated_at: now }
        : { status: 'pending', note: null, school_id: null, reviewed_at: null, reviewed_by: null, updated_at: now }
      const { error } = await db.from(table).update(patch).match(keyMatch)
      return error ? fail(error.message) : NextResponse.json(await review(db, side, season.id))
    }
  }
  return fail('Unknown action', 400)
}
