// Schedule Import (preseason step 4, rounds 11/28 · 12/7 · 12/21 · 1/10). Admin only. Rules:
// src/lib/trackIntake/scheduleReview.ts. Every load keeps every line (listings) and sorts all of them again, so a
// later round fills in what an earlier one couldn't (the other school's schedule, a quad's fourth team).
//   GET  ?side=boys|girls
//   POST { side, action: 'load', schedules, source? }      → saves the lines, sorts everything again. source 'master':
//          Track's master dual list (Kyle 2026-12-06) — its lines join the schools' lines, but it isn't a school's
//          schedule load (the tracker's schedule size and rounds come from the schools' own pages)
//   POST { side, action: 'name', name, schoolId }          → a name in the schedules is this school (saved as its
//                                                            alias), then everything is sorted again
//   POST { side, action: 'new_oos', name, displayName, state } → a new out-of-state school ("Mechanicsburg Area (PA)"), the
//          schedules' spelling saved as its name, then everything is sorted again (Kyle 2026-12-06)
//   POST { side, action: 'decide', id, status, date?, homeId?, hostId?, name? }
//          status: ready | held | hidden | review | pushed. Kyle's date / home / host / name stay through later rounds.
//   POST { side, action: 'push-ready' }                    → every ready event onto the master schedule
// The event builder (Kyle 2026-12-01: "if something says its a quad, it should have the option to select 4 teams …
// i should be able to add the teams, change them, set a host"). Each ties the event's schedule lines to it, so every
// later round keeps what Kyle built (src/lib/trackIntake/scheduleReplan.ts):
//   POST { side, action: 'build', id, kind?, title?, teams?, hostId?, ready? }  → kind (dual / tri / quad), its own
//          name, the teams (ours or out of state), the host (one of them, or null = TBD); ready: on to Ready
//   POST { side, action: 'merge', id, from: [ids] }        → those events are this one (their lines and teams join it)
//   POST { side, action: 'split', id, listingIds: [ids] }  → those lines are a different event (a new one, to build)
// An event already pushed that a later round changes (date, home, teams) or no longer lists goes back to review.
import { logAdmin } from '@/lib/adminLog'
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { getWorkingSeason } from '@/lib/season-context'
import { fetchAllRows } from '@/lib/fetchAllRows'
import { boysProgramSchoolIds, girlsProgramSchoolIds } from '@/lib/genderPrograms'
import type { TrackSchedule, TrackEventRow } from '@/lib/trackIntake/schedules'
import { loadOurData, type Side } from '@/lib/trackIntake/teamReview'
import { schoolOfTeam } from '@/lib/trackIntake/rosterReview'
import { makeResolver } from '@/lib/trackIntake/scheduleReview'
import { createOosSchool, addOosAlias, isState } from '@/lib/oosSchool'
import { sameText } from '@/lib/trackIntake/scheduleReview'
import { applySlate, matchSlate, previousSeasonLabel, type Candidate } from '@/lib/tournamentSlate'
import { ensureJamboreeEvent, ensureTournamentEvent, mergeScheduleEvents, setTournamentTeams, tournamentTableOf } from '@/lib/tournamentSchedule'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

const sideOf = (v: unknown): Side | null => (v === 'boys' || v === 'girls' ? v : null)
import { replan, syncMatchups, reconcileDays, type Ev, type ListingRow, type Db } from '@/lib/trackIntake/scheduleReplan'

