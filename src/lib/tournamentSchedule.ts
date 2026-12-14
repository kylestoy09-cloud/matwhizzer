// The Tournament Hub ↔ the schedule (Kyle 2026-12-02: "the hub should create a tournament on the schedule and the
// schedule import should feed into the schedule and tournament as well whether it be by creating or adding schools to
// an existing tournament"; "when tournaments are set up and confirmed for a new season on the tournament hub, that
// should create the tournament on the schedule too").
//   - The Hub tournament (in_season_tournaments(_girls)) — or a girls jamboree (jamborees_girls) — is the record.
//   - It has one schedule event ({side}_schedule_events.tournament_id / girls jamboree_id, unique), on the schedule
//     (pushed) as soon as it's set up. Its name, dates and kind follow the Hub.
//   - The tournament's team list is the Hub's Schools list (in_season_tournament_participants(_girls), the Schools tab and
//     the Hub's school count): the Schedule Import adds each school whose schedule lists it (added_via schedule_import,
//     src/lib/trackIntake/scheduleReplan.ts), Kyle adds by hand in the Hub or the review (manual), results sync from
//     bouts. The schedule event's teams mirror it. (Girls jamborees have no Schools list: their event holds the teams.)
// Migration: docs/migrations/20261203_tournament_schedule_link.sql.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any
export type ScheduleSide = 'boys' | 'girls'

/** the first season with a Schedule Import: earlier seasons' tournaments never get schedule events */
export const FIRST_SCHEDULE_SEASON = '2026-27'   // season-literal-ok: the Schedule Import began this season (a fixed fact)

import { rateTournament } from '@/lib/tournamentRating'
export const sideOfGender = (g: 'M' | 'F' | string): ScheduleSide => (g === 'F' ? 'girls' : 'boys')
export const tournamentTableOf = (side: ScheduleSide) => (side === 'girls' ? 'in_season_tournaments_girls' : 'in_season_tournaments')
export const participantsTableOf = (side: ScheduleSide) => (side === 'girls' ? 'in_season_tournament_participants_girls' : 'in_season_tournament_participants')

/** the tournament's Schools list → its schedule event's teams; returns the list */
export async function mirrorTournamentTeams(db: Db, side: ScheduleSide, tournamentId: string): Promise<number[]> {
  const { data, error } = await db.from(participantsTableOf(side)).select('school_id').eq('in_season_tournament_id', tournamentId)
  if (error) throw new Error(`${participantsTableOf(side)}: ${error.message}`)
  const teams = [...new Set<number>((data ?? []).map((r: { school_id: number }) => r.school_id))].sort((a, b) => a - b)
  const evT = `${side}_schedule_events`
  const { data: ev } = await db.from(evT).select('id, teams').eq('tournament_id', tournamentId).maybeSingle()
  if (ev && JSON.stringify([...ev.teams].sort((a: number, b: number) => a - b)) !== JSON.stringify(teams)) {
    const { error: uErr } = await db.from(evT).update({ teams, updated_at: new Date().toISOString() }).eq('id', ev.id)
    if (uErr) throw new Error(`${evT}: ${uErr.message}`)
  }
  // its teams changed (or were looked at): rate it by the scale now (Kyle 2026-12-04: ratings follow imports, not a clock)
  await rateTournament(side === 'girls' ? 'F' : 'M', tournamentId, db as never)
  return teams
}

/** the schools whose schedules list the tournament join its Schools list (schedule_import); a school a schedule added
 *  that no schedule lists any more leaves; schools Kyle added (manual, rollover) always stay */
export async function tournamentTeamsFromSchedules(db: Db, side: ScheduleSide, tournamentId: string, listed: number[]): Promise<number[]> {
  const T = participantsTableOf(side)
  const { data, error } = await db.from(T).select('school_id, added_via').eq('in_season_tournament_id', tournamentId)
  if (error) throw new Error(`${T}: ${error.message}`)
  const have = new Map<number, string>((data ?? []).map((r: { school_id: number; added_via: string }) => [r.school_id, r.added_via]))
  const add = [...new Set(listed)].filter(t => !have.has(t))
  const drop = [...have].filter(([t, via]) => via === 'schedule_import' && !listed.includes(t)).map(([t]) => t)
  if (add.length) { const { error: e } = await db.from(T).upsert(add.map(school_id => ({ in_season_tournament_id: tournamentId, school_id, added_via: 'schedule_import' })), { onConflict: 'in_season_tournament_id,school_id', ignoreDuplicates: true }); if (e) throw new Error(`${T}: ${e.message}`) }
  if (drop.length) { const { error: e } = await db.from(T).delete().eq('in_season_tournament_id', tournamentId).in('school_id', drop); if (e) throw new Error(`${T}: ${e.message}`) }
  return mirrorTournamentTeams(db, side, tournamentId)
}

