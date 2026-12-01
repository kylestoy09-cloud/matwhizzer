// The Schedule Import's re-sort (Kyle 2026-11-28 / 11-30): every stored schedule line read again with the current rules
// (src/lib/trackIntake/scheduleReview.ts) and the season's events updated — Kyle's decisions kept by event key. Used by
// /api/admin/schedule-intake on every load and name, and by scripts after a rule change.
import { logAdmin } from '@/lib/adminLog'
import { fetchAllRows } from '@/lib/fetchAllRows'
import type { TrackSchedule } from '@/lib/trackIntake/schedules'
import { loadOurData, type Side } from '@/lib/trackIntake/teamReview'
import { planSchedules, type PlannedEvent } from '@/lib/trackIntake/scheduleReview'

export type Ev = {
  id: string; key: string; kind: string; name: string; date_start: string; date_end: string | null; meet_time: string | null
  host_school_id: number | null; home_school_id: number | null; away_school_id: number | null; teams: number[]; other_teams: string[]
  out_of_state: boolean; tournament_id: string | null; aliases: string[]; status: string; reason: string | null; decided_by: string | null
  pushed_at: string | null; first_round: number; changed_round: number | null
}
export type ListingRow = { id: string; school_id: number; date_start: string; date_end: string | null; raw_name: string; meet_time: string | null; level: string | null; stream: string | null; event_id: string | null; first_round: number }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Db = any

export async function replan(db: Db, side: Side, season: { id: number; label: string }, who: string | null) {
  const evT = `${side}_schedule_events`, liT = `${side}_schedule_listings`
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
  const { data: slate } = await db.from(side === 'boys' ? 'in_season_tournaments' : 'in_season_tournaments_girls').select('id, name, season, start_date').in('season', [season.label, prevLabel(season.label)]).limit(5000)
  const bySchool = new Map<number, TrackSchedule>()
  for (const l of li.data) {
    const s = bySchool.get(l.school_id) ?? { team: '', listings: [] }
    s.listings.push({ dateStart: l.date_start, dateEnd: l.date_end, name: l.raw_name, time: l.meet_time ?? '', level: l.level ?? '', stream: l.stream ?? '' })
    bySchool.set(l.school_id, s)
  }
  const plan = planSchedules([...bySchool].map(([schoolId, schedule]) => ({ schoolId, schedule })), our, (slate ?? []).map((t: { id: string; name: string; season: string; start_date: string | null }) => ({ id: t.id, name: t.name, season: t.season, start: t.start_date })), season.label, new Set(loads.data.map((l: { school_id: number }) => l.school_id)), oos)

  const now = new Date().toISOString()
  const byKey = new Map<string, Ev>(have.data.map((e: Ev) => [e.key, e]))
  const claimed = new Set<string>()
  // our schools only: linking an out-of-state opponent to its profile isn't a change of teams
  const ours = (a: number[]) => a.filter(x => our.schools.has(x))
  const sameTeams = (a: number[], b: number[]) => { const x = ours(a), y = ours(b); return x.length === y.length && x.every(v => y.includes(v)) }
  const listingEvent = new Map<string, string>()
  const inserts: { row: Record<string, unknown>; p: PlannedEvent }[] = []
  const differs = (old: Ev, patch: Record<string, unknown>) => Object.entries(patch).some(([k, v]) => k !== 'updated_at' && JSON.stringify((old as Record<string, unknown>)[k] ?? null) !== JSON.stringify(v ?? null))
  for (const p of plan.events) {
    let old = byKey.get(p.key)
    // a dual whose date moved in a later round is the same dual (same two schools, within two weeks)
    if (!old && p.kind === 'dual' && p.teams.length === 2) old = have.data.find((e: Ev) => !claimed.has(e.id) && e.kind === 'dual' && sameTeams(e.teams, p.teams) && !plan.events.some(q => q.key === e.key) && Math.abs(Date.parse(e.date_start) - Date.parse(p.dateStart)) <= 14 * 864e5)
    const fields = {
      key: p.key, kind: p.kind, teams: p.teams, other_teams: p.otherTeams, out_of_state: p.outOfState, aliases: p.aliases, date_end: p.dateEnd,
      meet_time: p.time, tournament_id: p.tournamentId, updated_at: now,
    }
    const planned = { name: p.name, date_start: p.dateStart, host_school_id: p.hostId, home_school_id: p.homeId, away_school_id: p.awayId }
    let id: string
    if (!old) {
      inserts.push({ row: { ...fields, ...planned, season_id: season.id, status: p.status, reason: p.reason, first_round: round }, p })
      continue
    } else {
      claimed.add(old.id)
      id = old.id
      const changed: string[] = []
      if (old.date_start !== p.dateStart) changed.push(`date ${old.date_start} → ${p.dateStart}`)
      if ((old.home_school_id ?? null) !== (p.homeId ?? null) && p.kind === 'dual') changed.push('home team')
      if (!sameTeams(old.teams, p.teams)) changed.push('teams')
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
          ? { ...fields, ...planned, status: 'ready', reason: `Settled in round ${round} (was held)`, changed_round: round }
          : { ...fields, reason: p.reason, ...(changed.length && old.first_round < round ? { changed_round: round } : {}) }
      } else if (old.decided_by) {
        // settled by Kyle (date, home, host, name, hidden): those stay
        patch = { ...fields, ...(old.status === 'review' ? { reason: p.reason } : {}) }
      } else {
        patch = { ...fields, ...planned, status: p.status, reason: p.reason, ...(changed.length && old.first_round < round ? { changed_round: round } : {}) }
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
  const plannedKeys = new Set(plan.events.map(p => p.key))
  const gone = (have.data as Ev[]).filter(e => !claimed.has(e.id) && !plannedKeys.has(e.key))
  const gonePushed = gone.filter(e => e.status === 'pushed').map(e => e.id), goneOther = gone.filter(e => e.status !== 'pushed').map(e => e.id)
  for (let i = 0; i < gonePushed.length; i += 300) await db.from(evT).update({ status: 'review', reason: `No schedule lists it any more (round ${round})`, changed_round: round, updated_at: now }).in('id', gonePushed.slice(i, i + 300))
  // the lines of an event about to go are let go first (their event_id is set again below)
  for (let i = 0; i < goneOther.length; i += 300) { await db.from(liT).update({ event_id: null }).in('event_id', goneOther.slice(i, i + 300)); await db.from(evT).delete().in('id', goneOther.slice(i, i + 300)) }
  // each line → its event
  // in batches: every line whose event changed, sent whole (id: an upsert updates it)
  const moved = li.data.flatMap(l => { const ev = listingEvent.get(`${l.school_id}|${l.date_start}|${l.raw_name}`) ?? null; return ev !== l.event_id ? [{ ...l, event_id: ev }] : [] })
  for (let i = 0; i < moved.length; i += 500) { const { error } = await db.from(liT).upsert(moved.slice(i, i + 500), { onConflict: 'id' }); if (error) throw new Error(error.message) }
  await logAdmin(db, { admin_email: who, action: `schedule_replan_${side}`, details: { events: plan.events.length, listings: li.data.length, round } })
}

export const prevLabel = (label: string) => { const [a] = label.split('-').map(Number); return `${a - 1}-${String(a).slice(2)}` }
