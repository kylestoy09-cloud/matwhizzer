// Season tasks made from the pushed schedule (Kyle 2026-12-03). One task per day, each side its own:
//   Dual Result Import    — every day with duals (dual, tri, quad, dual tournament), made the morning of. Every dual that
//                           day is attached; the task's dashboard pastes the day's TrackWrestling results and reviews
//                           what's on the schedule without a result and what came in that isn't on the schedule.
//   Seed Tournaments      — 4 days before each tournament day: that day's tournaments AND dual tournaments, to seed
//                           (individual: the bracket PDF; dual tournament: the team bracket).
//   Tournament Results    — on the tournament's (last) day: that day's individual tournaments, to load the results CSV.
//                           Dual tournaments are scored dual-style (through Dual Result Import), so they aren't here.
//   7 Things · From Yesterday — with every Dual Result Import (Kyle 2026-12-10: "every day we have a dual result import
//                           task, create a 7 things from yesterday task … import the results and then open the 7 things
//                           tab and work from there"): that match day's From Yesterday, due the next day (it posts at
//                           noon then). Opens the 7 Things Hub in the task; publishing that day's edition completes it.
//                           Made from 2026-12-10 on (earlier days were already written).
// Idempotent: keyed by process_key (`dual_import:<date>`, `seed:<date>`, `results:<date>`) per side; run by the hourly
// cron and whenever the Season dashboard opens. A task already made is never remade or reopened.
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { easternDate } from '@/lib/challenge'
import { playoffDates } from '@/lib/teamPlayoffs'

type Db = ReturnType<typeof createSupabaseAdmin>
export const DUAL_KINDS = ['dual', 'tri', 'quad', 'dual_tournament'] as const
export const SEED_KINDS = ['tournament', 'dual_tournament'] as const
export const SEED_DAYS_BEFORE = 4
const BACKFILL_DAYS = 7   // a day missed (the cron down, a late push) is still made within a week

const addDays = (d: string, n: number) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10) }
const nice = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })

export type TaskKind = 'dual_import' | 'seed' | 'results' | 'seven_things'
export const SEVEN_THINGS_TASKS_FROM = '2026-12-10'   // season-literal-ok: the day these tasks began, not a season
export const taskDate = (processKey: string | null) => /^(dual_import|seed|results|seven_things):(\d{4}-\d\d-\d\d)$/.exec(processKey ?? '')?.[2] ?? null

export async function syncScheduleTasks(db: Db, g: 'M' | 'F', today = easternDate()) {
  const side = g === 'F' ? 'girls' : 'boys'
  const from = addDays(today, -BACKFILL_DAYS), to = addDays(today, SEED_DAYS_BEFORE)
  const { data: evs, error } = await db.from(`${side}_schedule_events`).select('kind, date_start, date_end')
    .eq('status', 'pushed').gte('date_start', from).lte('date_start', to)
  if (error) return { error: error.message }
  const want = new Map<string, { kind: TaskKind; date: string; n: number }>()
  const bump = (kind: TaskKind, date: string) => { const k = `${kind}:${date}`; const w = want.get(k) ?? { kind, date, n: 0 }; w.n++; want.set(k, w) }
  for (const e of evs ?? []) {
    if ((DUAL_KINDS as readonly string[]).includes(e.kind) && e.date_start <= today) bump('dual_import', e.date_start)
    if ((SEED_KINDS as readonly string[]).includes(e.kind) && e.date_start >= today) bump('seed', e.date_start)
    const last = e.date_end ?? e.date_start
    if (e.kind === 'tournament' && last <= today && last >= from) bump('results', last)
  }
  // team playoff days (season_calendar): the playoff duals aren't on the schedule, so the day gets its task from the
  // calendar (Kyle 2026-12-03: the team postseason's results come in through the Dual Result Import)
  const { data: season } = await db.from('seasons').select('id').lte('start_date', today).order('start_date', { ascending: false }).limit(1).maybeSingle()
  if (season) for (const d of await playoffDates(g, season.id, db)) if (d <= today && d >= from && !want.has(`dual_import:${d}`)) want.set(`dual_import:${d}`, { kind: 'dual_import', date: d, n: 0 })
  // a day a parent scored a dual gets its Dual Result Import too, even with nothing on the schedule: that is where
  // parent duals are confirmed (Kyle 2026-12-14)
  const { data: pd } = await db.from('live_duals').select('meet_date').eq('gender', g).eq('by_parent', true).gte('meet_date', from).lte('meet_date', today)
  for (const d of new Set((pd ?? []).map(x => x.meet_date as string))) if (d && !want.has(`dual_import:${d}`)) want.set(`dual_import:${d}`, { kind: 'dual_import', date: d, n: 0 })
  // each match day's 7 Things task goes with its Dual Result Import (not for a day whose edition is out already)
  const days = [...want.values()].filter(w => w.kind === 'dual_import' && w.date >= SEVEN_THINGS_TASKS_FROM).map(w => w.date)
  if (days.length) {
    const { data: out } = await db.from(`${side}_seven_things`).select('covers_date').eq('kind', 'from_yesterday').eq('status', 'scheduled').in('covers_date', days)
    const done = new Set((out ?? []).map(e => e.covers_date as string))
    for (const d of days) if (!done.has(d)) want.set(`seven_things:${d}`, { kind: 'seven_things', date: d, n: 0 })
  }
  if (!want.size) return { made: 0 }
  const { data: have } = await db.from('admin_tasks').select('process_key').eq('gender', g).in('process_key', [...want.keys()])
  const exists = new Set((have ?? []).map(t => t.process_key))
  const rows = [...want.entries()].filter(([k]) => !exists.has(k)).map(([k, w]) => taskRow(g, k, w))
  if (!rows.length) return { made: 0 }
  const { error: insErr } = await db.from('admin_tasks').insert(rows)
  return insErr ? { error: insErr.message } : { made: rows.length, keys: rows.map(r => r.process_key) }
}