/** Kyle's team list from the review: new schools are his (manual), schools he took off leave */
export async function setTournamentTeams(db: Db, side: ScheduleSide, tournamentId: string, teams: number[]): Promise<number[]> {
  const T = participantsTableOf(side)
  const { data, error } = await db.from(T).select('school_id').eq('in_season_tournament_id', tournamentId)
  if (error) throw new Error(`${T}: ${error.message}`)
  const have = new Set<number>((data ?? []).map((r: { school_id: number }) => r.school_id))
  const add = teams.filter(t => !have.has(t)), drop = [...have].filter(t => !teams.includes(t))
  if (add.length) { const { error: e } = await db.from(T).upsert(add.map(school_id => ({ in_season_tournament_id: tournamentId, school_id, added_via: 'manual' })), { onConflict: 'in_season_tournament_id,school_id', ignoreDuplicates: true }); if (e) throw new Error(`${T}: ${e.message}`) }
  if (drop.length) { const { error: e } = await db.from(T).delete().eq('in_season_tournament_id', tournamentId).in('school_id', drop); if (e) throw new Error(`${T}: ${e.message}`) }
  return mirrorTournamentTeams(db, side, tournamentId)
}

async function seasonIdOf(db: Db, label: string): Promise<number | null> {
  const { data } = await db.from('seasons').select('id').eq('year_label', label).maybeSingle()
  return (data?.id as number | undefined) ?? null
}

type Rec = { id: string; name: string; season: string; start_date: string | null; end_date: string | null; kind: 'tournament' | 'dual_tournament' | 'jamboree'; is_oos?: boolean | null }

async function ensure(db: Db, side: ScheduleSide, rec: Rec, link: 'tournament_id' | 'jamboree_id', who: string): Promise<{ id: string; created: boolean } | null> {
  if (rec.season < FIRST_SCHEDULE_SEASON || !rec.start_date) return null
  const seasonId = await seasonIdOf(db, rec.season)
  if (seasonId == null) return null
  const evT = `${side}_schedule_events`
  const now = new Date().toISOString()
  const { data: ev, error } = await db.from(evT).select('id, name, kind, date_start, date_end, status, aliases, season_id').eq(link, rec.id).maybeSingle()
  if (error) throw new Error(`${evT}: ${error.message}`)
  const hub = { name: rec.name, kind: rec.kind, date_start: rec.start_date, date_end: rec.end_date && rec.end_date !== rec.start_date ? rec.end_date : null }
  if (ev) {
    const patch: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(hub)) if ((ev as Record<string, unknown>)[k] !== v) patch[k] = v
    if (!(ev.aliases ?? []).includes(rec.name)) patch.aliases = [...(ev.aliases ?? []), rec.name]
    // set up in the Hub = on the schedule; a tournament Kyle hid or held in the review stays that way
    if (ev.status === 'review' || ev.status === 'ready') Object.assign(patch, { status: 'pushed', pushed_at: now, reason: null, decided_by: ev.status === 'review' ? who : undefined, decided_at: ev.status === 'review' ? now : undefined })
    for (const k of Object.keys(patch)) if (patch[k] === undefined) delete patch[k]
    if (Object.keys(patch).length) {
      const { error: uErr } = await db.from(evT).update({ ...patch, updated_at: now }).eq('id', ev.id)
      if (uErr) throw new Error(`${evT}: ${uErr.message}`)
    }
    if (link === 'tournament_id') await mirrorTournamentTeams(db, side, rec.id)
    return { id: ev.id, created: false }
  }
  const { data: ins, error: iErr } = await db.from(evT).insert({
    season_id: seasonId, key: `hub|${rec.id}`, ...hub, [link]: rec.id, teams: [], other_teams: [], aliases: [rec.name],
    out_of_state: !!rec.is_oos, status: 'pushed', pushed_at: now, decided_by: who, decided_at: now,
  }).select('id').single()
  if (iErr) throw new Error(`${evT}: ${iErr.message}`)
  if (link === 'tournament_id') await mirrorTournamentTeams(db, side, rec.id)
  return { id: ins.id, created: true }
}

/** a Hub tournament's schedule event: created (on the schedule) or brought in line with the Hub */
export async function ensureTournamentEvent(db: Db, side: ScheduleSide, tournamentId: string, who = 'tournament-hub') {
  const { data: t, error } = await db.from(tournamentTableOf(side)).select('id, name, season, start_date, end_date, kind, is_oos').eq('id', tournamentId).maybeSingle()
  if (error) throw new Error(`${tournamentTableOf(side)}: ${error.message}`)
  if (!t) return null
  return ensure(db, side, { ...t, kind: t.kind ?? 'tournament' }, 'tournament_id', who)
}

