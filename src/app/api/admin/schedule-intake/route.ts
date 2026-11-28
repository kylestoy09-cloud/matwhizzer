// Schedule Import (preseason step 4, rounds 11/28 · 12/7 · 12/21 · 1/10). Admin only. Rules:
// src/lib/trackIntake/scheduleReview.ts. Every load keeps every line (listings) and sorts all of them again, so a
// later round fills in what an earlier one couldn't (the other school's schedule, a quad's fourth team).
//   GET  ?side=boys|girls
//   POST { side, action: 'load', schedules }               → saves the lines, sorts everything again
//   POST { side, action: 'name', name, schoolId }          → a name in the schedules is this school (saved as its
//                                                            alias), then everything is sorted again
//   POST { side, action: 'decide', id, status, date?, homeId?, hostId?, name? }
//          status: ready | held | hidden | review | pushed. Kyle's date / home / host / name stay through later rounds.
//   POST { side, action: 'push-ready' }                    → every ready event onto the master schedule
// An event already pushed that a later round changes (date, home, teams) or no longer lists goes back to review.
import { logAdmin } from '@/lib/adminLog'
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { getWorkingSeason } from '@/lib/season-context'
import { fetchAllRows } from '@/lib/fetchAllRows'
import { boysProgramSchoolIds, girlsProgramSchoolIds } from '@/lib/genderPrograms'
import type { TrackSchedule } from '@/lib/trackIntake/schedules'
import { loadOurData, type Side } from '@/lib/trackIntake/teamReview'
import { schoolOfTeam } from '@/lib/trackIntake/rosterReview'
import { planSchedules, type PlannedEvent } from '@/lib/trackIntake/scheduleReview'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

const sideOf = (v: unknown): Side | null => (v === 'boys' || v === 'girls' ? v : null)
type Ev = {
  id: string; key: string; kind: string; name: string; date_start: string; date_end: string | null; meet_time: string | null
  host_school_id: number | null; home_school_id: number | null; away_school_id: number | null; teams: number[]; other_teams: string[]
  out_of_state: boolean; tournament_id: string | null; aliases: string[]; status: string; reason: string | null; decided_by: string | null
  pushed_at: string | null; first_round: number; changed_round: number | null
}
type ListingRow = { id: string; school_id: number; date_start: string; date_end: string | null; raw_name: string; meet_time: string | null; level: string | null; stream: string | null; event_id: string | null; first_round: number }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any