function taskRow(g: 'M' | 'F', k: string, w: { kind: TaskKind; date: string; n: number }) {
  return {
    dashboard: 'season', gender: g, group_type: 'process', process_key: k, created_by: 'schedule',
    order_index: w.kind === 'seed' ? 1 : w.kind === 'results' ? 2 : 0,
    due_date: w.kind === 'seed' ? addDays(w.date, -1) : w.kind === 'seven_things' ? addDays(w.date, 1) : w.date,
    workspace_tool: w.kind === 'seven_things' ? 'seven_things' : w.kind === 'dual_import' ? 'dual_day' : w.kind === 'seed' ? 'tournament_seed' : 'tournament_results',
    title: w.kind === 'seven_things' ? `7 Things · From Yesterday · ${nice(w.date)}` : w.kind === 'dual_import' ? `Dual Result Import · ${nice(w.date)}` : w.kind === 'seed' ? `Seed Tournaments · ${nice(w.date)}` : `Tournament Results · ${nice(w.date)}`,
    description: w.kind === 'seven_things' ? `Write the From Yesterday for ${nice(w.date)}'s matches (after the Dual Result Import) and publish it; it posts ${nice(addDays(w.date, 1))} at noon.`
      : w.kind === 'dual_import' ? (w.n ? `${w.n} scheduled dual event${w.n === 1 ? '' : 's'} (duals, tris, quads, dual tournaments): paste the day's TrackWrestling results and review.` : `Paste the day's TrackWrestling results and review (team playoff duals are recognized by their seeds; parent-scored duals are confirmed here).`)
      : w.kind === 'seed' ? `${w.n} tournament${w.n === 1 ? '' : 's'} on ${nice(w.date)}: load each bracket (dual tournaments: the team bracket).`
      : `${w.n} tournament${w.n === 1 ? '' : 's'} ending ${nice(w.date)}: load each results CSV and review.`,
  }
}

/** One day's schedule tasks (Kyle 2026-12-04: "see that task list for different days to make sure you created tasks
 *  correctly"): the tasks due that day the schedule makes, made already or not yet (each is made on its own clock:
 *  a Dual Result Import the morning of, Seed Tournaments 4 days ahead), and when each is made. */
export async function plannedTasksForDay(db: Db, g: 'M' | 'F', day: string) {
  const side = g === 'F' ? 'girls' : 'boys'
  // seeds are due the day before their tournaments; results on the tournament's last day (a multi-day one starts earlier)
  const { data: evs, error } = await db.from(`${side}_schedule_events`).select('kind, date_start, date_end')
    .eq('status', 'pushed').gte('date_start', addDays(day, -7)).lte('date_start', addDays(day, 1))
  if (error) return { error: error.message, planned: [] }
  const want = new Map<string, { kind: TaskKind; date: string; n: number }>()
  const bump = (kind: TaskKind, date: string) => { const k = `${kind}:${date}`; const w = want.get(k) ?? { kind, date, n: 0 }; w.n++; want.set(k, w) }
  for (const e of evs ?? []) {
    if ((DUAL_KINDS as readonly string[]).includes(e.kind) && e.date_start === day) bump('dual_import', day)
    if ((SEED_KINDS as readonly string[]).includes(e.kind) && e.date_start === addDays(day, 1)) bump('seed', e.date_start)
    if (e.kind === 'tournament' && (e.date_end ?? e.date_start) === day) bump('results', day)
  }
  const { data: season } = await db.from('seasons').select('id').lte('start_date', day).order('start_date', { ascending: false }).limit(1).maybeSingle()
  if (season && (await playoffDates(g, season.id, db)).includes(day) && !want.has(`dual_import:${day}`)) want.set(`dual_import:${day}`, { kind: 'dual_import', date: day, n: 0 })
  // the 7 Things due today is yesterday's match day's (made with that day's Dual Result Import)
  const prev = addDays(day, -1)
  if (prev >= SEVEN_THINGS_TASKS_FROM && ((evs ?? []).some(e => (DUAL_KINDS as readonly string[]).includes(e.kind) && e.date_start === prev) || (season && (await playoffDates(g, season.id, db)).includes(prev))))
    want.set(`seven_things:${prev}`, { kind: 'seven_things', date: prev, n: 0 })
  const made = (w: { kind: TaskKind; date: string }) => w.kind === 'seed' ? addDays(w.date, -SEED_DAYS_BEFORE) : w.date   // a 7 Things task: made its match day
  return { planned: [...want.entries()].map(([k, w]) => ({ ...taskRow(g, k, w), made_on: made(w) })) }
}