/** a girls jamboree's schedule event */
export async function ensureJamboreeEvent(db: Db, jamboreeId: string, who = 'tournament-hub') {
  const { data: j, error } = await db.from('jamborees_girls').select('id, name, season, start_date, end_date').eq('id', jamboreeId).maybeSingle()
  if (error) throw new Error(`jamborees_girls: ${error.message}`)
  if (!j) return null
  return ensure(db, 'girls', { ...j, kind: 'jamboree' }, 'jamboree_id', who)
}

/** every tournament (and girls jamboree) set up for this season has its schedule event — the safety net the Schedule
 *  Import runs on each re-sort, so a tournament made anywhere (the Hub, a results import) lands on the schedule */
export async function syncSeasonEvents(db: Db, side: ScheduleSide, season: string, who = 'tournament-hub') {
  if (season < FIRST_SCHEDULE_SEASON) return { created: 0 }
  let created = 0
  const { data: ts, error } = await db.from(tournamentTableOf(side)).select('id, name, season, start_date, end_date, kind, is_oos, inactive_at').eq('season', season)
  if (error) throw new Error(`${tournamentTableOf(side)}: ${error.message}`)
  // a tournament marked inactive is off the schedule: never given a new event here (2026-12-13: Lady Mustang Melee,
  // made a jamboree, would have come back as a tournament)
  for (const t of (ts ?? []).filter((x: { inactive_at?: string | null }) => !x.inactive_at)) if ((await ensure(db, side, { ...t, kind: t.kind ?? 'tournament' }, 'tournament_id', who))?.created) created++
  if (side === 'girls') {
    const { data: js, error: jErr } = await db.from('jamborees_girls').select('id, name, season, start_date, end_date').eq('season', season)
    if (jErr) throw new Error(`jamborees_girls: ${jErr.message}`)
    for (const j of js ?? []) if ((await ensure(db, 'girls', { ...j, kind: 'jamboree' }, 'jamboree_id', who))?.created) created++
  }
  return { created }
}

/** one schedule event joins another (the same tournament written two ways): its lines, teams and ways of writing it
 *  move over, and it goes */
export async function mergeScheduleEvents(db: Db, side: ScheduleSide, keepId: string, fromIds: string[]) {
  const evT = `${side}_schedule_events`, liT = `${side}_schedule_listings`
  if (!fromIds.length) return
  const { data: all, error } = await db.from(evT).select('id, teams, aliases, other_teams').in('id', [keepId, ...fromIds])
  if (error) throw new Error(`${evT}: ${error.message}`)
  const keep = (all ?? []).find((e: { id: string }) => e.id === keepId)
  if (!keep) throw new Error('No such event')
  const src = (all ?? []).filter((e: { id: string }) => e.id !== keepId)
  const u = <T,>(a: T[], b: T[][]) => [...new Set([...a, ...b.flat()])]
  const { error: lErr } = await db.from(liT).update({ event_id: keepId }).in('event_id', fromIds)
  if (lErr) throw new Error(`${liT}: ${lErr.message}`)
  await db.from(liT).update({ pinned_event_id: keepId }).in('pinned_event_id', fromIds)
  const { error: uErr } = await db.from(evT).update({
    teams: u(keep.teams, src.map((e: { teams: number[] }) => e.teams)), aliases: u(keep.aliases, src.map((e: { aliases: string[] }) => e.aliases)),
    other_teams: u(keep.other_teams, src.map((e: { other_teams: string[] }) => e.other_teams)), updated_at: new Date().toISOString(),
  }).eq('id', keepId)
  if (uErr) throw new Error(`${evT}: ${uErr.message}`)
  const { error: dErr } = await db.from(evT).delete().in('id', fromIds)
  if (dErr) throw new Error(`${evT}: ${dErr.message}`)
  // a Hub tournament's event: the teams that came over join its Schools list
  const { data: k } = await db.from(evT).select('tournament_id, teams').eq('id', keepId).single()
  if (k?.tournament_id) {
    const T = participantsTableOf(side)
    const rows = (k.teams as number[]).map(school_id => ({ in_season_tournament_id: k.tournament_id, school_id, added_via: 'schedule_import' }))
    if (rows.length) { const { error: pErr } = await db.from(T).upsert(rows, { onConflict: 'in_season_tournament_id,school_id', ignoreDuplicates: true }); if (pErr) throw new Error(`${T}: ${pErr.message}`) }
    await mirrorTournamentTeams(db, side, k.tournament_id)
  }
}
