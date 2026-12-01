// World stage results, admin (boys / Men's Freestyle; Kyle 2026-11-30). Modeled on /api/admin/college.
// GET ?view=events     each event (year + Olympics / Worlds / Non-Olympic Worlds) with rep and match counts
// GET ?view=review     reps waiting for Kyle, with their candidates
// GET ?view=matched    reps matched to our wrestlers (automatic or confirmed)
// POST  { action: 'import', csv, file }   load a reps CSV (Year, Event, Location, Style, Weight_Class, Representative,
//                                         Finish, Notes); a re-load keeps decisions and bouts
// PATCH { id, action: 'accept', wrestler_id } / { id, action: 'not_ours' } / { id, action: 'undo' }
//       { event_id, action: 'event_reviewed', reviewed }   (only with nobody left waiting)
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { T, readRepsCsv, saveReps, decideRep } from '@/lib/world/world'

export const dynamic = 'force-dynamic'
export const maxDuration = 120
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })
const SETUP = 'Run docs/migrations/20261130_world_results.sql in the Supabase SQL editor first.'
type Db = ReturnType<typeof createSupabaseAdmin>

async function all<T>(q: (from: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = []
  for (let f = 0; ; f += 1000) { const { data, error } = await q(f); if (error) throw new Error(error.message); const d = (data ?? []) as T[]; out.push(...d); if (d.length < 1000) break }
  return out
}
async function wrestlerLabels(db: Db, ids: string[]) {
  const out = new Map<string, string>()
  for (let i = 0; i < ids.length; i += 300) {
    const { data } = await db.from('wrestlers').select('id, first_name, last_name').in('id', ids.slice(i, i + 300))
    for (const w of data ?? []) out.set(w.id, `${w.first_name} ${w.last_name}`)
  }
  return out
}
const parseNote = (n: unknown) => { try { return n ? JSON.parse(String(n)) as { note?: string; candidates?: unknown[] } : {} } catch { return { note: String(n) } } }

export async function GET(req: NextRequest) {
  if (!(await getAdminUser())) return bad('Forbidden', 403)
  const db = createSupabaseAdmin()
  const view = req.nextUrl.searchParams.get('view') ?? 'events'
  try {
    const { data: events, error } = await db.from(T.events).select('*').order('year', { ascending: false }).order('event')
    if (error) return bad(/does not exist|schema cache/.test(error.message) ? SETUP : error.message, 500)
    const evById = new Map((events ?? []).map(e => [e.id as number, e]))
    if (view === 'events') {
      const rows = await all<{ event_id: number; match_status: string; place: number | null }>(f => db.from(T.entries).select('event_id, match_status, place').order('id').range(f, f + 999))
      const bouts = await all<{ entry_id: number }>(f => db.from(T.bouts).select('entry_id').order('id').range(f, f + 999))
      const entryEvent = new Map((await all<{ id: number; event_id: number }>(f => db.from(T.entries).select('id, event_id').order('id').range(f, f + 999))).map(r => [r.id, r.event_id]))
      const boutCount = new Map<number, number>()
      for (const b of bouts) { const ev = entryEvent.get(b.entry_id); if (ev) boutCount.set(ev, (boutCount.get(ev) ?? 0) + 1) }
      return NextResponse.json({ events: (events ?? []).map(e => {
        const mine = rows.filter(r => r.event_id === e.id), n = (s: string) => mine.filter(r => r.match_status === s).length
        return { id: e.id, event: e.event, style: e.style, year: e.year, location: e.location, source: e.source, imported_at: e.imported_at, reviewed_at: e.reviewed_at, reviewed_by: e.reviewed_by,
          reps: mine.length, medals: mine.filter(r => r.place != null && r.place <= 3).length, bouts: boutCount.get(e.id) ?? 0, auto: n('auto'), confirmed: n('confirmed'), review: n('review'), not_ours: n('not_ours') }
      }) })
    }
    const statuses = view === 'review' ? ['review'] : ['auto', 'confirmed']
    const rows = await all<Record<string, unknown>>(f => db.from(T.entries).select('id, event_id, weight, name, finish, place, wrestler_id, match_status, match_note, reviewed_by')
      .in('match_status', statuses).order('id').range(f, f + 999))
    const names = await wrestlerLabels(db, [...new Set(rows.map(r => r.wrestler_id as string).filter(Boolean))])
    return NextResponse.json({ rows: rows.map(r => {
      const ev = evById.get(r.event_id as number), p = parseNote(r.match_note)
      return { ...r, name: String(r.name), event: ev?.event, year: ev?.year as number, location: ev?.location ?? null, wrestler: r.wrestler_id ? names.get(r.wrestler_id as string) ?? null : null, note: p.note ?? null, candidates: p.candidates ?? [] }
    }).sort((a, b) => String(a.name).localeCompare(String(b.name)) || a.year - b.year) })
  } catch (e) {
    return bad(e instanceof Error ? e.message : String(e), 500)
  }
}

export async function POST(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return bad('Forbidden', 403)
  const b = await req.json().catch(() => ({}))
  if (b.action !== 'import' || typeof b.csv !== 'string') return bad('action import and csv required')
  try {
    const reps = readRepsCsv(b.csv)
    if (!reps.length) return bad('No rows in that file')
    return NextResponse.json({ ok: true, ...(await saveReps(createSupabaseAdmin(), reps, user.email ?? '', String(b.file ?? 'upload'))) })
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e)
    return bad(/does not exist|schema cache/.test(m) ? SETUP : m, 500)
  }
}

export async function PATCH(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return bad('Forbidden', 403)
  const b = await req.json().catch(() => ({}))
  const db = createSupabaseAdmin()
  if (b.action === 'event_reviewed') {
    const eid = Number(b.event_id)
    if (!Number.isInteger(eid)) return bad('event_id required')
    if (b.reviewed) {
      const { count } = await db.from(T.entries).select('id', { count: 'exact', head: true }).eq('event_id', eid).eq('match_status', 'review')
      if (count) return bad(`${count} rep${count > 1 ? 's are' : ' is'} still waiting for review`)
    }
    const { error } = await db.from(T.events).update(b.reviewed ? { reviewed_at: new Date().toISOString(), reviewed_by: user.email ?? '' } : { reviewed_at: null, reviewed_by: null }).eq('id', eid)
    if (error) return bad(error.message, 500)
    return NextResponse.json({ ok: true })
  }
  const id = Number(b.id)
  if (!Number.isInteger(id)) return bad('id required')
  try {
    return NextResponse.json({ ok: true, ...(await decideRep(db, id, String(b.action), typeof b.wrestler_id === 'string' ? b.wrestler_id : null, user.email ?? '')) })
  } catch (e) {
    return bad(e instanceof Error ? e.message : String(e))
  }
}
