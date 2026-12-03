import { createClient } from '@supabase/supabase-js'
import { fetchAllRows } from '../../src/lib/fetchAllRows'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
for (const side of ['boys', 'girls']) {
  const { data: ev } = await fetchAllRows<any>((f, t) => db.from(`${side}_schedule_events`).select('id, kind, status, teams, other_teams, date_start, name').eq('season_id', 2027).order('id').range(f, t))
  const { data: li } = await fetchAllRows<any>((f, t) => db.from(`${side}_schedule_listings`).select('school_id, date_start, raw_name, event_id').eq('season_id', 2027).order('id').range(f, t))
  const byId = new Map(ev.map(e => [e.id, e]))
  // same date + same written name, on 2+ schools' schedules, but split over 2+ events
  const g = new Map<string, any[]>()
  for (const l of li) { const k = l.date_start + '|' + l.raw_name.replace(/,\s*[A-Z]{2}$/, '').trim().toLowerCase(); (g.get(k) ?? g.set(k, []).get(k)!).push(l) }
  const split = [...g.entries()].filter(([, ls]) => new Set(ls.map(l => l.event_id)).size > 1 && new Set(ls.map(l => l.school_id)).size > 1)
  const multiOne = ev.filter(e => ['tri', 'quad'].includes(e.kind) && (e.teams?.length ?? 0) <= 1)
  const st: Record<string, number> = {}; for (const e of ev) st[e.status] = (st[e.status] ?? 0) + 1
  const kinds = (ids: string[]) => ids.map(i => byId.get(i)?.kind + '/' + byId.get(i)?.status).join(' ')
  console.log(`\n${side}: events ${ev.length}`, st, `| same name+date split across events: ${split.length} | tri/quad with ≤1 of our teams: ${multiOne.length} (${multiOne.filter(e => e.status === 'pushed').length} pushed)`)
  for (const [k, ls] of split.slice(0, 25)) console.log('  ', k, '| schools', new Set(ls.map(l => l.school_id)).size, '| events', kinds([...new Set(ls.map(l => l.event_id))]))
}
