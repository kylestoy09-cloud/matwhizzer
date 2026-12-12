// The Schedule Import's re-sort (Kyle 2026-11-28 / 11-30): every stored schedule line read again with the current rules
// (src/lib/trackIntake/scheduleReview.ts) and the season's events updated — Kyle's decisions kept by event key. Used by
// /api/admin/schedule-intake on every load and name, and by scripts after a rule change.
import { wrestledPairs, wrestledKey } from '@/lib/scheduleFromResults'
import { logAdmin } from '@/lib/adminLog'
import { fetchAllRows } from '@/lib/fetchAllRows'
import type { TrackSchedule } from '@/lib/trackIntake/schedules'
import { loadOurData, type Side } from '@/lib/trackIntake/teamReview'
import { planSchedules, type PlannedEvent, type SlateTournament } from '@/lib/trackIntake/scheduleReview'
import { syncSeasonEvents, tournamentTeamsFromSchedules } from '@/lib/tournamentSchedule'

export type Ev = {
  id: string; key: string; kind: string; name: string; date_start: string; date_end: string | null; meet_time: string | null
  host_school_id: number | null; home_school_id: number | null; away_school_id: number | null; teams: number[]; other_teams: string[]
  out_of_state: boolean; tournament_id: string | null; aliases: string[]; status: string; reason: string | null; decided_by: string | null
  pushed_at: string | null; first_round: number; changed_round: number | null
  venue_status?: string; venue_set_by?: string | null; teams_set_by?: string | null; venue_note?: string | null
  title?: string | null; title_set_by?: string | null; kind_set_by?: string | null
  added_by_school?: number | null   // a coach put it on the schedule (coach area, 2026-12-11)
  parent_user_id?: string | null    // a parent added it to score (not on the schedule; Mat Whizzer approves it, 2026-12-11)
  jamboree_id?: string | null   // girls
}
export type ListingRow = { id: string; school_id: number; date_start: string; date_end: string | null; raw_name: string; meet_time: string | null; level: string | null; stream: string | null; event_id: string | null; first_round: number; pinned_event_id?: string | null }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Db = any

