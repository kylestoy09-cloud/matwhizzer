// World stage results (Kyle 2026-11-30): the US reps at the senior Worlds and Olympics, matched to NJSIAA wrestlers.
// Modeled on college (src/lib/ncaa/*). Tables: boys_world_events / _entries / _bouts (20261130_world_results.sql).
//
// Who can match (Kyle: "just match the world list to our data base of njsiaa wrestlers"): anyone on an NJSIAA
// postseason record — a postseason entry (tournament_entries), a history finish (state placer / region champ), or a
// Playoff History entrant — whatever his school is today. Name + timing:
//   name    last name the same (letters); first name the same, a common nickname or an initial (sameFirst)
//   timing  the event year 1–25 years after his high school graduation (the senior level runs long: Bruce
//           Baumgartner, high school 1978, won medals through 1996)
//   weight  the world weight (kg → lb) can't be far under his last high school weight (collegeWeightFits 'light')
// Status: 'auto' = the exact full name, the only NJSIAA wrestler with that name, timing fits; 'review' = any other
// candidate; 'none'. Kyle's call on one rep carries to the same name in every other year still waiting.
import type { SupabaseClient } from '@supabase/supabase-js'
import { matchPool, collegeWeightFits, type PoolWrestler, type Candidate } from '@/lib/ncaa/match'
import { sameFirst } from '@/lib/historyPeople'

export const WORLD_EVENTS = ['Olympics', 'Worlds', 'Non-Olympic Worlds'] as const
export type WorldEvent = typeof WORLD_EVENTS[number]
export const T = { events: 'boys_world_events', entries: 'boys_world_entries', bouts: 'boys_world_bouts' } as const

const letters = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '')
const lastOf = (full: string) => full.trim().split(/\s+/).slice(-1)[0] ?? ''
const firstOf = (full: string) => full.trim().split(/\s+/).slice(0, -1).join(' ')
export const MIN_GAP = 1, MAX_GAP = 25
// a senior World Team spot within 2 years of high school is rare: never automatic (the dry run matched a 1994 Absegami
// state placer to Dave Schultz, 1995 Worlds — the Olympic champion graduated in 1977)
const AUTO_MIN_GAP = 3

/** '1st (Gold)' → 1, '9th' → 9; 'DNP', 'DNC (Boycott)', '' → null */
export function placeOf(finish: string | null | undefined): number | null {
  const m = /^(\d+)(st|nd|rd|th)\b/i.exec((finish ?? '').trim())
  return m ? Number(m[1]) : null
}
/** '74 kg' / '47.6 kg' → pounds (for the weight check) */
const lbsOf = (w: string) => { const kg = Number.parseFloat(w); return Number.isFinite(kg) ? Math.round(kg * 2.2046) : null }

/** The NJSIAA postseason wrestlers (boys) */
export async function worldPool(db: SupabaseClient): Promise<PoolWrestler[]> {
  const all = async (table: string) => {
    const ids = new Set<string>()
    for (let f = 0; ; f += 1000) {
      const { data, error } = await db.from(table).select('wrestler_id').not('wrestler_id', 'is', null).order('id').range(f, f + 999)
      if (error) throw new Error(`${table}: ${error.message}`)
      for (const r of data ?? []) ids.add(r.wrestler_id as string)
      if ((data ?? []).length < 1000) return ids
    }
  }
  // postseason entries are boys or girls by their tournament; the pool below is boys only, so girls ids drop out there
  const [entries, finishes, playoff] = await Promise.all([all('tournament_entries'), all('history_finishes'), all('playoff_history_entrants')])
  const post = new Set([...entries, ...finishes, ...playoff])
  return (await matchPool(db, 'M')).filter(w => post.has(w.id))
}

export function worldIndex(pool: PoolWrestler[]) {
  const byLast = new Map<string, PoolWrestler[]>(), fullCount = new Map<string, number>()
  for (const w of pool) {
    const k = letters(w.last)
    byLast.set(k, [...(byLast.get(k) ?? []), w])
    fullCount.set(letters(w.name), (fullCount.get(letters(w.name)) ?? 0) + 1)
  }
  return { byLast, fullCount }
}

