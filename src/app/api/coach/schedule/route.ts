// Coach area → Schedule (Kyle 2026-12-11: "add event's which automatically puts in on calendar. next time other school
// logs on - they can dispute it, otherwise it's live"). The program's events this season ({side}_schedule_events, the
// same master schedule the site shows). A coach's new event is pushed at once; the other schools in it see it in their
// own coach area with It's right / Something's wrong. A dispute (with what's wrong) alerts Kyle and waits in
// Admin → School Requests; the event stays up until he settles it.
//   GET ?school&program                → { season, events, toCheck, schools, tournaments }
//   POST { action: 'add', kind: 'dual', date, time, opponent | opponent_name, where: home|away|neutral }
//   POST { action: 'add', kind: 'multi', date, time, host, teams[], others[] }        → a tri / quad
//   POST { action: 'join', event_id }  → this school is in a tournament already on the schedule
//   POST { action: 'confirm' | 'dispute', event_id, note }  → another school's event: right, or what's wrong
//   POST { action: 'ask_tournament', name }  → a tournament not in the list: a request for Mat Whizzer to add it
//   DELETE { event_id }                → an event this coach added comes off (hidden; never one that was wrestled)
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { requireCoach, type Program } from '@/lib/auth/coachAccess'
import { getWorkingSeason } from '@/lib/season-context'
import { syncMatchups } from '@/lib/trackIntake/scheduleReplan'
import { alertRequest } from '@/lib/schoolRequests'
import { logAdmin } from '@/lib/adminLog'
import { eventLabel, type CoachEvent } from '@/lib/coachSchedule'

export const dynamic = 'force-dynamic'
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })
const DATE = /^\d{4}-\d{2}-\d{2}$/
const cleanTime = (t: unknown) => String(t ?? '').trim().slice(0, 20) || null
type Ev = CoachEvent & { status: string; added_by_email: string | null }

async function setup(school: number, program: Program) {
  const db = createSupabaseAdmin()
  const season = await getWorkingSeason(program)
  const side = program === 'F' ? 'girls' : 'boys'
  return { db, season, side: side as 'boys' | 'girls', evT: `${side}_schedule_events` }
}

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams
  const school = Number(p.get('school')), program = p.get('program') as Program
  if (!(await requireCoach(school, program))) return bad('Unauthorized', 401)
  const { db, season, side, evT } = await setup(school, program)
  const [{ data: evs, error }, { data: schools }, { data: tours }, { data: checks }] = await Promise.all([
    db.from(evT).select('id, kind, name, title, date_start, date_end, meet_time, home_school_id, away_school_id, host_school_id, teams, other_teams, status, added_by_school, added_by_email, added_at').eq('season_id', season.id).contains('teams', [school]).in('status', ['pushed', 'ready']).order('date_start'),
    db.from(`${side}_schools`).select('school_id, display_name').order('display_name'),
    db.from(evT).select('id, name, title, date_start, date_end, teams').eq('season_id', season.id).in('kind', ['tournament', 'dual_tournament']).eq('status', 'pushed').order('date_start'),
    db.from('school_change_requests').select('event_id, action, status, created_at').eq('kind', 'schedule').eq('school_id', school).eq('program', program).order('created_at'),
  ])
  if (error) return bad(error.message, 500)
  const names = new Map((schools ?? []).map(s => [s.school_id as number, s.display_name as string]))
  const mine = new Map((checks ?? []).map(c => [c.event_id as string, { action: c.action as string, status: c.status as string }]))
  const events = ((evs ?? []) as Ev[]).map(e => ({
    id: e.id, kind: e.kind, date: e.date_start, dateEnd: e.date_end, time: e.meet_time, label: eventLabel(e, school, names),
    addedByUs: e.added_by_school === school, addedBy: e.added_by_school && e.added_by_school !== school ? names.get(e.added_by_school) ?? 'another school' : null,
    check: mine.get(e.id) ?? null,
  }))
  return NextResponse.json({
    season: { id: season.id, label: season.label }, events,
    toCheck: events.filter(e => e.addedBy && !e.check).length,
    schools: (schools ?? []).filter(s => s.school_id !== school).map(s => ({ id: s.school_id, name: s.display_name })),
    tournaments: (tours ?? []).filter(t => !(t.teams ?? []).includes(school)).map(t => ({ id: t.id, name: t.title ?? t.name, date: t.date_start })),
  })
}