async function state(db: Db, side: Side, season: { id: number; label: string }) {
  const g = side === 'boys' ? 'M' : 'F'
  const [ev, li, loads, rloads, programs] = await Promise.all([
    fetchAllRows<Ev>((f, t) => db.from(`${side}_schedule_events`).select('*').eq('season_id', season.id).order('date_start').order('id').range(f, t)),
    fetchAllRows<ListingRow>((f, t) => db.from(`${side}_schedule_listings`).select('id, school_id, date_start, raw_name, level, meet_time, event_id, first_round, pinned_event_id').eq('season_id', season.id).order('id').range(f, t)),
    fetchAllRows<{ school_id: number; round: number; lines: number; loaded_at: string; track_team: string }>((f, t) => db.from(`${side}_schedule_loads`).select('*').eq('season_id', season.id).order('id').range(f, t)),
    fetchAllRows<{ school_id: number; round: number; listed: number }>((f, t) => db.from(`${side}_roster_loads`).select('school_id, round, listed').eq('season_id', season.id).order('id').range(f, t)),
    g === 'M' ? boysProgramSchoolIds(db, season.id) : girlsProgramSchoolIds(db, season.id),
  ])
  // a dual a parent added to score isn't the schedule's yet: it waits on the Dual Result Import → Parent duals to confirm (2026-12-11)
  // (approved, it's on the schedule: shown like any other — code review 2026-12-11)
  ev.data = ev.data.filter(e => !((e as Ev & { parent_user_id?: string | null }).parent_user_id && e.status !== 'pushed'))
  const our = await loadOurData(db, side, season.id)
  // an out-of-state opponent linked to its profile shows that profile's name ("Monsignor Farrell (NY)")
  const oosIds = [...new Set(ev.data.flatMap(e => e.teams).filter(id => !our.schools.has(id)))]
  const oosName = new Map<number, string>()
  for (let i = 0; i < oosIds.length; i += 300) for (const r of (await db.from('schools').select('id, display_name').in('id', oosIds.slice(i, i + 300))).data ?? []) oosName.set(r.id, r.display_name)
  const name = (id: number | null) => (id == null ? null : our.schools.get(id)?.name ?? oosName.get(id) ?? `school ${id}`)
  // where it came from: every schedule line behind the event, word for word, and whose schedule
  type Src = { id: string; schoolId: number; school: string | null; raw: string; level: string | null; time: string | null; round: number; pinned: boolean }
  const listingsOf = new Map<string, Src[]>()
  const listedBy = new Map<string, Set<number>>()
  for (const l of li.data) if (l.event_id) {
    listingsOf.set(l.event_id, [...(listingsOf.get(l.event_id) ?? []), { id: l.id, schoolId: l.school_id, school: name(l.school_id), raw: l.raw_name, level: l.level, time: l.meet_time, round: l.first_round, pinned: !!l.pinned_event_id }])
    listedBy.set(l.event_id, (listedBy.get(l.event_id) ?? new Set()).add(l.school_id))
  }
  // the Check step (Kyle 2026-11-30): each team at the event — does its own schedule list it, or isn't it loaded yet
  const loadedIds = new Set(loads.data.map(l => l.school_id))
  // each tri / quad's matchups (Kyle 2026-12-01), before the migration: none
  const multiIds = ev.data.filter(e => e.kind === 'tri' || e.kind === 'quad').map(e => e.id)
  const matchupsOf = new Map<string, { id: string; ids: [number, number]; status: string; dual_meet_id: string | null }[]>()
  for (let i = 0; i < multiIds.length; i += 200) {
    const { data: ms, error: mErr } = await db.from(`${side}_schedule_matchups`).select('id, event_id, school_a, school_b, status, dual_meet_id').in('event_id', multiIds.slice(i, i + 200))
    if (mErr) break
    for (const m of ms ?? []) matchupsOf.set(m.event_id, [...(matchupsOf.get(m.event_id) ?? []), { id: m.id, ids: [m.school_a, m.school_b], status: m.status, dual_meet_id: m.dual_meet_id }])
  }
  // maybe the same event (the builder's merge): that day's other duals / tris / quads sharing a team, or written the
  // same way ("Quad" on four schedules on 1/30)
  const sameDay = new Map<string, Ev[]>()
  for (const e of ev.data) if (['dual', 'tri', 'quad'].includes(e.kind) && e.status !== 'hidden') sameDay.set(e.date_start, [...(sameDay.get(e.date_start) ?? []), e])
  const texts = (e: Ev) => new Set(e.aliases.map(sameText))
  const maybeSame = (e: Ev) => ['dual', 'tri', 'quad'].includes(e.kind) ? (sameDay.get(e.date_start) ?? []).filter(o => o.id !== e.id && (o.teams.some(t => e.teams.includes(t)) || [...texts(o)].some(t => texts(e).has(t))))
    .map(o => ({ id: o.id, kind: o.kind, name: o.name, title: o.title ?? null, status: o.status, teamNames: o.teams.map(name), sharedName: [...texts(o)].some(t => texts(e).has(t)) })) : []
  // the Tournament Hub (Kyle 2026-12-02): this season's tournaments (girls: and jamborees) a tournament line can be, and
  // last season's it could continue; each unlinked tournament gets the Hub's best guesses
  const hub = await hubRecords(db, side, season.label)
  const named = (e: Ev) => ['tournament', 'dual_tournament', 'jamboree'].includes(e.kind)
  const hubOf = new Map([...hub.current, ...hub.prior].map(h => [h.id, h]))
  const hubSuggest = (e: Ev) => {
    if (!named(e) || e.tournament_id || e.jamboree_id) return []
    const ev1 = [{ name: e.name, date_start: e.date_start, date_end: e.date_end, state: 'NJ', event_type: 'tournament' as const }]
    const asC = (hs: HubRec[]): Candidate[] => hs.map(h => ({ id: h.id, name: h.name, start_date: h.start }))
    const out: (HubRec & { link: 'current' | 'prior' })[] = []
    for (const [pool, link] of [[hub.current, 'current'], [hub.prior, 'prior']] as const) {
      const m = matchSlate(ev1, asC(pool), [])[0]
      const best = m.pick ?? m.suggestion
      if (best && best.link.kind !== 'new') { const h = hubOf.get(best.link.id); if (h) out.push({ ...h, link }) }
    }
    // last season's only when this season's edition isn't set up yet
    return out.filter(o => o.link === 'current' || !hub.current.some(c => c.priorId === o.id))
  }
  const events = ev.data.map(e => ({ ...e, maybeSame: maybeSame(e), hubSuggest: hubSuggest(e), hubLink: hubOf.get(e.tournament_id ?? e.jamboree_id ?? '') ?? null, matchups: (matchupsOf.get(e.id) ?? []).map(m => ({ id: m.id, a: name(m.ids[0]), b: name(m.ids[1]), status: m.status, dual_meet_id: m.dual_meet_id })), teamNames: e.teams.map(name), homeName: name(e.home_school_id), hostName: name(e.host_school_id), listings: listingsOf.get(e.id) ?? [],
    check: e.teams.map(t => (listedBy.get(e.id)?.has(t) ? 'listed' : !our.schools.has(t) ? 'oos' : loadedIds.has(t) ? 'missing' : 'not_in') as 'listed' | 'missing' | 'not_in' | 'oos') }))
  // names in the schedules we couldn't place, with how often
  const unknown = new Map<string, number>()
  for (const e of ev.data) if (e.status !== 'hidden') for (const o of e.other_teams) if (!/^(tbd|tba)$/i.test(o)) unknown.set(o, (unknown.get(o) ?? 0) + 1)
  // the tracker: every program — its district (NJSIAA list; Kyle 2026-11-28: every district school must end up with a
  // roster and a schedule), roster in? schedule in? varsity events (fewer than 15: follow up next round)
  const lastLoad = new Map<number, { round: number; lines: number; at: string }>()
  for (const l of loads.data) lastLoad.set(l.school_id, { round: l.round, lines: l.lines, at: l.loaded_at })
  const roster = new Map<number, { round: number; listed: number }>()
  for (const l of rloads.data) roster.set(l.school_id, { round: l.round, listed: l.listed })
  const count = new Map<number, number>()
  for (const e of ev.data) if (e.status !== 'hidden') for (const t of e.teams) count.set(t, (count.get(t) ?? 0) + 1)
  const tracker = [...new Set([...programs, ...lastLoad.keys()])].map(id => ({
    schoolId: id, name: name(id) ?? `school ${id}`, district: our.district.get(id) ?? null, schedule: lastLoad.get(id) ?? null, roster: roster.get(id) ?? null, events: count.get(id) ?? 0,
  })).sort((a, b) => a.name.localeCompare(b.name))
  // the builder's team search: our schools, and out-of-state profiles (results land on them)
  const { data: oosAll } = await fetchAllRows<{ id: number; display_name: string }>((f, t) => db.from('schools').select('id, display_name').eq('is_nj', false).order('id').range(f, t))
  // the team picker (Kyle 2026-12-07: "toms river east/north/south all show separately in the add school drop down"): a
  // co-op once, under its name this season (school_season_names), its merged partners left out (inactive this season,
  // merged into it); everyone else under their own name
  const { data: seasonNames } = await db.from('school_season_names').select('school_id, display_name').eq('season_id', season.id).eq('gender', g)
  const seasonName = new Map<number, string>((seasonNames ?? []).map((n: { school_id: number; display_name: string }) => [n.school_id, n.display_name]))
  const pickList = [...our.schools.values()].filter(s => !our.mergedInto.has(s.id)).map(s => ({ id: s.id, name: seasonName.get(s.id) ?? s.name })).sort((a, b) => a.name.localeCompare(b.name))
  return { events, unknown: [...unknown].sort((a, b) => b[1] - a[1]).map(([n, c]) => ({ name: n, count: c })), tracker, schools: pickList,
    oosSchools: oosAll.map(s => ({ id: s.id, name: s.display_name })).sort((a, b) => a.name.localeCompare(b.name)), hub }
}

