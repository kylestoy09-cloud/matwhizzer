// Schoolless wrestlers (Kyle 2026-12-07; table docs/migrations/20261207_schoolless_wrestlers.sql). A returning rated
// wrestler (not graduated, in state) on no confirmed Track roster this season — though their last school loaded one —
// and not transferred is counted on that school's team for now: "put everyone else on their team for now", reviewed on
// the Roster Grade Import tool's Schoolless Wrestlers tab ("we'll check back in january how big the list is"). One who
// turns up (a Track roster, a transfer) is resolved; Kyle can hold one silently (not counted) — one at a time or the
// January bulk. Read by src/lib/rolledRoster.ts (seasonRosters) and the school page roster.
import type { createSupabaseAdmin } from '@/lib/supabase/service'
import { fetchAllRows } from '@/lib/fetchAllRows'

type Db = ReturnType<typeof createSupabaseAdmin>
export type SchoollessStatus = 'counted' | 'silent' | 'resolved'
const label = (id: number) => `${id - 1}-${String(id).slice(2)}`

/** held silently right now (Kyle 2026-12-07: Mason Chambers "silently at gloucester catholic until he shows up in
 *  matches"): silent rows for the season, minus anyone with a bout this season — a match brings him back by himself */
export async function silentNow(db: Db, seasonId: number, ids?: string[]): Promise<Set<string>> {
  const out = new Set<string>()
  let q = db.from('schoolless_wrestlers').select('wrestler_id').eq('season_id', seasonId).eq('status', 'silent')
  if (ids) q = q.in('wrestler_id', ids)
  const { data, error } = await q.limit(5000)
  if (error || !data?.length) return out
  const sil = data.map(r => r.wrestler_id as string)
  const wrestled = new Set<string>()
  for (let i = 0; i < sil.length; i += 300) { const { data: l } = await db.from('wrestler_match_score_log').select('wrestler_id').eq('season', label(seasonId)).in('wrestler_id', sil.slice(i, i + 300)); for (const r of l ?? []) wrestled.add(r.wrestler_id as string) }
  for (const id of sil) if (!wrestled.has(id)) out.add(id)
  return out
}

/** the counted ones, by school (empty before the migration) */
export async function countedSchoolless(db: Db, g: 'M' | 'F', seasonId: number, schoolIds: number[] | null): Promise<Map<number, { wrestlerId: string; weight: number | null }[]>> {
  const out = new Map<number, { wrestlerId: string; weight: number | null }[]>()
  let q = db.from('schoolless_wrestlers').select('school_id, wrestler_id, last_weight').eq('gender', g).eq('season_id', seasonId).eq('status', 'counted')
  if (schoolIds) q = q.in('school_id', schoolIds)
  const { data, error } = await q.limit(5000)
  if (error || !data?.length) return out
  // not counted where she has turned up since (a confirmed roster anywhere, a transfer) — even before a Refresh list
  const side = g === 'F' ? 'girls' : 'boys', ids = data.map(r => r.wrestler_id as string), elsewhere = new Set<string>()
  for (let i = 0; i < ids.length; i += 300) {
    const [{ data: ros }, { data: tr }] = await Promise.all([
      db.from(`${side}_season_rosters`).select('wrestler_id').eq('season_id', seasonId).eq('status', 'confirmed').in('wrestler_id', ids.slice(i, i + 300)),
      db.from(`${side}_transfers`).select('wrestler_id').eq('season_id', seasonId).in('wrestler_id', ids.slice(i, i + 300)),
    ])
    for (const r of [...(ros ?? []), ...(tr ?? [])]) elsewhere.add(r.wrestler_id as string)
  }
  for (const r of data) if (!elsewhere.has(r.wrestler_id)) out.set(r.school_id, [...(out.get(r.school_id) ?? []), { wrestlerId: r.wrestler_id, weight: r.last_weight }])
  return out
}