export async function POST(req: NextRequest) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const b = await req.json().catch(() => ({})) as Record<string, any>
  const school = Number(b.school), program = (b.program ?? null) as Program | null
  const c = await requireCoach(school, program)
  if (!c || !program) return bad('Unauthorized', 401)
  const { db, season, side, evT } = await setup(school, program)
  const now = new Date().toISOString()
  const { data: valid } = await db.from(`${side}_schools`).select('school_id, display_name')
  const nameOf = new Map((valid ?? []).map(s => [s.school_id as number, s.display_name as string]))
  const log = (action: string, details: object) => logAdmin(db, { admin_email: c.email, action: `coach_schedule_${action}`, entity_type: 'school', entity_id: String(school), details: { program, ...details } })

  if (b.action === 'confirm' || b.action === 'dispute') {
    const { data: e } = await db.from(evT).select('id, name, title, date_start, teams, added_by_school').eq('id', String(b.event_id)).maybeSingle()
    if (!e || !(e.teams ?? []).includes(school)) return bad('That event isn’t on your schedule')
    const note = String(b.note ?? '').trim().slice(0, 2000)
    if (b.action === 'dispute' && note.length < 10) return bad('Tell us what’s wrong so we can fix it')
    const row = { school_id: school, program, kind: 'schedule', action: b.action, note: note || null, status: b.action === 'confirm' ? 'resolved' : 'open',
      proposed: { event: e.title ?? e.name, date: e.date_start }, event_side: side, event_id: e.id, created_by_user: c.userId, created_by_email: c.email }
    const { data, error } = await db.from('school_change_requests').insert(row).select('*').single()
    if (error) return bad(/event_id|schedule/.test(error.message) ? 'Run docs/migrations/20261211_coach_schedule.sql first' : error.message, 500)
    await log(b.action, { event: e.id })
    if (!c.isAdmin) await alertRequest(db, data)
    return NextResponse.json({ ok: true })
  }

  // Kyle 2026-12-11: "have a check mark for not list - they check it and write in the tournament name and we'll add it"
  if (b.action === 'ask_tournament') {
    const name = String(b.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 200)
    if (name.length < 3) return bad('Write in the tournament name')
    const row = { school_id: school, program, kind: 'schedule', action: 'change', status: 'open', proposed: { tournament: name },
      event_side: side, created_by_user: c.userId, created_by_email: c.email }
    const { data, error } = await db.from('school_change_requests').insert(row).select('*').single()
    if (error) return bad(error.message, 500)
    await log('ask_tournament', { name })
    if (!c.isAdmin) await alertRequest(db, data)
    return NextResponse.json({ ok: true })
  }

  if (b.action === 'join') {
    const { data: e } = await db.from(evT).select('id, kind, teams, status, season_id').eq('id', String(b.event_id)).maybeSingle()
    if (!e || e.season_id !== season.id || !['tournament', 'dual_tournament'].includes(e.kind) || e.status !== 'pushed') return bad('No such tournament')
    if ((e.teams ?? []).includes(school)) return bad('You’re already in it')
    const { error } = await db.from(evT).update({ teams: [...e.teams, school], teams_set_by: c.email, updated_at: now }).eq('id', e.id)
    if (error) return bad(error.message, 500)
    await log('join', { event: e.id })
    return NextResponse.json({ ok: true })
  }

  if (b.action !== 'add') return bad('Unknown action')
  const date = String(b.date ?? '')
  if (!DATE.test(date)) return bad('Pick a date')
  const time = cleanTime(b.time)
  const me = nameOf.get(school) ?? `School ${school}`
  let row: Record<string, unknown>
  if (b.kind === 'dual') {
    const opp = b.opponent ? Number(b.opponent) : null
    const oppName = String(b.opponent_name ?? '').trim().slice(0, 80)
    if (opp != null && (!nameOf.has(opp) || opp === school)) return bad('Pick the other team')
    if (opp == null && oppName.length < 3) return bad('Pick the other team, or type its name if it isn’t listed')
    const where = b.where === 'away' ? 'away' : b.where === 'neutral' ? 'neutral' : 'home'
    const home = opp == null ? (where === 'home' ? school : null) : where === 'home' ? school : where === 'away' ? opp : null
    const them = opp != null ? nameOf.get(opp)! : oppName
    const key = opp != null ? `dual|${date}|${Math.min(school, opp)}|${Math.max(school, opp)}` : `dual|${date}|${school}|oos:${oppName.toLowerCase()}`
    row = {
      key, kind: 'dual', date_start: date, meet_time: time, teams: opp != null ? [school, opp] : [school], other_teams: opp != null ? [] : [oppName], out_of_state: opp == null,
      home_school_id: home, host_school_id: home, away_school_id: home === school ? opp : home === opp ? school : null,
      name: home === school ? `${them} @ ${me}` : home === opp ? `${me} @ ${them}` : `${me} vs. ${them}`,
      venue_status: where === 'neutral' ? 'unknown' : 'confirmed', venue_set_by: c.email,
    }
  } else if (b.kind === 'multi') {
    const teams = [...new Set([school, ...((b.teams ?? []) as unknown[]).map(Number)])].filter(t => nameOf.has(t) || t === school)
    const others = [...new Set(((b.others ?? []) as unknown[]).map(x => String(x).trim().slice(0, 80)).filter(x => x.length >= 3))]
    const n = teams.length + others.length
    if (n < 3) return bad('A tri or quad needs at least three teams')
    const host = b.host ? Number(b.host) : null
    if (host != null && !teams.includes(host)) return bad('The host has to be one of the teams')
    const list = [...teams.filter(t => t !== host).map(t => nameOf.get(t) ?? me), ...others].sort((x, y) => x.localeCompare(y))
    row = {
      key: `multi|${date}|${host ?? Math.min(...teams)}`, kind: n === 3 ? 'tri' : 'quad', date_start: date, meet_time: time, teams, other_teams: others, out_of_state: others.length > 0,
      host_school_id: host, home_school_id: host, name: host != null ? `${list.join(', ')} @ ${nameOf.get(host) ?? me}` : list.join(', '),
      venue_status: host != null ? 'confirmed' : 'unknown', venue_set_by: c.email, teams_set_by: c.email, kind_set_by: c.email,
    }
  } else return bad('Pick dual or tri / quad')

  const { data: same } = await db.from(evT).select('id, status, teams').eq('season_id', season.id).eq('key', row.key as string).maybeSingle()
  if (same && same.status !== 'hidden') return bad('That’s already on the schedule')
  const full = { ...row, season_id: season.id, status: 'pushed', pushed_at: now, decided_by: c.email, decided_at: now, reason: `Added by ${me} coach`, added_by_school: school, added_by_email: c.email, added_at: now, updated_at: now }
  const { data: made, error } = same
    ? await db.from(evT).update(full).eq('id', same.id).select('id').single()
    : await db.from(evT).insert(full).select('id').single()
  if (error || !made) return bad(error?.message.includes('added_by') ? 'Run docs/migrations/20261211_coach_schedule.sql first' : error?.message ?? 'Couldn’t add it', 500)
  if (row.kind !== 'dual') await syncMatchups(db, side, season.id, [made.id])
  await log('add', { event: made.id, ...row })
  return NextResponse.json({ ok: true, id: made.id })
}

