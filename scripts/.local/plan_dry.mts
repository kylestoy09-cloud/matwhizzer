import { createClient } from '@supabase/supabase-js'
import { fetchAllRows } from '../../src/lib/fetchAllRows'
import { loadOurData } from '../../src/lib/trackIntake/teamReview'
import { planSchedules } from '../../src/lib/trackIntake/scheduleReview'
import { prevLabel } from '../../src/lib/trackIntake/scheduleReplan'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const side = 'boys', season = { id: 2027, label: '2026-27' }
const { data: li } = await fetchAllRows<any>((f, t) => db.from(`${side}_schedule_listings`).select('*').eq('season_id', season.id).order('id').range(f, t))
const { data: loads } = await fetchAllRows<any>((f, t) => db.from(`${side}_schedule_loads`).select('school_id').eq('season_id', season.id).order('id').range(f, t))
const our = await loadOurData(db as any, side, season.id)
const { data: oosS } = await fetchAllRows<any>((f, t) => db.from('schools').select('id, display_name').eq('is_nj', false).order('id').range(f, t))
const { data: oosA } = await fetchAllRows<any>((f, t) => db.from('school_aliases').select('alias, school_id').eq('alias_type', 'oos').not('school_id', 'is', null).order('id').range(f, t))
const { data: slate } = await db.from('in_season_tournaments').select('id, name, season, start_date').in('season', [season.label, prevLabel(season.label)]).limit(5000)
const by = new Map<number, any>()
for (const l of li) { const s = by.get(l.school_id) ?? { team: '', listings: [] }; s.listings.push({ dateStart: l.date_start, dateEnd: l.date_end, name: l.raw_name, time: l.meet_time ?? '', level: l.level ?? '', stream: l.stream ?? '' }); by.set(l.school_id, s) }
const plan = planSchedules([...by].map(([schoolId, schedule]) => ({ schoolId, schedule })), our, (slate ?? []).map((t: any) => ({ id: t.id, name: t.name, season: t.season, start: t.start_date })), season.label, new Set(loads.map((l: any) => l.school_id)), { schools: oosS.map((s: any) => ({ id: s.id, name: s.display_name })), aliases: oosA.map((a: any) => ({ alias: a.alias, id: a.school_id })) })
const nm = (id: number) => our.schools.get(id)?.name ?? id
const multis = plan.events.filter(e => e.kind === 'tri' || e.kind === 'quad')
const st: Record<string, number> = {}; for (const e of plan.events) st[e.status] = (st[e.status] ?? 0) + 1
console.log('events', plan.events.length, st, '| tri/quad', multis.length, 'ready', multis.filter(e => e.status === 'ready').length, '| ≤1 team', multis.filter(e => e.teams.length <= 1).length, '| titled', multis.filter(e => e.title).length)
for (const e of multis.filter(e => e.title || ['2027-01-09', '2027-01-23', '2027-01-30', '2027-02-05'].includes(e.dateStart) && /quad|tri|double/i.test(e.aliases.join(' '))).slice(0, 30))
  console.log(e.dateStart, e.kind, e.status, '|', e.title ?? '-', '|', e.name, '|', e.teams.map(nm).join(', '), '| others', e.otherTeams.join(', '), '|', e.reason)
