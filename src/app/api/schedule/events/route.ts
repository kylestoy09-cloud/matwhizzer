// The master schedule for the site (Kyle 2026-11-30: "build the publish step"): the events Kyle pushed in the Schedule
// Import ({side}_schedule_events, status 'pushed') on one date — duals, tris / quads, tournaments not wrestled yet.
// Kept apart from dual_meets on purpose (every row there is a wrestled dual: records, power points, W-L): the schedule
// page shows these as scheduled and drops a dual once its result is in (same date, same two schools).
// GET ?gender=M|F&date=YYYY-MM-DD → { events }. Kept by the CDN for 5 minutes per date.
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { PUBLIC_CDN_HEADERS } from '@/lib/supabase/public-cached'

export const dynamic = 'force-dynamic'

export type ScheduledSchool = { id: number; display_name: string; logo_url: string | null; header_background: string | null }
export type ScheduledEvent = {
  id: string; kind: 'dual' | 'tri' | 'quad' | 'tournament' | 'dual_tournament' | 'jamboree'; name: string; title: string | null   // a named tri / quad's own name
  date_start: string; date_end: string | null; meet_time: string | null
  home_school_id: number | null; host_school_id: number | null; tournament_id: string | null
  teams: ScheduledSchool[]; other_teams: string[]
}

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams
  const side = p.get('gender') === 'F' ? 'girls' : 'boys'
  const date = p.get('date') ?? ''
  if (!/^\d{4}-\d\d-\d\d$/.test(date)) return NextResponse.json({ error: 'date must be YYYY-MM-DD', events: [] }, { status: 400 })
  const db = createSupabaseAdmin()
  // on this date: starts that day, or a multi-day event running through it
  const { data, error } = await db.from(`${side}_schedule_events`)
    .select('id, kind, name, title, date_start, date_end, meet_time, home_school_id, host_school_id, tournament_id, teams, other_teams')
    .eq('status', 'pushed').lte('date_start', date).or(`date_end.gte.${date},and(date_end.is.null,date_start.eq.${date})`)
    .order('name')
  if (error) return NextResponse.json({ error: error.message, events: [] }, { status: 500 })
  const ids = [...new Set((data ?? []).flatMap(e => (e.teams ?? []) as number[]))]
  const schools = new Map<number, ScheduledSchool>()
  for (let i = 0; i < ids.length; i += 300) {
    const { data: s } = await db.from('schools').select('id, display_name, logo_url, header_background').in('id', ids.slice(i, i + 300))
    for (const r of s ?? []) schools.set(r.id, r as ScheduledSchool)
  }
  const events: ScheduledEvent[] = (data ?? []).map(e => ({ ...e, teams: ((e.teams ?? []) as number[]).map(id => schools.get(id)).filter((x): x is ScheduledSchool => !!x), other_teams: (e.other_teams ?? []) as string[] }) as ScheduledEvent)
  return NextResponse.json({ events }, { headers: PUBLIC_CDN_HEADERS })
}