async function replan(db: Db, side: Side, season: { id: number; label: string }, who: string | null) {
  const evT = `${side}_schedule_events`, liT = `${side}_schedule_listings`
  const [li, loads, have] = await Promise.all([
    fetchAllRows<ListingRow>((f, t) => db.from(liT).select('*').eq('season_id', season.id).order('id').range(f, t)),
    fetchAllRows<{ school_id: number; round: number; track_team: string }>((f, t) => db.from(`${side}_schedule_loads`).select('school_id, round, track_team').eq('season_id', season.id).order('id').range(f, t)),
    fetchAllRows<Ev>((f, t) => db.from(evT).select('*').eq('season_id', season.id).order('id').range(f, t)),
  ])
  for (const r of [li, loads, have]) if (r.error) throw new Error(r.error.message)
  const round = Math.max(1, ...loads.data.map((l: { round: number }) => l.round))
  const our = await loadOurData(db, side, season.id)
  const { data: slate } = await db.from(side === 'boys' ? 'in_season_tournaments' : 'in_season_tournaments_girls').select('id, name, season, start_date').in('season', [season.label, prevLabel(season.label)]).limit(5000)
  const bySchool = new Map<number, TrackSchedule>()
  for (const l of li.data) {
    const s = bySchool.get(l.school_id) ?? { team: '', listings: [] }
    s.listings.push({ dateStart: l.date_start, dateEnd: l.date_end, name: l.raw_name, time: l.meet_time ?? '', level: l.level ?? '', stream: l.stream ?? '' })
    bySchool.set(l.school_id, s)
  }
  const plan = planSchedules([...bySchool].map(([schoolId, schedule]) => ({ schoolId, schedule })), our, (slate ?? []).map((t: { id: string; name: string; season: string; start_date: string | null }) => ({ id: t.id, name: t.name, season: t.season, start: t.start_date })), season.label, new Set(loads.data.map((l: { school_id: number }) => l.school_id)))

  const now = new Date().toISOString()
  const byKey = new Map<string, Ev>(have.data.map((e: Ev) => [e.key, e]))
  const claimed = new Set<string>()
  const sameTeams = (a: number[], b: number[]) => a.length === b.length && a.every(x => b.includes(x))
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
      if (old.status === 'pushed') {
        // on the master schedule: Kyle's settled values stay; a real change goes back to him
        patch = changed.length && !old.decided_by ? { ...fields, status: 'review', reason: `Changed since it was pushed (round ${round}): ${changed.join(', ')}`, changed_round: round } : { ...fields }
      } else if (old.decided_by) {
        // settled by Kyle (date, home, host, name, held / hidden): those stay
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

const prevLabel = (label: string) => { const [a] = label.split('-').map(Number); return `${a - 1}-${String(a).slice(2)}` }

async function state(db: Db, side: Side, season: { id: number; label: string }) {
  const g = side === 'boys' ? 'M' : 'F'
  const [ev, li, loads, rloads, programs] = await Promise.all([
    fetchAllRows<Ev>((f, t) => db.from(`${side}_schedule_events`).select('*').eq('season_id', season.id).order('date_start').order('id').range(f, t)),
    fetchAllRows<ListingRow>((f, t) => db.from(`${side}_schedule_listings`).select('id, school_id, date_start, raw_name, level, event_id, first_round').eq('season_id', season.id).order('id').range(f, t)),
    fetchAllRows<{ school_id: number; round: number; lines: number; loaded_at: string; track_team: string }>((f, t) => db.from(`${side}_schedule_loads`).select('*').eq('season_id', season.id).order('id').range(f, t)),
    fetchAllRows<{ school_id: number; round: number; listed: number }>((f, t) => db.from(`${side}_roster_loads`).select('school_id, round, listed').eq('season_id', season.id).order('id').range(f, t)),
    g === 'M' ? boysProgramSchoolIds(db, season.id) : girlsProgramSchoolIds(db, season.id),
  ])
  const our = await loadOurData(db, side, season.id)
  const name = (id: number | null) => (id == null ? null : our.schools.get(id)?.name ?? `school ${id}`)
  const listingsOf = new Map<string, { school: string | null; raw: string; level: string | null }[]>()
  for (const l of li.data) if (l.event_id) listingsOf.set(l.event_id, [...(listingsOf.get(l.event_id) ?? []), { school: name(l.school_id), raw: l.raw_name, level: l.level }])
  const events = ev.data.map(e => ({ ...e, teamNames: e.teams.map(name), homeName: name(e.home_school_id), hostName: name(e.host_school_id), listings: listingsOf.get(e.id) ?? [] }))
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
  return { events, unknown: [...unknown].sort((a, b) => b[1] - a[1]).map(([n, c]) => ({ name: n, count: c })), tracker, schools: [...our.schools.values()].map(s => ({ id: s.id, name: s.name })).sort((a, b) => a.name.localeCompare(b.name)) }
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
        if (!schedules.length) return fail('No schedules in the file', 400)
        const our = await loadOurData(db, side, season.id)
        const unmatched: { team: string; count: number }[] = []
        const { data: prior } = await db.from(`${side}_schedule_loads`).select('school_id, round').eq('season_id', season.id).limit(50000)
        // every write in batches (a full round is ~3,000 lines; one request each ran past the time limit)
        let added = 0, seen = 0
        const { data: haveAll } = await db.from(`${side}_schedule_listings`).select('*').eq('season_id', season.id).limit(100000)
        const old = new Map((haveAll ?? []).map((h: Record<string, unknown>) => [`${h.school_id}|${h.date_start}|${h.raw_name}`, h]))
        const again: Record<string, unknown>[] = [], fresh: Record<string, unknown>[] = [], loadRows: Record<string, unknown>[] = []
        for (const s of schedules) {
          const schoolId = schoolOfTeam(s.team, our)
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
          loadRows.push({ season_id: season.id, school_id: schoolId, track_team: s.team, round, lines: s.listings.length, varsity, loaded_by: who })
        }
        // lines seen before (id: every column sent) apart from new ones (no id)
        for (let i = 0; i < again.length; i += 500) { const { error } = await db.from(`${side}_schedule_listings`).upsert(again.slice(i, i + 500), { onConflict: 'id' }); if (error) return fail(error.message) }
        for (let i = 0; i < fresh.length; i += 500) { const { error } = await db.from(`${side}_schedule_listings`).insert(fresh.slice(i, i + 500)); if (error) return fail(error.message) }
        for (let i = 0; i < loadRows.length; i += 500) { const { error } = await db.from(`${side}_schedule_loads`).insert(loadRows.slice(i, i + 500)); if (error) return fail(error.message) }
        await replan(db, side, season, who)
        return NextResponse.json({ added, seen, unmatched, ...(await state(db, side, season)) })
      }
      case 'name': {
        const name = String(body.name ?? '').trim(), schoolId = Number(body.schoolId)
        if (!name || !schoolId) return fail('Name and school needed', 400)
        const { data: clash } = await db.from('school_aliases').select('school_id').eq('alias', name).maybeSingle()
        if (clash && clash.school_id !== schoolId) return fail(`“${name}” already names another school`, 400)
        if (!clash) {
          const { error } = await db.from('school_aliases').insert({ school_id: schoolId, alias: name, alias_type: 'track_name', notes: `Track schedules ${season.label}`, confirmed_at: now })
          if (error) return fail(error.message)
        }
        await replan(db, side, season, who)
        return NextResponse.json(await state(db, side, season))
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
        const { error } = await db.from(evT).update(patch).eq('id', body.id)
        if (error) return fail(error.message)
        await logAdmin(db, { admin_email: who, action: `schedule_decide_${side}`, details: { id: body.id, ...patch } })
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