export async function replan(db: Db, side: Side, season: { id: number; label: string }, who: string | null) {
  const evT = `${side}_schedule_events`, liT = `${side}_schedule_listings`
  // every tournament (girls: and jamboree) set up in the Hub is on the schedule first: the lines below feed its event
  await syncSeasonEvents(db, side, season.label, 'schedule-import')
  const [li, loads, have] = await Promise.all([
    fetchAllRows<ListingRow>((f, t) => db.from(liT).select('*').eq('season_id', season.id).order('id').range(f, t)),
    fetchAllRows<{ school_id: number; round: number; track_team: string }>((f, t) => db.from(`${side}_schedule_loads`).select('school_id, round, track_team').eq('season_id', season.id).order('id').range(f, t)),
    fetchAllRows<Ev>((f, t) => db.from(evT).select('*').eq('season_id', season.id).order('id').range(f, t)),
  ])
  for (const r of [li, loads, have]) if (r.error) throw new Error(r.error.message)
  const round = Math.max(1, ...loads.data.map((l: { round: number }) => l.round))
  const our = await loadOurData(db, side, season.id)
  // out-of-state profiles and their aliases: an opponent we have one for is linked to it (Kyle 2026-11-30)
  const [oosS, oosA] = await Promise.all([
    fetchAllRows<{ id: number; display_name: string }>((f, t) => db.from('schools').select('id, display_name').eq('is_nj', false).order('id').range(f, t)),
    fetchAllRows<{ alias: string; school_id: number | null }>((f, t) => db.from('school_aliases').select('alias, school_id').eq('alias_type', 'oos').not('school_id', 'is', null).order('id').range(f, t)),
  ])
  const oos = { schools: oosS.data.map(s => ({ id: s.id, name: s.display_name })), aliases: oosA.data.map(a => ({ alias: a.alias, id: a.school_id as number })) }
  const oosNames = new Map(oos.schools.map(s => [s.id, s.name]))
  const nameOfId = (id: number) => our.schools.get(id)?.name ?? oosNames.get(id) ?? `school ${id}`
  // the Hub's records the lines can be: tournaments (and dual tournaments), girls jamborees — each under its own name,
  // then the ways schedules wrote it on its linked event (a link Kyle made in the review holds every round)
  const { data: tSlate } = await db.from(side === 'boys' ? 'in_season_tournaments' : 'in_season_tournaments_girls').select('id, name, season, start_date, kind').in('season', [season.label, prevLabel(season.label)]).limit(5000)
  const { data: jSlate } = side === 'girls' ? await db.from('jamborees_girls').select('id, name, season, start_date').in('season', [season.label, prevLabel(season.label)]).limit(5000) : { data: [] }
  const slateList: SlateTournament[] = [
    ...(tSlate ?? []).map((t: { id: string; name: string; season: string; start_date: string | null; kind: string | null }) => ({ id: t.id, name: t.name, season: t.season, start: t.start_date, kind: (t.kind ?? 'tournament') as 'tournament' | 'dual_tournament' })),
    ...(jSlate ?? []).map((j: { id: string; name: string; season: string; start_date: string | null }) => ({ id: j.id, name: j.name, season: j.season, start: j.start_date, kind: 'jamboree' as const })),
  ]
  const recOf = new Map(slateList.map(t => [t.id, t]))
  for (const e of have.data as Ev[]) {
    const rec = recOf.get(e.tournament_id ?? e.jamboree_id ?? '')
    if (rec) for (const a of e.aliases) if (a !== rec.name) slateList.push({ ...rec, name: a })
  }
  const bySchool = new Map<number, TrackSchedule>()
  for (const l of li.data) {
    const s = bySchool.get(l.school_id) ?? { team: '', listings: [] }
    s.listings.push({ dateStart: l.date_start, dateEnd: l.date_end, name: l.raw_name, time: l.meet_time ?? '', level: l.level ?? '', stream: l.stream ?? '' })
    bySchool.set(l.school_id, s)
  }
  const plan = planSchedules([...bySchool].map(([schoolId, schedule]) => ({ schoolId, schedule })), our, slateList, season.label, new Set(loads.data.map((l: { school_id: number }) => l.school_id)), oos, { jamborees: side === 'girls' })

  const now = new Date().toISOString()
  const byKey = new Map<string, Ev>(have.data.map((e: Ev) => [e.key, e]))
  const claimed = new Set<string>()
  // our schools only: linking an out-of-state opponent to its profile isn't a change of teams
  const ours = (a: number[]) => a.filter(x => our.schools.has(x))
  const sameTeams = (a: number[], b: number[]) => { const x = ours(a), y = ours(b); return x.length === y.length && x.every(v => y.includes(v)) }
  const listingEvent = new Map<string, string>()
  const inserts: { row: Record<string, unknown>; p: PlannedEvent }[] = []
  const differs = (old: Ev, patch: Record<string, unknown>) => Object.entries(patch).some(([k, v]) => k !== 'updated_at' && JSON.stringify((old as Record<string, unknown>)[k] ?? null) !== JSON.stringify(v ?? null))
  // Lines Kyle tied to an event (the review's event builder: a merge, a split, an event he built — Kyle 2026-12-01: "i
  // should be able to add the teams, change them, set a host") go to that event every round, whatever the reading rules
  // say. A planned event holding any such line is that event: its other lines join it (a later round's line for the same
  // quad), and teams the schedules add that Kyle's event doesn't have are flagged on it, never applied.
  const lkey = (schoolId: number, date: string, name: string) => `${schoolId}|${date}|${name}`
  const pinOf = new Map<string, string>()
  const evById = new Map<string, Ev>(have.data.map((e: Ev) => [e.id, e]))
  for (const l of li.data) if (l.pinned_event_id && evById.has(l.pinned_event_id)) pinOf.set(lkey(l.school_id, l.date_start, l.raw_name), l.pinned_event_id)
  const pinNotes = new Map<string, Set<number>>()
  const planned: PlannedEvent[] = []
  for (const p of plan.events) {
    const pins = p.listings.map(l => pinOf.get(lkey(l.schoolId, l.dateStart, l.name))).filter((x): x is string => !!x)
    if (!pins.length) { planned.push(p); continue }
    const count = new Map<string, number>(); for (const x of pins) count.set(x, (count.get(x) ?? 0) + 1)
    const main = [...count].sort((a, b) => b[1] - a[1])[0][0]
    for (const l of p.listings) {
      const to = pinOf.get(lkey(l.schoolId, l.dateStart, l.name)) ?? main
      listingEvent.set(lkey(l.schoolId, l.dateStart, l.name), to)
      claimed.add(to)
    }
    const target = evById.get(main)!
    const extra = ours(p.teams).filter(t => !target.teams.includes(t))
    if (extra.length) pinNotes.set(main, new Set([...(pinNotes.get(main) ?? []), ...extra]))
  }
  for (const [id, extra] of pinNotes) {
    const note = `The schedules also list ${[...extra].map(nameOfId).join(', ')} at it`
    if (evById.get(id)?.venue_note !== note) await db.from(evT).update({ venue_note: note }).eq('id', id)
  }
  // one event per Hub tournament / jamboree: planned groups that are the same record become one
  const linkOf = (p: PlannedEvent) => (p.tournamentId ? `t:${p.tournamentId}` : p.jamboreeId ? `j:${p.jamboreeId}` : null)
  const evLink = (e: Ev) => (e.tournament_id ? `t:${e.tournament_id}` : e.jamboree_id ? `j:${e.jamboree_id}` : null)
  for (let i = planned.length - 1; i >= 0; i--) {
    const lk = linkOf(planned[i]); if (!lk) continue
    const first = planned.findIndex(q => linkOf(q) === lk)
    if (first === i) continue
    const a = planned[first], b = planned[i]
    a.listings.push(...b.listings); a.teams = [...new Set([...a.teams, ...b.teams])]; a.otherTeams = [...new Set([...a.otherTeams, ...b.otherTeams])]
    a.aliases = [...new Set([...a.aliases, ...b.aliases])]; a.outOfState ||= b.outOfState; if (b.dateStart < a.dateStart) a.dateStart = b.dateStart
    planned.splice(i, 1)
  }
  const byLink = new Map<string, Ev>()
  for (const e of have.data as Ev[]) { const lk = evLink(e); if (lk) byLink.set(lk, e) }
  const mergedAway: string[] = []
  // a Hub tournament's event (Kyle 2026-12-02): the Hub sets its name, dates and kind (src/lib/tournamentSchedule.ts);
  // the schedules add their schools to its teams; it's on the schedule (a hold or hide Kyle chose stays); a schedule
  // date that disagrees with the Hub is noted, never applied
  const feedLinked = async (p: PlannedEvent, ev: Ev) => {
    claimed.add(ev.id)
    // a tournament: its teams are the Hub's Schools list (the schedules' schools join it; Kyle's stay) — mirrored below;
    // a girls jamboree (no Schools list): the schedules' schools, plus any Kyle added
    const teams = ev.tournament_id ? ev.teams : ev.teams_set_by ? [...ev.teams, ...p.teams.filter(t => !ev.teams.includes(t))] : [...new Set(p.teams)]
    const dates = [...new Set(p.listings.map(l => l.dateStart))].sort()
    const note = dates.some(d => d !== ev.date_start) ? `Schools list ${dates.join(', ')}; the Hub has ${ev.date_start}` : null
    const patch: Record<string, unknown> = {
      teams, other_teams: p.otherTeams, aliases: [...new Set([...ev.aliases, ...p.aliases])], meet_time: p.time ?? ev.meet_time,
      out_of_state: ev.out_of_state || p.outOfState, venue_note: note, updated_at: now,
      ...(ev.status === 'review' || ev.status === 'ready' ? { status: 'pushed', pushed_at: ev.pushed_at ?? now, reason: null } : {}),
    }
    if (differs(ev, patch)) {
      const { error } = await db.from(evT).update(patch).eq('id', ev.id)
      if (error) throw new Error(error.message)
    }
    if (ev.tournament_id) await tournamentTeamsFromSchedules(db, side, ev.tournament_id, p.teams)
    for (const l of p.listings) listingEvent.set(`${l.schoolId}|${l.dateStart}|${l.name}`, ev.id)
    // the event these lines made before the link (same key, no link of its own) is replaced by this one
    const twin = byKey.get(p.key)
    if (twin && twin.id !== ev.id && !evLink(twin) && !claimed.has(twin.id)) { claimed.add(twin.id); mergedAway.push(twin.id) }
  }
  for (const p of planned) {
    const lk = linkOf(p), linkedEv = lk ? byLink.get(lk) : undefined
    if (linkedEv && !claimed.has(linkedEv.id)) { await feedLinked(p, linkedEv); continue }
    // the tournament's event is already taken this round (lines Kyle tied to it, or another plan fed it): these lines
    // join it — never a second event with the same tournament (2026-12-06: the master dual list's re-sort stopped on
    // boys_schedule_events_tournament_uq)
    if (linkedEv) { for (const l of p.listings) listingEvent.set(`${l.schoolId}|${l.dateStart}|${l.name}`, linkedEv.id); continue }
    let old = byKey.get(p.key)
    if (old && !claimed.has(old.id) && evLink(old) && !lk) { await feedLinked(p, old); continue }
    // its key belongs to an event Kyle tied lines to (claimed above): this is another event — a key of its own
    for (let n = 2; old && claimed.has(old.id); n++) { p.key = `${p.key.replace(/#p\d+$/, '')}#p${n}`; old = byKey.get(p.key) }
    // a dual whose date moved in a later round is the same dual (same two schools, within two weeks)
    // A dual a parent added (Kyle 2026-12-11): once approved it is the schedules' dual (same two schools, same day), so a
    // school's schedule listing it later fills that event instead of adding a second; one still waiting for approval
    // (or rejected) is never picked up here
    if (!old && p.kind === 'dual' && p.teams.length === 2) old = have.data.find((e: Ev) => !claimed.has(e.id) && e.kind === 'dual' && sameTeams(e.teams, p.teams) && !planned.some(q => q.key === e.key)
      && (e.parent_user_id ? e.status === 'pushed' && e.date_start === p.dateStart : Math.abs(Date.parse(e.date_start) - Date.parse(p.dateStart)) <= 14 * 864e5))
    // a tri / quad whose venue a later round names (its key carries the host) is the same group: same date, the most
    // shared teams, at least two (Kyle 2026-12-01: "future updates that include venue will update them")
    if (!old && (p.kind === 'tri' || p.kind === 'quad')) {
      const shared = (e: Ev) => ours(e.teams).filter(t => p.teams.includes(t)).length
      old = have.data.filter((e: Ev) => !claimed.has(e.id) && (e.kind === 'tri' || e.kind === 'quad') && e.date_start === p.dateStart && !planned.some(q => q.key === e.key) && shared(e) >= 2)
        .sort((a: Ev, b: Ev) => shared(b) - shared(a))[0]
    }
    const fields = {
      key: p.key, kind: old?.kind_set_by ? old.kind : p.kind, ...(old?.title_set_by ? {} : { title: p.title ?? null }), teams: p.teams, other_teams: p.otherTeams, out_of_state: p.outOfState, aliases: p.aliases, date_end: p.dateEnd,
      meet_time: p.time, tournament_id: p.tournamentId && byLink.get(`t:${p.tournamentId}`) && byLink.get(`t:${p.tournamentId}`)!.id !== old?.id ? null : p.tournamentId,
      ...(side === 'girls' ? { jamboree_id: p.jamboreeId && byLink.get(`j:${p.jamboreeId}`) && byLink.get(`j:${p.jamboreeId}`)!.id !== old?.id ? null : p.jamboreeId ?? null } : {}), updated_at: now,
    }
    const plannedVals = { name: p.name, date_start: p.dateStart, host_school_id: p.hostId, home_school_id: p.homeId, away_school_id: p.awayId }
    let id: string
    if (!old) {
      inserts.push({ row: { ...fields, ...plannedVals, season_id: season.id, status: p.status, reason: p.reason, first_round: round, venue_status: p.venueStatus ?? 'unknown' }, p })   // always set: a batch mixing rows with and without it sends null for the rest (2026-12-06, the first girls load)
      continue
    } else {
      claimed.add(old.id)
      id = old.id
      const changed: string[] = []
      if (old.date_start !== p.dateStart) changed.push(`date ${old.date_start} → ${p.dateStart}`)
      if ((old.home_school_id ?? null) !== (p.homeId ?? null) && p.kind === 'dual') changed.push('home team')
      if (!sameTeams(old.teams, p.teams) && !old.teams_set_by) changed.push('teams')   // teams Kyle set: flagged below, not a change
      let patch: Record<string, unknown>
      // Kyle's own decisions can set the date and home (blue buttons), never the teams: a team change always counts
      const teamsChanged = changed.includes('teams')
      if (old.status === 'pushed') {
        // on the master schedule: Kyle's settled values stay; a real change goes back to him (a decided one: only a
        // change of teams, since its date / home may be his — Kyle 2026-11-30)
        const real = old.decided_by ? (teamsChanged ? ['teams'] : []) : changed
        patch = real.length ? { ...fields, status: 'review', reason: `Changed since it was pushed (round ${round}): ${real.join(', ')}`, changed_round: round } : { ...fields }
      } else if (old.status === 'held') {
        // held for a later round (Kyle 2026-11-30: "will that be compared to the list of held matches?"): checked again
        // every load — settled now → Ready (marked with the round); still open → stays held with today's reason
        patch = p.status === 'ready'
          ? { ...fields, ...plannedVals, status: 'ready', reason: `Settled in round ${round} (was held)`, changed_round: round }
          : { ...fields, reason: p.reason, ...(changed.length && old.first_round < round ? { changed_round: round } : {}) }
      } else if (old.decided_by) {
        // settled by Kyle (date, home, host, name, hidden): those stay
        patch = { ...fields, ...(old.status === 'review' ? { reason: p.reason } : {}) }
      } else {
        patch = { ...fields, ...plannedVals, status: p.status, reason: p.reason, ...(changed.length && old.first_round < round ? { changed_round: round } : {}) }
      }
      // tris / quads (Kyle 2026-12-01): the venue follows the schedules unless Kyle set it (then a disagreement is flagged,
      // never applied); teams Kyle set stay (a disagreement is flagged); the name follows teams and venue
      // a dual whose teams Kyle set (the event builder): his teams and home stay; a disagreement is flagged
      if (old.teams_set_by && ['tournament', 'dual_tournament', 'jamboree'].includes(old.kind)) {
        // a tournament whose teams Kyle set: his teams stay, and a school whose schedule newly lists it joins (noted)
        const added = p.teams.filter(t => !old.teams.includes(t))
        Object.assign(patch, { teams: [...old.teams, ...added], venue_note: added.length ? `Added from the schedules: ${added.map(nameOfId).join(', ')}` : (old.venue_note ?? null) })
      } else if (old.teams_set_by && old.kind === 'dual') {
        Object.assign(patch, { kind: old.kind, teams: old.teams, other_teams: old.other_teams, host_school_id: old.host_school_id, home_school_id: old.home_school_id, away_school_id: old.away_school_id, name: old.name,
          venue_note: sameTeams(old.teams, p.teams) ? null : `You set the teams; the schedules list ${ours(p.teams).map(nameOfId).join(', ')}` })
      } else if (old.kind === 'tri' || old.kind === 'quad' || p.kind === 'tri' || p.kind === 'quad') {
        const notes: string[] = []
        const teams = old.teams_set_by ? old.teams : p.teams
        if (old.teams_set_by && !sameTeams(old.teams, p.teams)) notes.push(`You set the teams; the schedules list ${ours(p.teams).map(nameOfId).join(', ')}`)
        const host = old.venue_set_by ? old.host_school_id : p.hostId
        if (old.venue_set_by && p.hostId != null && p.hostId !== old.host_school_id) notes.push(`You set ${old.host_school_id != null ? nameOfId(old.host_school_id) : 'TBD'}; the schedules say @ ${nameOfId(p.hostId)}`)
        const others = old.teams_set_by ? old.other_teams : p.otherTeams
        const list = [...teams.filter(t => t !== host).map(nameOfId), ...others].sort((a, b) => a.localeCompare(b))
        Object.assign(patch, {
          teams, other_teams: others, host_school_id: host, home_school_id: host,
          venue_status: old.venue_set_by ? old.venue_status : p.hostId != null ? 'confirmed' : 'unknown',
          venue_note: notes.join(' · ') || null,
          name: host != null ? `${list.join(', ')} @ ${nameOfId(host)}` : list.join(', '),
          // a soft hold (venue only) no longer waits in review
          ...(old.status === 'review' && !old.decided_by && p.status === 'ready' ? { status: 'ready', reason: null } : {}),
        })
      }
      if (differs(old, patch)) {
        const { error } = await db.from(evT).update(patch).eq('id', old.id)
        if (error) throw new Error(error.message)
      }
    }
    for (const l of p.listings) listingEvent.set(`${l.schoolId}|${l.dateStart}|${l.name}`, id)
  }
  for (let i = 0; i < inserts.length; i += 300) {
    const chunk = inserts.slice(i, i + 300)
    const { data, error } = await db.from(evT).insert(chunk.map(c => c.row)).select('id, key')
    if (error) throw new Error(error.message)
    const idOf = new Map((data ?? []).map((d: { id: string; key: string }) => [d.key, d.id]))
    for (const c of chunk) for (const l of c.p.listings) listingEvent.set(`${l.schoolId}|${l.dateStart}|${l.name}`, idOf.get(c.p.key) as string)
  }
  // events no schedule makes any more: off the list, unless pushed (then back to review)
  const plannedKeys = new Set(planned.map(p => p.key))
  // (a Hub tournament's event stays whether or not a schedule lists it: the Hub owns it)
  // a dual that was wrestled stays whatever the schedules say (Kyle 2026-12-06: results are how the schedule is kept;
  // "if we import all results for an evening and a match didn't happen, we can prune that one" — never one that happened)
  const wrestled = await wrestledPairs(db, side === 'girls' ? 'F' : 'M', season.id)
  const happened = (e: Ev) => e.kind === 'dual' && e.teams.length === 2 && wrestled.has(wrestledKey(e.date_start, e.teams[0], e.teams[1]))
  // (a coach's own event stays too: they put it on the schedule, Track not listing it changes nothing; Kyle 2026-12-11)
  const gone = (have.data as Ev[]).filter(e => !claimed.has(e.id) && !plannedKeys.has(e.key) && !evLink(e) && !happened(e) && !e.added_by_school && !e.parent_user_id)
  const gonePushed = gone.filter(e => e.status === 'pushed').map(e => e.id), goneOther = gone.filter(e => e.status !== 'pushed').map(e => e.id)
  for (let i = 0; i < gonePushed.length; i += 300) await db.from(evT).update({ status: 'review', reason: `No schedule lists it any more (round ${round})`, changed_round: round, updated_at: now }).in('id', gonePushed.slice(i, i + 300))
  // the lines of an event about to go are let go first (their event_id is set again below)
  goneOther.push(...mergedAway)
  for (let i = 0; i < goneOther.length; i += 300) { await db.from(liT).update({ event_id: null }).in('event_id', goneOther.slice(i, i + 300)); await db.from(evT).delete().in('id', goneOther.slice(i, i + 300)) }
  // each line → its event
  // in batches: every line whose event changed, sent whole (id: an upsert updates it)
  const moved = li.data.flatMap(l => { const ev = listingEvent.get(`${l.school_id}|${l.date_start}|${l.raw_name}`) ?? null; return ev !== l.event_id ? [{ ...l, event_id: ev }] : [] })
  for (let i = 0; i < moved.length; i += 500) { const { error } = await db.from(liT).upsert(moved.slice(i, i + 500), { onConflict: 'id' }); if (error) throw new Error(error.message) }
  await syncMatchups(db, side, season.id)
  await logAdmin(db, { admin_email: who, action: `schedule_replan_${side}`, details: { events: plan.events.length, listings: li.data.length, round } })
}