type HubRec = { id: string; name: string; start: string | null; kind: 'tournament' | 'dual_tournament' | 'jamboree'; priorId: string | null }
/** this season's and last season's Hub records for one side: tournaments (and dual tournaments), girls jamborees */
async function hubRecords(db: Db, side: Side, label: string): Promise<{ current: HubRec[]; prior: HubRec[] }> {
  const prev = previousSeasonLabel(label)
  const { data: ts } = await db.from(tournamentTableOf(side)).select('id, name, season, start_date, kind, prior_id').in('season', [label, prev]).order('start_date')
  const { data: js } = side === 'girls' ? await db.from('jamborees_girls').select('id, name, season, start_date').in('season', [label, prev]).order('start_date') : { data: [] }
  const all = [
    ...(ts ?? []).map((t: { id: string; name: string; season: string; start_date: string | null; kind: string | null; prior_id: string | null }) => ({ season: t.season, rec: { id: t.id, name: t.name, start: t.start_date, kind: (t.kind ?? 'tournament') as HubRec['kind'], priorId: t.prior_id } })),
    ...(js ?? []).map((j: { id: string; name: string; season: string; start_date: string | null }) => ({ season: j.season, rec: { id: j.id, name: j.name, start: j.start_date, kind: 'jamboree' as const, priorId: null } })),
  ]
  return { current: all.filter(x => x.season === label).map(x => x.rec), prior: all.filter(x => x.season === prev).map(x => x.rec) }
}

/** a schedule event becomes a Hub record's event: the record's own event (made when it was set up) takes its lines,
 *  teams and the ways the schedules wrote it — that writing then finds the record every round */
async function linkToHub(db: Db, side: Side, eventId: string, rec: { id: string; kind: HubRec['kind'] }, who: string | null) {
  const target = rec.kind === 'jamboree' ? await ensureJamboreeEvent(db, rec.id, who ?? 'review') : await ensureTournamentEvent(db, side, rec.id, who ?? 'review')
  const evT = `${side}_schedule_events`
  if (target && target.id !== eventId) await mergeScheduleEvents(db, side, target.id, [eventId])
  else {
    // no date in the Hub yet (no event of its own): this event carries the link
    const { error } = await db.from(evT).update({ ...(rec.kind === 'jamboree' ? { jamboree_id: rec.id } : { tournament_id: rec.id }), kind: rec.kind, kind_set_by: who }).eq('id', eventId)   // its kind follows the Hub's
    if (error) throw new Error(error.message)
  }
}