export async function DELETE(req: NextRequest) {
  const b = await req.json().catch(() => ({})) as { school?: number; program?: Program; event_id?: string }
  const school = Number(b.school), program = b.program ?? null
  const c = await requireCoach(school, program)
  if (!c || !program) return bad('Unauthorized', 401)
  const { db, season, side, evT } = await setup(school, program)
  const { data: e } = await db.from(evT).select('*').eq('id', String(b.event_id)).maybeSingle()
  if (!e || e.season_id !== season.id || e.added_by_school !== school) return bad('You can take off only the events you added')
  const { data: wrestled } = await db.from(`${side}_schedule_matchups`).select('id').eq('event_id', e.id).eq('status', 'wrestled').limit(1)
  if (wrestled?.length) return bad('That one was wrestled: it stays')
  // a dual (no pairings): being scored, scored, or a result on file for that day and those two teams (code review 2026-12-11)
  if (e.kind === 'dual') {
    const { data: live } = await db.from('live_duals').select('card_id').eq('card_id', e.id).limit(1)
    const [t1, t2] = (e.teams as number[]) ?? []
    const { data: res } = t1 != null && t2 != null
      ? await db.from(program === 'F' ? 'dual_meets_girls' : 'dual_meets').select('id').eq('meet_date', e.date_start).or(`and(team1_school_id.eq.${t1},team2_school_id.eq.${t2}),and(team1_school_id.eq.${t2},team2_school_id.eq.${t1})`).limit(1)
      : { data: [] }
    if (live?.length || res?.length) return bad('That one was wrestled (or is being scored): it stays')
  }
  const { error } = await db.from(evT).update({ status: 'hidden', reason: `Taken off by ${c.email}`, updated_at: new Date().toISOString() }).eq('id', e.id)
  if (error) return bad(error.message, 500)
  await logAdmin(db, { admin_email: c.email, action: 'coach_schedule_remove', entity_type: 'school', entity_id: String(school), details: { program, event: e } })
  return NextResponse.json({ ok: true })
}