export type WorldMatch = { status: 'auto' | 'review' | 'none'; wrestler_id: string | null; note: string | null; candidates: Candidate[] }

/** One rep (name as printed, event year, weight as printed) against the pool */
export function matchRep(idx: ReturnType<typeof worldIndex>, name: string, year: number, weight: string): WorldMatch {
  const last = letters(lastOf(name)), first = firstOf(name), lbs = lbsOf(weight)
  const cands: (Candidate & { exact: boolean; early: boolean })[] = []
  for (const w of idx.byLast.get(last) ?? []) {
    if (!sameFirst(w.first, first) && letters(w.first) !== letters(first)) continue
    const lo = year - w.gradMax, hi = year - w.gradMin
    if (hi < MIN_GAP || lo > MAX_GAP) continue
    if (collegeWeightFits(w, lbs) === 'light') continue
    const exact = letters(w.first) === letters(first)
    const a = Math.max(lo, MIN_GAP), b = Math.min(hi, MAX_GAP)
    const gap = a === b ? `${a} yrs after HS` : `${a}–${b} yrs after HS`
    const early = lo < AUTO_MIN_GAP
    cands.push({ wrestler_id: w.id, name: w.name, schools: w.schools, hs: w.gradMin === w.gradMax ? `class of ${w.gradMin}` : `class of ${w.gradMin}–${w.gradMax}`, gap, exact, early,
      why: [exact ? 'same name' : 'nickname / initial', early ? 'within 2 years of high school' : null].filter(Boolean).join('; ') })
  }
  if (!cands.length) return { status: 'none', wrestler_id: null, note: null, candidates: [] }
  const strip = ({ exact: _e, early: _y, ...c }: Candidate & { exact: boolean; early: boolean }) => c
  const only = cands.length === 1 ? cands[0] : null
  const unique = only && only.exact && !only.early && (idx.fullCount.get(letters(only.name)) ?? 0) === 1
  return unique
    ? { status: 'auto', wrestler_id: only!.wrestler_id, note: `same name; ${only!.gap}; the only NJSIAA wrestler with this name`, candidates: [strip(only!)] }
    : { status: 'review', wrestler_id: null, note: cands.length > 1 ? `${cands.length} possible NJSIAA wrestlers` : cands[0].why, candidates: cands.map(strip) }
}

export type CsvRep = { year: number; event: WorldEvent; location: string; style: string; weight: string; name: string; finish: string; notes: string }

/** The reps CSV (Year, Event, Location, Style, Weight_Class, Representative, Finish, Notes) */
export function readRepsCsv(text: string): CsvRep[] {
  const cells = (l: string) => { const out: string[] = []; let cur = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === ',' && !q) { out.push(cur); cur = '' } else cur += ch } out.push(cur); return out.map(c => c.trim()) }
  const [head, ...lines] = text.replace(/\r/g, '').split('\n').filter(l => l.trim())
  const h = cells(head)
  const at = (r: string[], k: string) => r[h.indexOf(k)] ?? ''
  return lines.map(cells).map(r => ({ year: Number(at(r, 'Year')), event: at(r, 'Event') as WorldEvent, location: at(r, 'Location'), style: at(r, 'Style'), weight: at(r, 'Weight_Class'),
    name: at(r, 'Representative'), finish: at(r, 'Finish'), notes: at(r, 'Notes') }))
}

/** Save the reps (one event per year + event) and match each. A re-load keeps every decision already made
 *  (confirmed / not_ours) and the bouts. Returns counts. */