export async function GET(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const side = sideOf(req.nextUrl.searchParams.get('side'))
  if (!side) return NextResponse.json({ error: 'side must be boys or girls' }, { status: 400 })
  const season = await getWorkingSeason(side === 'boys' ? 'M' : 'F')
  const db = createSupabaseAdmin()
  const probe = await db.from(`${side}_schedule_events`).select('id').limit(1)
  if (probe.error) return NextResponse.json({ migrationPending: true, season, error: probe.error.message })
  return NextResponse.json({ season, ...(await state(db, side, season)) })
}

export async function POST(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = await req.json()
  const side = sideOf(body.side)
  if (!side) return NextResponse.json({ error: 'side must be boys or girls' }, { status: 400 })
  const season = await getWorkingSeason(side === 'boys' ? 'M' : 'F')
  const db = createSupabaseAdmin()
  const who = user.email ?? null
  const now = new Date().toISOString()
  const fail = (m: string, status = 500) => NextResponse.json({ error: m }, { status })
  const evT = `${side}_schedule_events`
  try {
    switch (body.action) {
      case 'load': {
        const schedules = (body.schedules ?? []) as TrackSchedule[]
        // Track's group-event list (Kyle 2026-12-06): each row a line on every school its name mentions ('#id:<school>'
        // teams); a row naming none of ours is reported
        const groups = (Array.isArray(body.groups) ? body.groups : []) as TrackEventRow[]
        if (!schedules.length && !groups.length) return fail('No schedules in the file', 400)
        const our = await loadOurData(db, side, season.id)
        const unplaced: string[] = []
        if (groups.length) {
          const { scan } = makeResolver(our)
          const bySchool = new Map<number, TrackSchedule>()
          for (const g of groups) {
            const ids = scan(g.name.replace(/,\s*[A-Z]{2}$/, '')).schools.filter(id => our.programs.has(id))
            if (!ids.length) { unplaced.push(`${g.date} ${g.name}`); continue }
            for (const id of ids) {
              const s = bySchool.get(id) ?? { team: `#id:${id}`, listings: [] }
              s.listings.push({ dateStart: g.date, dateEnd: null, name: g.name, time: '', level: 'Varsity', stream: '' })
              bySchool.set(id, s)
            }
          }
          schedules.push(...bySchool.values())
        }
        const unmatched: { team: string; count: number }[] = []
        const { data: prior } = await db.from(`${side}_schedule_loads`).select('school_id, round').eq('season_id', season.id).limit(50000)
        // every write in batches (a full round is ~3,000 lines; one request each ran past the time limit)
        let added = 0, seen = 0
        const { data: haveAll } = await db.from(`${side}_schedule_listings`).select('*').eq('season_id', season.id).limit(100000)
        const old = new Map((haveAll ?? []).map((h: Record<string, unknown>) => [`${h.school_id}|${h.date_start}|${h.raw_name}`, h]))
        const again: Record<string, unknown>[] = [], fresh: Record<string, unknown>[] = [], loadRows: Record<string, unknown>[] = []
        for (const s of schedules) {
          const schoolId = s.team.startsWith('#id:') ? Number(s.team.slice(4)) : schoolOfTeam(s.team, our)
          if (schoolId == null) { unmatched.push({ team: s.team, count: s.listings.length }); continue }
          const round = Math.max(0, ...(prior ?? []).filter((p: { school_id: number }) => p.school_id === schoolId).map((p: { round: number }) => p.round)) + 1
          const uniq = new Map(s.listings.map(l => [`${l.dateStart}|${l.name}`, l]))
          for (const [k, l] of uniq) {
            const o = old.get(`${schoolId}|${k}`)
            if (o) { again.push({ ...o, meet_time: l.time || null, level: l.level || null, stream: l.stream || null, date_end: l.dateEnd, last_seen: now }); seen++ }
            else fresh.push({ season_id: season.id, school_id: schoolId, date_start: l.dateStart, date_end: l.dateEnd, raw_name: l.name, meet_time: l.time || null, level: l.level || null, stream: l.stream || null, first_round: round })
          }
          added += [...uniq.keys()].filter(k => !old.has(`${schoolId}|${k}`)).length
          const varsity = s.listings.filter(l => !/junior varsity/i.test(l.level) && !/\bJV\b/i.test(l.name)).length
          if (body.source !== 'master') loadRows.push({ season_id: season.id, school_id: schoolId, track_team: s.team, round, lines: s.listings.length, varsity, loaded_by: who })
        }
        // lines seen before (id: every column sent) apart from new ones (no id)
        for (let i = 0; i < again.length; i += 500) { const { error } = await db.from(`${side}_schedule_listings`).upsert(again.slice(i, i + 500), { onConflict: 'id' }); if (error) return fail(error.message) }
        for (let i = 0; i < fresh.length; i += 500) { const { error } = await db.from(`${side}_schedule_listings`).insert(fresh.slice(i, i + 500)); if (error) return fail(error.message) }
        for (let i = 0; i < loadRows.length; i += 500) { const { error } = await db.from(`${side}_schedule_loads`).insert(loadRows.slice(i, i + 500)); if (error) return fail(error.message) }
        await replan(db, side, season, who)
        return NextResponse.json({ added, seen, unmatched, unplaced, ...(await state(db, side, season)) })
      }
      case 'name': {
        const name = String(body.name ?? '').trim(), schoolId = Number(body.schoolId)
        // "not a team" (Kyle 2026-11-30, the Label teams step): the word is dropped from every event from now on
        if (name && body.ignore === true) {
          const { data: had } = await db.from('school_aliases').select('id').eq('alias', name).maybeSingle()
          if (had) return fail(`“${name}” already names a school`, 400)
          const { error } = await db.from('school_aliases').insert({ school_id: null, alias: name, alias_type: 'schedule_ignore', notes: `Not a team (Track schedules ${season.label})`, confirmed_at: now })
          if (error) return fail(error.message)
          await replan(db, side, season, who)
          return NextResponse.json(await state(db, side, season))
        }
        if (!name || !schoolId) return fail('Name and school needed', 400)
        const { data: clash } = await db.from('school_aliases').select('school_id').eq('alias', name).maybeSingle()
        if (clash && clash.school_id !== schoolId) return fail(`“${name}” already names another school`, 400)
        if (!clash) {
          // an out-of-state school's name is an 'oos' alias (the re-sort links opponents by those); ours a Track name
          const { data: sch } = await db.from('schools').select('is_nj').eq('id', schoolId).maybeSingle()
          const { error } = await db.from('school_aliases').insert({ school_id: schoolId, alias: name, alias_type: sch?.is_nj === false ? 'oos' : 'track_name', notes: `Track schedules ${season.label}`, confirmed_at: now })
          if (error) return fail(error.message)
        }
        await replan(db, side, season, who)
        return NextResponse.json(await state(db, side, season))
      }
      case 'new_oos': {
        // Kyle 2026-12-06: "we need to create the new oos profile" — from the review, for an opponent only a schedule names
        const name = String(body.name ?? '').trim(), display = String(body.displayName ?? '').trim(), st = String(body.state ?? '').toUpperCase()
        if (!name || !display) return fail('A name is needed', 400)
        if (!isState(st)) return fail('Pick the state', 400)   // NJ is allowed: NJ preps are "Name (NJ)"
        const school = await createOosSchool(db as never, display, st)
        await addOosAlias(db as never, name, school.id, school.display_name)
        await logAdmin(db, { admin_email: who, action: 'schedule_new_oos', entity_type: 'schools', entity_id: String(school.id), details: { name, display: school.display_name } })
        await replan(db, side, season, who)
        return NextResponse.json({ ...(await state(db, side, season)), created: school })
      }
      case 'decide': {
        const status = String(body.status)
        if (!['ready', 'held', 'hidden', 'review', 'pushed'].includes(status)) return fail('Bad status', 400)
        const patch: Record<string, unknown> = { status, decided_by: who, decided_at: now, updated_at: now }
        if (status !== 'review') patch.reason = null
        if (status === 'pushed') patch.pushed_at = now
        if (body.date) patch.date_start = String(body.date)
        if (body.homeId !== undefined) {
          const { data: e } = await db.from(evT).select('teams').eq('id', body.id).single()
          patch.home_school_id = body.homeId; patch.host_school_id = body.homeId
          patch.away_school_id = (e?.teams ?? []).find((t: number) => t !== body.homeId) ?? null
        }
        if (body.hostId !== undefined) { patch.host_school_id = body.hostId; patch.home_school_id = body.hostId }
        if (body.name) patch.name = String(body.name)
        // a tri / quad: the re-sort keeps a venue and a name Kyle set only as venue_set_by / title (2026-12-03: the 12-01
        // re-sort put "Paulsboro Tri" and "Edison Tri" back to the schedules' wording and dropped their host)
        const { data: k } = await db.from(evT).select('kind').eq('id', body.id).single()
        if (k && ['tri', 'quad'].includes(k.kind)) {
          const host = body.hostId !== undefined ? body.hostId : body.homeId
          if (host !== undefined) { patch.venue_set_by = who; patch.venue_status = host == null ? 'unknown' : 'confirmed' }
          if (body.name) { delete patch.name; patch.title = String(body.name); patch.title_set_by = who }
        }
        const { error } = await db.from(evT).update(patch).eq('id', body.id)
        if (error) return fail(error.message)
        await logAdmin(db, { admin_email: who, action: `schedule_decide_${side}`, details: { id: body.id, ...patch } })
        return NextResponse.json(await state(db, side, season))
      }
      // a tri / quad by hand (Kyle 2026-12-01: venues by day, teams fixed any time): venue (a team, or null = TBD) with its
      // status, and / or the teams; the name and the matchups follow, and later rounds keep what Kyle set (and flag a
      // schedule that disagrees)
      case 'group': {
        const { data: e, error: eErr } = await db.from(evT).select('id, kind, teams, other_teams, host_school_id, venue_status').eq('id', body.id).single()
        if (eErr || !e) return fail('No such event', 404)
        if (!['tri', 'quad'].includes(e.kind)) return fail('Only a tri or quad', 400)
        const teams: number[] = Array.isArray(body.teams) ? [...new Set((body.teams as unknown[]).map(Number).filter(Number.isInteger))] : e.teams
        if (teams.length < 2) return fail('A tri or quad needs at least two teams', 400)
        const host: number | null = body.hostId === undefined ? e.host_school_id : body.hostId === null ? null : Number(body.hostId)
        if (host != null && !teams.includes(host)) return fail('The venue must be one of its teams', 400)
        const vs = body.venueStatus ?? (host == null ? 'unknown' : body.hostId !== undefined ? 'confirmed' : e.venue_status)
        if (!['confirmed', 'assumed', 'unknown'].includes(vs)) return fail('Bad venue status', 400)
        const names = new Map<number, string>()
        for (const r of (await db.from('schools').select('id, display_name').in('id', teams)).data ?? []) names.set(r.id, r.display_name)
        const others: string[] = Array.isArray(body.teams) ? [] : e.other_teams
        const list = [...teams.filter(t => t !== host).map(t => names.get(t) ?? `school ${t}`), ...others].sort((a, b) => a.localeCompare(b))
        const patch: Record<string, unknown> = {
          teams, other_teams: others, host_school_id: host, home_school_id: host, venue_status: host == null ? 'unknown' : vs, venue_note: null,
          name: host != null ? `${list.join(', ')} @ ${names.get(host) ?? `school ${host}`}` : list.join(', '), updated_at: now,
          ...(body.hostId !== undefined || body.venueStatus !== undefined ? { venue_set_by: who } : {}),
          ...(Array.isArray(body.teams) ? { teams_set_by: who } : {}),
        }
        const { error } = await db.from(evT).update(patch).eq('id', e.id)
        if (error) return fail(error.message)
        await syncMatchups(db, side, season.id, [e.id])
        await logAdmin(db, { admin_email: who, action: `schedule_group_${side}`, details: { id: e.id, ...patch } })
        return NextResponse.json(await state(db, side, season))
      }
      // results day: a matchup that didn't happen comes off the schedule (or goes back on)
      case 'matchup': {
        const st = String(body.status)
        if (!['didnt_happen', 'scheduled'].includes(st)) return fail('Bad matchup status', 400)
        const { error } = await db.from(`${side}_schedule_matchups`).update({ status: st, decided_by: who, decided_at: now }).eq('id', body.id).neq('status', 'wrestled')
        if (error) return fail(error.message)
        await logAdmin(db, { admin_email: who, action: `schedule_matchup_${side}`, details: { id: body.id, status: st } })
        return NextResponse.json(await state(db, side, season))
      }
      // results day: the day's wrestled duals matched to its tris' / quads' matchups
      case 'reconcile': {
        const date = String(body.date ?? '')
        if (!/^\d{4}-\d\d-\d\d$/.test(date)) return fail('date needed', 400)
        const r = await reconcileDays(db, side, season.id, [date])
        return NextResponse.json({ reconcile: { date, wrestled: r.wrestled, noResult: r.noResult.length, outside: r.outside.length }, ...(await state(db, side, season)) })
      }
      case 'build': {
        const { data: e, error: eErr } = await db.from(evT).select('*').eq('id', body.id).single()
        if (eErr || !e) return fail('No such event', 404)
        const kind = body.kind === undefined ? e.kind : String(body.kind)
        if (!['dual', 'tri', 'quad'].includes(kind)) return fail('Only a dual, tri or quad can be built here', 400)
        // a line read as a tournament that is really a dual / tri / quad (Kyle 2026-12-03: "riverside dual is just a dual")
        if (!['dual', 'tri', 'quad', 'tournament', 'dual_tournament', 'jamboree'].includes(e.kind)) return fail('This event can’t be rebuilt', 400)
        if (e.tournament_id || e.jamboree_id) return fail('It’s linked to a Tournament Hub record: take it off the Hub first', 400)
        const teams: number[] = Array.isArray(body.teams) ? [...new Set((body.teams as unknown[]).map(Number).filter(Number.isInteger))] : e.teams
        const most = kind === 'dual' ? 2 : kind === 'tri' ? 3 : 4
        if (teams.length < 2) return fail('At least two teams', 400)
        if (kind === 'dual' && teams.length !== 2) return fail('A dual is two teams', 400)
        if (teams.length > most) return fail(`A ${kind} is at most ${most} teams (${teams.length} picked)`, 400)
        const host: number | null = body.hostId === undefined ? (teams.includes(e.host_school_id) ? e.host_school_id : null) : body.hostId === null ? null : Number(body.hostId)
        if (host != null && !teams.includes(host)) return fail('The host must be one of the teams', 400)
        const names = new Map<number, string>()
        for (const r of (await db.from('schools').select('id, display_name').in('id', teams)).data ?? []) names.set(r.id, r.display_name)
        const nm = (t: number) => names.get(t) ?? `school ${t}`
        const away = kind === 'dual' && host != null ? teams.find(t => t !== host)! : null
        const list = teams.filter(t => t !== host).map(nm).sort((a, b) => a.localeCompare(b))
        const title = body.title === undefined ? e.title : String(body.title ?? '').trim() || null
        const patch: Record<string, unknown> = {
          kind, teams, other_teams: Array.isArray(body.teams) ? [] : e.other_teams, host_school_id: host, home_school_id: host, away_school_id: kind === 'dual' ? (away ?? null) : null,
          name: kind === 'dual' ? (host != null ? `${nm(away!)} @ ${nm(host)}` : list.join(' vs ')) : host != null ? `${list.join(', ')} @ ${nm(host)}` : list.join(', '),
          venue_status: host == null ? 'unknown' : 'confirmed', venue_note: null, updated_at: now,
          ...(kind !== e.kind ? { kind_set_by: who } : {}),
          ...(Array.isArray(body.teams) || kind !== e.kind ? { teams_set_by: who } : {}),
          ...(body.hostId !== undefined ? { venue_set_by: who } : {}),
          ...(body.title !== undefined ? { title, title_set_by: who } : {}),
          ...(body.ready ? { status: 'ready', reason: null, decided_by: who, decided_at: now } : {}),
        }
        const { error } = await db.from(evT).update(patch).eq('id', e.id)
        if (error) return fail(error.message)
        // its lines stay with it every round
        await db.from(`${side}_schedule_listings`).update({ pinned_event_id: e.id }).eq('event_id', e.id)
        if (kind === 'dual') await db.from(`${side}_schedule_matchups`).delete().eq('event_id', e.id).eq('status', 'scheduled')
        else await syncMatchups(db, side, season.id, [e.id])
        await logAdmin(db, { admin_email: who, action: `schedule_build_${side}`, details: { id: e.id, ...patch } })
        return NextResponse.json(await state(db, side, season))
      }
      // a tournament's teams by hand (Kyle 2026-12-02: "i have a tournament missing a team"): teams its schedule lines
      // don't name can be added (ours or out of state); later rounds keep them and add any new school that lists it
      case 'teams': {
        const { data: e, error: eErr } = await db.from(evT).select('id, kind, teams, tournament_id').eq('id', body.id).single()
        if (eErr || !e) return fail('No such event', 404)
        if (!['tournament', 'dual_tournament', 'jamboree'].includes(e.kind)) return fail('Only a tournament, dual tournament or jamboree', 400)
        if (!Array.isArray(body.teams)) return fail('teams needed', 400)
        const teams: number[] = [...new Set((body.teams as unknown[]).map(Number).filter(Number.isInteger))]
        if (!teams.length) return fail('At least one team', 400)
        // a Hub tournament: the list is its Schools list in the Hub (the event mirrors it)
        if (e.tournament_id) {
          await setTournamentTeams(db, side, e.tournament_id, teams)
          await logAdmin(db, { admin_email: who, action: `schedule_teams_${side}`, details: { id: e.id, tournament_id: e.tournament_id, before: e.teams, teams } })
          return NextResponse.json(await state(db, side, season))
        }
        const patch: Record<string, unknown> = { teams, teams_set_by: who, updated_at: now, venue_note: null,
          ...(body.ready ? { status: 'ready', reason: null, decided_by: who, decided_at: now } : {}) }
        const { error } = await db.from(evT).update(patch).eq('id', e.id)
        if (error) return fail(error.message)
        await logAdmin(db, { admin_email: who, action: `schedule_teams_${side}`, details: { id: e.id, before: e.teams, ...patch } })
        return NextResponse.json(await state(db, side, season))
      }
      // a tournament line and the Tournament Hub (Kyle 2026-12-02; set-ups are his to confirm): link it to this season's
      // tournament, set up last season's for this season, or create it new — then it's that tournament's event
      case 'hub-link': {
        const { data: e } = await db.from(evT).select('id, kind, tournament_id, name, date_start, date_end, out_of_state').eq('id', body.id).single()
        // a dual / tri / quad that's really a tournament or jamboree can be linked too (Kyle 2026-12-07: "Lakewood Jamobree"
        // was read as a tri and couldn't be made a jamboree)
        if (!e || !['tournament', 'dual_tournament', 'jamboree', 'dual', 'tri', 'quad'].includes(e.kind)) return fail('Not an event the Hub can hold', 400)
        const hub = await hubRecords(db, side, season.label)
        const g = side === 'girls' ? 'F' : 'M'
        let rec: { id: string; kind: HubRec['kind'] } | null = null
        if (body.mode === 'current') {
          const h = hub.current.find(x => x.id === body.recId)
          if (!h) return fail(`Not one of ${season.label}'s tournaments`, 400)
          rec = h
        } else if (body.mode === 'prior' || body.mode === 'new') {
          const p = body.mode === 'prior' ? hub.prior.find(x => x.id === body.recId) : null
          if (body.mode === 'prior' && !p) return fail(`Not one of ${previousSeasonLabel(season.label)}'s tournaments`, 400)
          const kind: HubRec['kind'] = p ? p.kind : body.kind === 'dual_tournament' ? 'dual_tournament' : body.kind === 'jamboree' && side === 'girls' ? 'jamboree' : 'tournament'
          const name = String(p?.name ?? body.name ?? e.name).trim()
          if (!name) return fail('A name is needed', 400)
          const r = await applySlate(db, g, season.label, [{ event: { name, date_start: e.date_start, date_end: e.date_end, state: e.out_of_state ? 'OOS' : 'NJ', event_type: kind }, link: p && kind !== 'jamboree' ? { kind: 'prior', id: p.id } : { kind: 'new' } }])
          if (r.errors.length) return fail(r.errors.join('; '))
          const id = kind === 'jamboree' ? r.jamboreeIds[0] : r.tournamentIds[0]
          if (!id) return fail('The Hub did not set it up')
          rec = { id, kind }
        } else return fail('mode must be current, prior or new', 400)
        await linkToHub(db, side, e.id, rec, who)
        await logAdmin(db, { admin_email: who, action: `schedule_hub_link_${side}`, details: { event: e.id, name: e.name, mode: body.mode, rec } })
        return NextResponse.json(await state(db, side, season))
      }
      case 'merge': {
        const from = (Array.isArray(body.from) ? body.from : []).map(String).filter((x: string) => x && x !== body.id)
        if (!from.length) return fail('Pick the events to merge in', 400)
        const { data: all, error: aErr } = await db.from(evT).select('*').in('id', [body.id, ...from])
        if (aErr) return fail(aErr.message)
        const e = (all ?? []).find((x: Ev) => x.id === body.id), src = (all ?? []).filter((x: Ev) => x.id !== body.id)
        if (!e || src.length !== from.length) return fail('No such event', 404)
        if (!['dual', 'tri', 'quad'].includes(e.kind) || src.some((x: Ev) => !['dual', 'tri', 'quad'].includes(x.kind))) return fail('Only duals, tris and quads', 400)
        const teams = [...new Set([...e.teams, ...src.flatMap((x: Ev) => x.teams)])]
        const others = [...new Set([...e.other_teams, ...src.flatMap((x: Ev) => x.other_teams)])]
        const aliases = [...new Set([...e.aliases, ...src.flatMap((x: Ev) => x.aliases)])]
        const kind = e.kind === 'dual' ? (teams.length > 3 ? 'quad' : teams.length === 3 ? 'tri' : 'dual') : e.kind === 'tri' && teams.length > 3 ? 'quad' : e.kind
        const lt = `${side}_schedule_listings`
        const { error: lErr } = await db.from(lt).update({ event_id: e.id, pinned_event_id: e.id }).in('event_id', [e.id, ...from])
        if (lErr) return fail(lErr.message)
        const names = new Map<number, string>()
        for (const r of (await db.from('schools').select('id, display_name').in('id', teams)).data ?? []) names.set(r.id, r.display_name)
        const host = e.host_school_id ?? src.find((x: Ev) => x.host_school_id != null)?.host_school_id ?? null
        const list = [...teams.filter(t => t !== host).map(t => names.get(t) ?? `school ${t}`), ...others].sort((a, b) => a.localeCompare(b))
        const patch = { kind, teams, other_teams: others, aliases, host_school_id: host, home_school_id: host, teams_set_by: who, ...(kind !== e.kind ? { kind_set_by: who } : {}),
          title: e.title ?? src.find((x: Ev) => x.title)?.title ?? null,
          name: host != null ? `${list.join(', ')} @ ${names.get(host) ?? `school ${host}`}` : list.join(', '), updated_at: now }
        const { error } = await db.from(evT).update(patch).eq('id', e.id)
        if (error) return fail(error.message)
        // the merged-in cards are this event now (a schedule event, never results: its lines moved above)
        const { error: dErr } = await db.from(evT).delete().in('id', from)
        if (dErr) return fail(dErr.message)
        if (kind !== 'dual') await syncMatchups(db, side, season.id, [e.id])
        await logAdmin(db, { admin_email: who, action: `schedule_merge_${side}`, details: { id: e.id, merged: src.map((x: Ev) => ({ id: x.id, name: x.name, status: x.status, teams: x.teams })) } })
        return NextResponse.json(await state(db, side, season))
      }
      case 'split': {
        const ids = (Array.isArray(body.listingIds) ? body.listingIds : []).map(String)
        const { data: e } = await db.from(evT).select('*').eq('id', body.id).single()
        if (!e) return fail('No such event', 404)
        const lt = `${side}_schedule_listings`
        const { data: ls } = await db.from(lt).select('id, school_id, raw_name').eq('event_id', e.id)
        const out = (ls ?? []).filter((l: { id: string }) => ids.includes(l.id))
        if (!out.length || out.length === (ls ?? []).length) return fail('Pick some of its lines, not all', 400)
        const moving = [...new Set(out.map((l: { school_id: number }) => l.school_id))] as number[]
        const staying = (ls ?? []).filter((l: { id: string }) => !ids.includes(l.id)).map((l: { school_id: number }) => l.school_id)
        const leave = moving.filter(t => !staying.includes(t))
        const { data: made, error: mErr } = await db.from(evT).insert({
          season_id: season.id, key: `manual|${e.date_start}|${crypto.randomUUID()}`, kind: e.kind, name: '(split off: build it)', date_start: e.date_start, meet_time: e.meet_time,
          teams: moving, aliases: [...new Set(out.map((l: { raw_name: string }) => l.raw_name))], status: 'review', reason: 'Split off by hand: set its teams and host', teams_set_by: who, decided_by: who, decided_at: now,
        }).select('id').single()
        if (mErr || !made) return fail(mErr?.message ?? 'Could not make the event')
        await db.from(lt).update({ event_id: made.id, pinned_event_id: made.id }).in('id', ids)
        await db.from(lt).update({ pinned_event_id: e.id }).eq('event_id', e.id)
        const teams = e.teams.filter((t: number) => !leave.includes(t))
        await db.from(evT).update({ teams, teams_set_by: who, host_school_id: teams.includes(e.host_school_id) ? e.host_school_id : null, home_school_id: teams.includes(e.host_school_id) ? e.host_school_id : null, updated_at: now }).eq('id', e.id)
        await syncMatchups(db, side, season.id, [e.id, made.id])
        await logAdmin(db, { admin_email: who, action: `schedule_split_${side}`, details: { from: e.id, to: made.id, lines: ids } })
        return NextResponse.json(await state(db, side, season))
      }
      case 'push-ready': {
        const { data, error } = await db.from(evT).update({ status: 'pushed', pushed_at: now, updated_at: now }).eq('season_id', season.id).eq('status', 'ready').select('id')
        if (error) return fail(error.message)
        await logAdmin(db, { admin_email: who, action: `schedule_push_${side}`, details: { pushed: data?.length ?? 0 } })
        return NextResponse.json({ pushed: data?.length ?? 0, ...(await state(db, side, season)) })
      }
    }
  } catch (e) {
    return fail(e instanceof Error ? e.message : String(e))
  }
  return fail('Unknown action', 400)
}