/** Every tri / quad's matchups follow its teams (Kyle 2026-12-01: "assume everyone wrestles each other and result day
 *  imports clean it up"): a pair of its teams with no matchup gets one; a scheduled matchup whose pair left the group
 *  goes; wrestled / didn't-happen matchups always stay. eventIds: only these groups (a hand edit), else the season. */
export async function syncMatchups(db: Db, side: Side, seasonId: number, eventIds?: string[]) {
  const evT = `${side}_schedule_events`, mT = `${side}_schedule_matchups`
  let q = db.from(evT).select('id, teams, status').eq('season_id', seasonId).in('kind', ['tri', 'quad'])
  if (eventIds) q = q.in('id', eventIds)
  const { data: evs, error } = await q
  if (error) throw new Error(`${evT}: ${error.message}`)
  const ids = (evs ?? []).map((e: { id: string }) => e.id)
  const have: { id: string; event_id: string; school_a: number; school_b: number; status: string }[] = []
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error: e } = await db.from(mT).select('id, event_id, school_a, school_b, status').in('event_id', ids.slice(i, i + 200))
    if (e) throw new Error(`${mT}: ${e.message}`)
    have.push(...(data ?? []))
  }
  const key = (ev: string, a: number, b: number) => `${ev}|${Math.min(a, b)}|${Math.max(a, b)}`
  const existing = new Map(have.map(m => [key(m.event_id, m.school_a, m.school_b), m]))
  const want = new Set<string>(), add: { event_id: string; school_a: number; school_b: number }[] = []
  for (const e of (evs ?? []) as { id: string; teams: number[]; status: string }[]) {
    if (e.status === 'hidden') continue
    const t = [...new Set(e.teams)]
    for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) {
      const k = key(e.id, t[i], t[j]); want.add(k)
      if (!existing.has(k)) add.push({ event_id: e.id, school_a: Math.min(t[i], t[j]), school_b: Math.max(t[i], t[j]) })
    }
  }
  const drop = have.filter(m => m.status === 'scheduled' && !want.has(key(m.event_id, m.school_a, m.school_b))).map(m => m.id)
  for (let i = 0; i < add.length; i += 500) { const { error: e } = await db.from(mT).insert(add.slice(i, i + 500)); if (e) throw new Error(`${mT} insert: ${e.message}`) }
  for (let i = 0; i < drop.length; i += 300) { const { error: e } = await db.from(mT).delete().in('id', drop.slice(i, i + 300)); if (e) throw new Error(`${mT} delete: ${e.message}`) }
  return { added: add.length, removed: drop.length }
}