export async function saveReps(db: SupabaseClient, reps: CsvRep[], by: string, source: string) {
  const bad = reps.filter(r => !Number.isInteger(r.year) || !(WORLD_EVENTS as readonly string[]).includes(r.event) || !r.name || !r.weight)
  if (bad.length) throw new Error(`${bad.length} rows can't be read, e.g. ${JSON.stringify(bad[0])}`)
  const idx = worldIndex(await worldPool(db))
  const out = { events: 0, entries: 0, auto: 0, review: 0, none: 0, kept: 0 }
  const groups = new Map<string, CsvRep[]>()
  for (const r of reps) groups.set(`${r.style}|${r.event}|${r.year}`, [...(groups.get(`${r.style}|${r.event}|${r.year}`) ?? []), r])
  for (const rs of groups.values()) {
    const r0 = rs[0]
    const { data: ev, error } = await db.from(T.events).upsert({ style: r0.style, event: r0.event, year: r0.year, location: r0.location || null, source, imported_by: by }, { onConflict: 'style,event,year' }).select('id').single()
    if (error || !ev) throw new Error(`event ${r0.year} ${r0.event}: ${error?.message}`)
    out.events++
    const { data: have } = await db.from(T.entries).select('id, weight, name, match_status').eq('event_id', ev.id)
    const decided = new Map((have ?? []).filter(e => ['confirmed', 'not_ours'].includes(e.match_status)).map(e => [`${e.weight}|${e.name}`, e]))
    for (const r of rs) {
      const keep = decided.get(`${r.weight}|${r.name}`)
      const base = { event_id: ev.id, weight: r.weight, name: r.name, finish: r.finish || null, place: placeOf(r.finish), notes: r.notes || null }
      if (keep) { const { error: e } = await db.from(T.entries).update(base).eq('id', keep.id); if (e) throw new Error(e.message); out.kept++; out.entries++; continue }
      const m = matchRep(idx, r.name, r.year, r.weight)
      const { error: e } = await db.from(T.entries).upsert({ ...base, wrestler_id: m.wrestler_id, match_status: m.status, match_note: m.status === 'none' ? null : JSON.stringify({ note: m.note, candidates: m.candidates }) }, { onConflict: 'event_id,weight,name' })
      if (e) throw new Error(`${r.year} ${r.name}: ${e.message}`)
      out.entries++; out[m.status]++
    }
  }
  return out
}

/** Kyle's call on one rep: accept (this is our wrestler), not_ours, or undo (back to review). An accept or not_ours
 *  carries to the same name in every other year still waiting. */
export async function decideRep(db: SupabaseClient, id: number, action: string, wrestlerId: string | null, by: string) {
  const { data: e, error } = await db.from(T.entries).select('id, name, match_status, match_note').eq('id', id).single()
  if (error || !e) throw new Error('rep not found')
  const now = new Date().toISOString()
  if (action === 'undo') {
    const back = e.match_note ? 'review' : 'none'
    const { error: u } = await db.from(T.entries).update({ match_status: back, wrestler_id: null, reviewed_at: null, reviewed_by: null }).eq('id', id)
    if (u) throw new Error(u.message)
    return { changed: 1 }
  }
  if (action !== 'accept' && action !== 'not_ours') throw new Error('action must be accept, not_ours or undo')
  if (action === 'accept' && !wrestlerId) throw new Error('wrestler_id required')
  const set = action === 'accept' ? { match_status: 'confirmed', wrestler_id: wrestlerId, reviewed_at: now, reviewed_by: by } : { match_status: 'not_ours', wrestler_id: null, reviewed_at: now, reviewed_by: by }
  // only the same name's years still waiting: a certain (automatic) match in another era is someone else's to undo
  // (review 2026-11-30: a 1952 "John Smith" not-ours must not wipe a 2010 John Smith's automatic match)
  const { data, error: u } = await db.from(T.entries).update(set).eq('name', e.name).in('match_status', ['review', 'none']).select('id')
  if (u) throw new Error(u.message)
  const { error: u2 } = await db.from(T.entries).update(set).eq('id', id)
  if (u2) throw new Error(u2.message)
  return { changed: new Set([id, ...(data ?? []).map(d => d.id)]).size }
}
