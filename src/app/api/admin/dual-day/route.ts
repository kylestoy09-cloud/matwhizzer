// Dual Result Import (Kyle 2026-12-03): one day's scheduled duals against the duals wrestled that day. Admin only.
//   GET  ?gender=M|F&date=YYYY-MM-DD → DayReport (src/lib/dualDay.ts)
//   POST { gender, date, action, ... }
//     didnt_happen { key }        a scheduled dual / pairing / dual tournament didn't happen (dual: hidden from the public
//                                 schedule with that reason; pairing: matchup status didnt_happen)
//     reopen { key }              undo that
//     postpone { key, to }        a scheduled dual moved to another date (a dual only)
//     add_to_schedule { dual_meet_id }  a dual that came in but wasn't on the schedule: add it (pushed)
//     mark_playoffs               mark the day's team playoff duals (two seeded teams of a bracket, on a playoff date)
//     clear { task_id }           complete the day's task — only when nothing is open
import { scheduleFromResults } from '@/lib/scheduleFromResults'
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { dualDay } from '@/lib/dualDay'
import { logAdmin } from '@/lib/adminLog'

export const dynamic = 'force-dynamic'
const DATE = /^\d{4}-\d\d-\d\d$/

export async function GET(req: NextRequest) {
  if (!await getAdminUser()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const g = req.nextUrl.searchParams.get('gender') === 'F' ? 'F' : 'M'
  const date = req.nextUrl.searchParams.get('date') ?? ''
  if (!DATE.test(date)) return NextResponse.json({ error: 'date needed' }, { status: 400 })
  return NextResponse.json(await dualDay(g, date))
}

export async function POST(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const b = await req.json().catch(() => ({}))
  const g: 'M' | 'F' = b.gender === 'F' ? 'F' : 'M'
  const side = g === 'F' ? 'girls' : 'boys'
  const date = String(b.date ?? '')
  if (!DATE.test(date)) return NextResponse.json({ error: 'date needed' }, { status: 400 })
  const db = createSupabaseAdmin()
  const who = user.email ?? null
  const now = new Date().toISOString()
  const ev = `${side}_schedule_events`, mu = `${side}_schedule_matchups`
  let err: string | null = null

  // every day action is held to the task's date: a stale page can't touch another day (code review 2026-12-03)
  if (b.action === 'didnt_happen' || b.action === 'reopen') {
    const off = b.action === 'didnt_happen'
    const { data: m } = await db.from(mu).select('id, event_id').eq('id', b.key).maybeSingle()
    if (m) {
      const { data: parent } = await db.from(ev).select('date_start').eq('id', m.event_id).maybeSingle()
      if (parent?.date_start !== date) return NextResponse.json({ error: `That pairing isn't on ${date}.` }, { status: 409 })
      err = (await db.from(mu).update({ status: off ? 'didnt_happen' : 'scheduled', decided_by: who, decided_at: now }).eq('id', b.key)).error?.message ?? null
    } else {
      // undo puts back only a dual this task hid ("didn't happen"), never another status
      const q = db.from(ev).update(off ? { status: 'hidden', reason: `didn't happen (Dual Result Import ${date})`, decided_by: who, decided_at: now } : { status: 'pushed', reason: null, decided_by: who, decided_at: now })
        .eq('id', b.key).eq('date_start', date)
      const r = await (off ? q.eq('status', 'pushed') : q.eq('status', 'hidden').like('reason', "didn't happen%")).select('id')
      err = r.error?.message ?? (!(r.data ?? []).length ? `That dual isn't open on ${date}.` : null)
    }
  } else if (b.action === 'postpone') {
    if (!DATE.test(String(b.to ?? ''))) return NextResponse.json({ error: 'a new date is needed' }, { status: 400 })
    const { data: e } = await db.from(ev).select('id, kind, key, date_start').eq('id', b.key).maybeSingle()
    if (!e || e.kind !== 'dual') return NextResponse.json({ error: 'only a scheduled dual can be moved here' }, { status: 400 })
    if (e.date_start !== date) return NextResponse.json({ error: `That dual isn't on ${date} any more.` }, { status: 409 })
    const key = String(e.key).replace(`|${date}|`, `|${b.to}|`)
    const { data: clash } = await db.from(ev).select('id').eq('key', key).neq('id', e.id).maybeSingle()
    if (clash) return NextResponse.json({ error: `These two already have a dual on ${b.to}.` }, { status: 409 })
    err = (await db.from(ev).update({ date_start: b.to, key, changed_round: null, decided_by: who, decided_at: now, updated_at: now }).eq('id', e.id).eq('date_start', date)).error?.message ?? null
  } else if (b.action === 'add_to_schedule') {
    const { data: d } = await db.from(g === 'F' ? 'dual_meets_girls' : 'dual_meets').select('id, season_id, meet_date, team1_school_id, team2_school_id').eq('id', b.dual_meet_id).maybeSingle()
    if (!d?.team1_school_id || !d.team2_school_id) return NextResponse.json({ error: 'that dual has no two schools' }, { status: 400 })
    if (d.meet_date !== date) return NextResponse.json({ error: `That dual isn't on ${date}.` }, { status: 409 })
    const { data: s } = await db.from('schools').select('id, display_name').in('id', [d.team1_school_id, d.team2_school_id])
    const nm = new Map((s ?? []).map(x => [x.id, x.display_name]))
    const [lo, hi] = [d.team1_school_id, d.team2_school_id].sort((x, y) => x - y)
    const key = `dual|${d.meet_date}|${lo}|${hi}`
    // already there (hidden as "didn't happen", or added a moment ago): put that one back on, never a second
    const { data: have } = await db.from(ev).select('id, status').eq('key', key).maybeSingle()
    if (have) err = have.status === 'pushed' ? null : (await db.from(ev).update({ status: 'pushed', reason: 'back on from Dual Result Import', decided_by: who, decided_at: now, pushed_at: now }).eq('id', have.id)).error?.message ?? null
    // team1 is the home team on dual_meets
    else err = (await db.from(ev).insert({
      season_id: d.season_id, key, kind: 'dual', name: `${nm.get(d.team2_school_id) ?? 'TBD'} @ ${nm.get(d.team1_school_id) ?? 'TBD'}`,
      date_start: d.meet_date, home_school_id: d.team1_school_id, host_school_id: d.team1_school_id, away_school_id: d.team2_school_id,
      teams: [d.team2_school_id, d.team1_school_id], other_teams: [], status: 'pushed', reason: 'added from Dual Result Import',
      decided_by: who, decided_at: now, pushed_at: now,
    })).error?.message ?? null
  } else if (b.action === 'add_all_to_schedule') {
    // Confirm all (Kyle 2026-12-06): every dual that came in that day and isn't on the schedule, after he checked them
    await scheduleFromResults(db, g, date, date, who).catch(e => { err = String(e) })   // logged below with every action
  } else if (b.action === 'resolve_disagreement') {
    // reviewed: the live-scored result stands (it is the official one); the note is closed
    err = (await db.from('dual_import_disagreements').update({ resolved_at: now, resolved_by: who }).eq('id', Number(b.id)).eq('meet_date', date)).error?.message ?? null
  } else if (b.action === 'mark_playoffs') {
    // the day's team playoff duals (found by date + seeds) marked is_playoff
    const r = await dualDay(g, date, db)
    const ids = r.extra.filter(x => x.playoff && !x.marked).map(x => x.id)
    if (ids.length) err = (await db.from(g === 'F' ? 'dual_meets_girls' : 'dual_meets').update({ is_playoff: true }).in('id', ids)).error?.message ?? null
  } else if (b.action === 'clear') {
    const r = await dualDay(g, date, db)
    if (r.open) return NextResponse.json({ error: `${r.open} dual${r.open === 1 ? ' is' : 's are'} still open` }, { status: 409 })
    err = (await db.from('admin_tasks').update({ completed_at: now, completed_by: who }).eq('id', b.task_id).eq('gender', g)).error?.message ?? null
  } else return NextResponse.json({ error: 'unknown action' }, { status: 400 })

  if (err) return NextResponse.json({ error: err }, { status: 500 })
  await logAdmin(db, { admin_email: who, action: `dual_day_${b.action}`, entity_type: `${side}_schedule`, entity_id: String(b.key ?? b.dual_meet_id ?? b.task_id ?? ''), details: { date, to: b.to ?? null } })
  return NextResponse.json(await dualDay(g, date, db))
}
