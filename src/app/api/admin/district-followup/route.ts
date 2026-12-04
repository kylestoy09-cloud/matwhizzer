// District Schools follow-up (Kyle 2026-12-04): every school on this season's NJSIAA district list that still has no
// roster or no schedule of its own on TrackWrestling — the ones to search for during the week before the next full
// scan. "Its own" = its Track schedule / roster page loaded with lines ({side}_schedule_loads / _roster_loads); duals
// that only show up on other teams' schedules don't count (they're listed for context). Admin only.
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { getWorkingSeason } from '@/lib/season-context'
import { fetchAllRows } from '@/lib/fetchAllRows'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  if (!(await getAdminUser())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const g: 'M' | 'F' = req.nextUrl.searchParams.get('gender') === 'F' ? 'F' : 'M'
  const side = g === 'F' ? 'girls' : 'boys'
  const db = createSupabaseAdmin()
  const season = await getWorkingSeason(g)
  const sid = season.id
  const [dist, loads, rloads, evs] = await Promise.all([
    fetchAllRows<{ school_id: number; district_id: number }>((f, t) => db.from(`${side}_school_districts`).select('school_id, district_id').eq('season_id', sid).order('school_id').range(f, t)),
    fetchAllRows<{ school_id: number; round: number; lines: number; loaded_at: string }>((f, t) => db.from(`${side}_schedule_loads`).select('school_id, round, lines, loaded_at').eq('season_id', sid).order('id').range(f, t)),
    fetchAllRows<{ school_id: number; round: number; listed: number; loaded_at: string }>((f, t) => db.from(`${side}_roster_loads`).select('school_id, round, listed, loaded_at').eq('season_id', sid).order('id').range(f, t)),
    fetchAllRows<{ teams: number[] | null }>((f, t) => db.from(`${side}_schedule_events`).select('teams').eq('season_id', sid).eq('status', 'pushed').order('id').range(f, t)),
  ])
  const ids = [...new Set(dist.data.map(d => d.school_id))]
  if (!ids.length) return NextResponse.json({ season: season.label, rows: [], districtSchools: 0 })
  const sched = new Map<number, { round: number; lines: number; at: string }>(), rost = new Map<number, { round: number; listed: number; at: string }>()
  for (const l of loads.data) { const p = sched.get(l.school_id); if (!p || l.round >= p.round) sched.set(l.school_id, { round: l.round, lines: l.lines, at: l.loaded_at }) }
  for (const l of rloads.data) { const p = rost.get(l.school_id); if (!p || l.round >= p.round) rost.set(l.school_id, { round: l.round, listed: l.listed, at: l.loaded_at }) }
  const onOthers = new Map<number, number>()
  for (const e of evs.data) for (const t of e.teams ?? []) onOthers.set(t, (onOthers.get(t) ?? 0) + 1)
  const [{ data: sch }, { data: dn }, { data: al }] = await Promise.all([
    db.from('schools').select('id, display_name, is_nj').in('id', ids),
    db.from('districts').select('id, name').in('id', [...new Set(dist.data.map(d => d.district_id))]),
    db.from('school_aliases').select('school_id, alias').eq('alias_type', 'track_name').in('school_id', ids),
  ])
  const nm = new Map((sch ?? []).map(s => [s.id as number, s.display_name as string]))
  const dname = new Map((dn ?? []).map(d => [d.id as number, d.name as string]))
  const track = new Map<number, string[]>()
  for (const a of al ?? []) track.set(a.school_id, [...(track.get(a.school_id) ?? []), a.alias])
  const rows = dist.data.map(d => {
    const s = sched.get(d.school_id), r = rost.get(d.school_id)
    const noSchedule = !s || !s.lines, noRoster = !r || !r.listed
    return { schoolId: d.school_id, name: nm.get(d.school_id) ?? `school ${d.school_id}`, district: dname.get(d.district_id) ?? null, districtNum: Number((dname.get(d.district_id) ?? '').match(/\d+/)?.[0] ?? 999),
      trackNames: track.get(d.school_id) ?? [], noSchedule, noRoster, schedule: s ?? null, roster: r ?? null, onOthers: onOthers.get(d.school_id) ?? 0 }
  }).filter(r => r.noSchedule || r.noRoster).sort((a, b) => a.districtNum - b.districtNum || a.name.localeCompare(b.name))
  return NextResponse.json({ season: season.label, districtSchools: ids.length, rows })
}