/** Results day (Kyle 2026-12-01: "if we upload the scores for a day and the quad failed to include a matchup between two
 *  schools, we can confirm and remove"): each scheduled matchup on these dates with a wrestled dual (same date, same two
 *  schools) is marked wrestled and linked; returns what's left (no result) and any wrestled dual between a group's team
 *  and a school not in it that day (a team that may be wrong). */
export async function reconcileDays(db: Db, side: Side, seasonId: number, dates: string[]) {
  if (!dates.length) return { wrestled: 0, noResult: [] as { matchup: string; event: string; a: number; b: number }[], outside: [] as { dual: string; event: string; school: number; other: number }[] }
  const evT = `${side}_schedule_events`, mT = `${side}_schedule_matchups`
  const dmT = side === 'boys' ? 'dual_meets' : 'dual_meets_girls'
  const { data: evs } = await db.from(evT).select('id, teams, date_start, status').eq('season_id', seasonId).in('kind', ['tri', 'quad']).in('date_start', dates).neq('status', 'hidden')
  const { data: duals } = await (side === 'boys' ? db.from(dmT).select('id, meet_date, team1_school_id, team2_school_id').eq('gender', 'M') : db.from(dmT).select('id, meet_date, team1_school_id, team2_school_id')).in('meet_date', dates)
  const pair = (a: number, b: number) => `${Math.min(a, b)}|${Math.max(a, b)}`
  const dualAt = new Map<string, string>()
  for (const d of (duals ?? []) as { id: string; meet_date: string; team1_school_id: number; team2_school_id: number }[]) if (d.team1_school_id && d.team2_school_id) dualAt.set(`${d.meet_date}|${pair(d.team1_school_id, d.team2_school_id)}`, d.id)
  const evIds = (evs ?? []).map((e: { id: string }) => e.id)
  const { data: ms } = evIds.length ? await db.from(mT).select('id, event_id, school_a, school_b, status').in('event_id', evIds) : { data: [] }
  const dateOf = new Map((evs ?? []).map((e: { id: string; date_start: string }) => [e.id, e.date_start]))
  let wrestled = 0
  const noResult: { matchup: string; event: string; a: number; b: number }[] = []
  for (const m of (ms ?? []) as { id: string; event_id: string; school_a: number; school_b: number; status: string }[]) {
    if (m.status !== 'scheduled') continue
    const d = dualAt.get(`${dateOf.get(m.event_id)}|${pair(m.school_a, m.school_b)}`)
    if (d) { await db.from(mT).update({ status: 'wrestled', dual_meet_id: d }).eq('id', m.id); wrestled++ }
    else noResult.push({ matchup: m.id, event: m.event_id, a: m.school_a, b: m.school_b })
  }
  // a wrestled dual that day between a group's team and a school outside that group
  const outside: { dual: string; event: string; school: number; other: number }[] = []
  for (const d of (duals ?? []) as { id: string; meet_date: string; team1_school_id: number; team2_school_id: number }[]) {
    for (const e of (evs ?? []) as { id: string; teams: number[]; date_start: string }[]) {
      if (e.date_start !== d.meet_date) continue
      const in1 = e.teams.includes(d.team1_school_id), in2 = e.teams.includes(d.team2_school_id)
      if (in1 !== in2) outside.push({ dual: d.id, event: e.id, school: in1 ? d.team1_school_id : d.team2_school_id, other: in1 ? d.team2_school_id : d.team1_school_id })
    }
  }
  return { wrestled, noResult, outside }
}

export const prevLabel = (label: string) => { const [a] = label.split('-').map(Number); return `${a - 1}-${String(a).slice(2)}` }