/** find them: new ones counted, ones who turned up resolved; a status Kyle set is kept */
export async function refreshSchoolless(db: Db, g: 'M' | 'F', seasonId: number): Promise<{ added: number; resolved: number; error?: string }> {
  const side = g === 'F' ? 'girls' : 'boys'
  const [{ data: last, error: e1 }, { data: ros, error: e2 }, { data: tr, error: e3 }, { data: have, error }] = await Promise.all([
    fetchAllRows<{ wrestler_id: string; school_id: number | null; hammer_score: number; weight_class: string | null }>((f, t) => db.from('wrestler_hammer_scores').select('wrestler_id, school_id, hammer_score, weight_class').eq('season', label(seasonId - 1)).eq('gender', g).order('wrestler_id').range(f, t)),
    fetchAllRows<{ school_id: number; wrestler_id: string | null }>((f, t) => db.from(`${side}_season_rosters`).select('school_id, wrestler_id').eq('season_id', seasonId).eq('status', 'confirmed').order('id').range(f, t)),
    db.from(`${side}_transfers`).select('wrestler_id, to_school_id').eq('season_id', seasonId),
    db.from('schoolless_wrestlers').select('wrestler_id, status').eq('gender', g).eq('season_id', seasonId),
  ])
  if (error) return { added: 0, resolved: 0, error: /schoolless_wrestlers/.test(error.message) ? 'Run docs/migrations/20261207_schoolless_wrestlers.sql first' : error.message }
  // a failed read would add wrestlers who are on a roster or transferred: stop instead
  const readErr = e1 ?? e2 ?? e3
  if (readErr) return { added: 0, resolved: 0, error: `Couldn’t read the rosters: ${readErr.message}` }
  const onRoster = new Map<string, number>(); for (const r of ros) if (r.wrestler_id) onRoster.set(r.wrestler_id, r.school_id)
  const withRoster = new Set(ros.map(r => r.school_id))
  const moved = new Map((tr ?? []).map(t => [t.wrestler_id as string, t.to_school_id as number | null]))
  const ids = last.map(r => r.wrestler_id)
  const people = new Map<string, { graduation_year: number | null; is_oos: boolean | null }>()
  for (let i = 0; i < ids.length; i += 300) { const { data } = await db.from('wrestlers').select('id, graduation_year, is_oos').in('id', ids.slice(i, i + 300)); for (const w of data ?? []) people.set(w.id, w) }
  const known = new Map((have ?? []).map(h => [h.wrestler_id as string, h.status as SchoollessStatus]))
  const now = new Date().toISOString()
  const fresh: Record<string, unknown>[] = []
  for (const r of last) {
    const p = people.get(r.wrestler_id)
    if (!p || p.is_oos || r.school_id == null || (p.graduation_year != null && p.graduation_year <= seasonId - 1)) continue
    if (onRoster.has(r.wrestler_id) || moved.has(r.wrestler_id) || !withRoster.has(r.school_id) || known.has(r.wrestler_id)) continue
    fresh.push({ gender: g, season_id: seasonId, wrestler_id: r.wrestler_id, school_id: r.school_id, last_weight: Number(r.weight_class) || null, last_wrr: Number(r.hammer_score) || 0, status: 'counted', created_at: now })
  }
  for (let i = 0; i < fresh.length; i += 500) { const { error: e } = await db.from('schoolless_wrestlers').insert(fresh.slice(i, i + 500)); if (e) return { added: 0, resolved: 0, error: e.message } }
  // turned up: on a Track roster, or a transfer
  let resolved = 0
  for (const [id, st] of known) {
    if (st === 'resolved') continue
    const at = onRoster.get(id) ?? moved.get(id)
    if (at === undefined) continue
    const { data: s } = at != null ? await db.from('schools').select('display_name').eq('id', at).maybeSingle() : { data: null }
    const { error: e } = await db.from('schoolless_wrestlers').update({ status: 'resolved', note: `${onRoster.has(id) ? 'on the Track roster of' : 'transferred to'} ${s?.display_name ?? 'another school'}`, decided_by: 'refresh', decided_at: now }).eq('gender', g).eq('season_id', seasonId).eq('wrestler_id', id)
    if (!e) resolved++
  }
  return { added: fresh.length, resolved }
}

/** the review list: each one, with what's happened since (a match this season, where) */
export async function listSchoolless(db: Db, g: 'M' | 'F', seasonId: number) {
  const { data, error } = await db.from('schoolless_wrestlers').select('*').eq('gender', g).eq('season_id', seasonId).order('last_wrr', { ascending: false })
  if (error) return { rows: [], migrationPending: /schoolless_wrestlers/.test(error.message) }
  const ids = (data ?? []).map(r => r.wrestler_id as string)
  const people = new Map<string, { first_name: string; last_name: string; graduation_year: number | null }>()
  const matches = new Map<string, number>()
  for (let i = 0; i < ids.length; i += 300) {
    const chunk = ids.slice(i, i + 300)
    const [{ data: ws }, { data: log }] = await Promise.all([
      db.from('wrestlers').select('id, first_name, last_name, graduation_year').in('id', chunk),
      db.from('wrestler_match_score_log').select('wrestler_id').eq('season', label(seasonId)).in('wrestler_id', chunk),
    ])
    for (const w of ws ?? []) people.set(w.id, w)
    for (const l of log ?? []) matches.set(l.wrestler_id, (matches.get(l.wrestler_id) ?? 0) + 1)
  }
  const schools = new Map(((await db.from('schools').select('id, display_name').in('id', [...new Set((data ?? []).map(r => r.school_id as number))])).data ?? []).map(s => [s.id as number, s.display_name as string]))
  return {
    migrationPending: false,
    rows: (data ?? []).map(r => {
      const p = people.get(r.wrestler_id)
      return { wrestlerId: r.wrestler_id as string, name: p ? `${p.first_name} ${p.last_name}` : '—', classOf: p?.graduation_year ?? null, school: schools.get(r.school_id) ?? '—', schoolId: r.school_id as number, weight: r.last_weight as number | null, wrr: Number(r.last_wrr) || 0, status: r.status as SchoollessStatus, note: r.note as string | null, matches: matches.get(r.wrestler_id) ?? 0 }
    }),
  }
}
