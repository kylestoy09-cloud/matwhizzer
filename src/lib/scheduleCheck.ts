// Schedule Check (Kyle 2026-12-06: "take a look at the schedule doc i just added ... that's track's master list and can
// be used for verification. we need to be able to cross reference against that"). TrackWrestling's dual list (Results →
// a date range: "12/07/2026" then "Waldwick / Midland Park, NJ @ Leonia/Palisades Park, NJ") against the season's
// schedule (the Schedule Import's events): duals, and tri / quad / dual tournament pairings. Read only: it reports, the
// Schedule Import review fixes. Names are matched the way the Schedule Import matches Track's schedules
// (src/lib/trackIntake/scheduleReview.ts makeResolver); an out-of-state "Name, NY" is our "Name (NY)".
import type { createSupabaseAdmin } from '@/lib/supabase/service'
import { loadOurData } from '@/lib/trackIntake/teamReview'
import { makeResolver } from '@/lib/trackIntake/scheduleReview'

type Db = ReturnType<typeof createSupabaseAdmin>
export type TrackDual = { date: string; away: string; home: string }
type Side = { id: number | null; name: string }
export type CheckRow = { date: string; away: Side; home: Side; note?: string | null; ours?: string | null; eventId?: string | null; card?: string | null }
export type ScheduleCheck = {
  from: string; to: string; track: number; matched: number
  trackOnly: CheckRow[]        // on Track's list, not on our schedule
  inGroup: CheckRow[]          // on Track's list; on ours inside a tri / quad / dual tournament whose pairings aren't set
  otherDate: CheckRow[]        // the same two schools on a different date in ours (within the list's dates)
  homeDiff: CheckRow[]         // a dual on both, the home team differs
  notPushed: CheckRow[]        // on ours but held (not pushed)
  oursOnly: CheckRow[]         // pushed duals on ours, not on Track's list (dates the list covers)
  groupNotListed: number       // tri / quad / dual tournament pairings on ours: Track's list is duals only (Kyle 2026-12-06), not compared
  unmatched: { name: string; count: number }[]   // Track names we couldn't match to a school
  trackProblems: CheckRow[]    // Track's own slips: the same dual twice, a school against itself
}

/** the list as copied (or saved) from Track: a date line, then the "Away @ Home" line (or both on one line) */
export function parseTrackDualList(text: string): TrackDual[] {
  const lines = text.replace(/\r/g, '').split('\n').map(l => l.trim())
  const out: TrackDual[] = []
  const iso = (m: RegExpExecArray) => `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`
  for (let i = 0; i < lines.length; i++) {
    const same = /^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(.+ @ .+)$/.exec(lines[i])
    if (same) { const [a, h] = same[4].split(' @ '); out.push({ date: iso(same), away: a.trim(), home: h.trim() }); continue }
    const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(lines[i])
    if (!m) continue
    let j = i + 1
    while (j < lines.length && !lines[j]) j++
    const ev = lines[j] ?? ''
    if (!ev.includes(' @ ')) continue
    const [a, h] = ev.split(' @ ')
    out.push({ date: iso(m), away: a.trim(), home: h.trim() })
  }
  return out
}

/** plain text out of a saved .rtf (TextEdit): control words, groups and escapes removed */
export function rtfToText(rtf: string): string {
  if (!rtf.startsWith('{\\rtf')) return rtf
  return rtf
    .replace(/\\par[d]?\b ?/g, '\n').replace(/\\line\b ?/g, '\n').replace(/\\tab\b ?/g, '\t')
    .replace(/\{\\\*[^{}]*\}/g, '').replace(/\{\\(fonttbl|colortbl|stylesheet|info)[\s\S]*?\}\s*\}?/g, '')
    .replace(/\\'([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\u(-?\d+)\??/g, (_, n) => String.fromCharCode(Number(n) < 0 ? Number(n) + 65536 : Number(n)))
    .replace(/\\[a-z]+-?\d* ?/gi, '').replace(/\\([{}\\])/g, '$1').replace(/[{}]/g, '')
}

export async function checkSchedule(db: Db, g: 'M' | 'F', seasonId: number, duals: TrackDual[]): Promise<ScheduleCheck> {
  const side = g === 'F' ? 'girls' : 'boys'
  const our = await loadOurData(db as never, side as never, seasonId)
  const R = makeResolver(our) as unknown as { resolve: (p: string) => number | null }
  const unmatched = new Map<string, number>()
  // out-of-state schools ("Monsignor Farrell (NY)", NJ preps "Peddie (NJ)"): by name and state, loosely ("William Penn
  // Charter School, PA" is our "William Penn Charter (PA)")
  const loose = (n: string) => n.toLowerCase().replace(/\([a-z]{2}\)/g, ' ').replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(w => w && !['school', 'high', 'hs', 'the', 'h', 's'].includes(w)).join(' ')
  const { data: oosRows } = await db.from('schools').select('id, display_name').eq('is_nj', false)
  const oos = new Map<string, number>()
  for (const s of oosRows ?? []) { const st = /\(([A-Z]{2})\)\s*$/.exec(s.display_name as string)?.[1]; if (st) oos.set(`${st}|${loose(s.display_name as string)}`, s.id as number) }
  const match = (raw: string): Side => {
    const st = /,\s*([A-Z]{2})$/.exec(raw)?.[1] ?? null
    const name = raw.replace(/,\s*[A-Z]{2}$/, '').trim()
    const id = R.resolve(name) ?? (st ? R.resolve(`${name} (${st})`) ?? oos.get(`${st}|${loose(name)}`) ?? null : null)
    if (id == null) unmatched.set(raw, (unmatched.get(raw) ?? 0) + 1)
    return { id, name: st && st !== 'NJ' ? `${name} (${st})` : name }
  }
  const dates = duals.map(d => d.date).sort()
  const from = dates[0] ?? '', to = dates[dates.length - 1] ?? ''
  const empty: ScheduleCheck = { from, to, track: duals.length, matched: 0, trackOnly: [], inGroup: [], otherDate: [], homeDiff: [], notPushed: [], oursOnly: [], groupNotListed: 0, unmatched: [], trackProblems: [] }
  if (!duals.length) return empty

  // ours: every event in the list's dates (and a week either side, to find a dual on another date)
  const pad = (d: string, n: number) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10) }
  const { data: evs } = await db.from(`${side}_schedule_events`).select('id, kind, name, title, date_start, teams, home_school_id, host_school_id, status').eq('season_id', seasonId).gte('date_start', pad(from, -7)).lte('date_start', pad(to, 7))
  const ids = (evs ?? []).map(e => e.id as string)
  const { data: mus } = ids.length ? await db.from(`${side}_schedule_matchups`).select('id, event_id, school_a, school_b, status').in('event_id', ids) : { data: [] }
  const names = new Map<number, string>()
  const { data: sc } = await db.from('schools').select('id, display_name')
  for (const s of sc ?? []) names.set(s.id as number, s.display_name as string)
  const nm = (id: number | null) => (id == null ? '' : names.get(id) ?? String(id))
  const key = (d: string, x: number, y: number) => `${d}|${Math.min(x, y)}|${Math.max(x, y)}`
  type Ours = { date: string; a: number; b: number; status: string; kind: string; home: number | null; eventId: string; card: string; label: string }
  const ours = new Map<string, Ours>()
  for (const e of evs ?? []) {
    const t = (e.teams ?? []) as number[]
    if (e.kind === 'dual' && t.length === 2) ours.set(key(e.date_start, t[0], t[1]), { date: e.date_start, a: t[0], b: t[1], status: e.status, kind: 'dual', home: e.home_school_id, eventId: e.id, card: e.id, label: 'dual' })
  }
  for (const m of mus ?? []) {
    if (m.status === 'didnt_happen') continue
    const e = (evs ?? []).find(x => x.id === m.event_id)
    if (!e || m.school_a == null || m.school_b == null) continue
    ours.set(key(e.date_start, m.school_a, m.school_b), { date: e.date_start, a: m.school_a, b: m.school_b, status: e.status, kind: e.kind, home: e.host_school_id, eventId: e.id, card: m.id, label: e.title ?? e.name ?? e.kind })
  }
  const byPair = new Map<string, Ours[]>()
  for (const o of ours.values()) { const p = `${Math.min(o.a, o.b)}|${Math.max(o.a, o.b)}`; byPair.set(p, [...(byPair.get(p) ?? []), o]) }

  const out = empty
  const seen = new Set<string>()
  for (const d of duals) {
    const away = match(d.away), home = match(d.home)
    const row: CheckRow = { date: d.date, away, home }
    if (away.id == null || home.id == null) continue
    if (away.id === home.id) { out.trackProblems.push({ ...row, note: 'the same school on both sides' }); continue }
    const k = key(d.date, away.id, home.id)
    if (seen.has(k)) { out.trackProblems.push({ ...row, note: 'listed twice' }); continue }
    seen.add(k)
    const o = ours.get(k)
    if (o) {
      if (o.status !== 'pushed') out.notPushed.push({ ...row, ours: o.label, eventId: o.eventId, note: `held (${o.status})` })
      else out.matched++
      if (o.kind === 'dual' && o.home != null && o.home !== home.id) out.homeDiff.push({ ...row, ours: `ours: home ${nm(o.home)}`, eventId: o.eventId, card: o.card })
      continue
    }
    // inside one of our group events that day, its pairings not set
    const grp = (evs ?? []).find(e => e.date_start === d.date && e.kind !== 'dual' && ((e.teams ?? []) as number[]).includes(away.id!) && ((e.teams ?? []) as number[]).includes(home.id!))
    if (grp) { out.inGroup.push({ ...row, ours: grp.title ?? grp.name ?? grp.kind, eventId: grp.id, note: 'pairing not set' }); continue }
    const other = (byPair.get(`${Math.min(away.id, home.id)}|${Math.max(away.id, home.id)}`) ?? []).filter(x => x.date !== d.date)
    if (other.length) { out.otherDate.push({ ...row, ours: other.map(x => x.date).join(', '), eventId: other[0].eventId, card: other[0].card }); continue }
    out.trackOnly.push(row)
  }
  // pushed on ours, on the dates the list covers, not on the list
  for (const [k, o] of ours) {
    if (o.status !== 'pushed' || o.date < from || o.date > to || seen.has(k)) continue
    if (o.kind !== 'dual') { out.groupNotListed++; continue }   // Track's list is duals only
    // the same two schools on the list on another date is already under "other date"
    if (out.otherDate.some(r => r.away.id != null && r.home.id != null && `${Math.min(r.away.id, r.home.id)}|${Math.max(r.away.id, r.home.id)}` === `${Math.min(o.a, o.b)}|${Math.max(o.a, o.b)}`)) continue
    // a dual: its home team; a group pairing: the host when it's in the pairing, else as listed
    const home = o.home === o.a || o.home === o.b ? o.home! : o.b, away = home === o.a ? o.b : o.a
    out.oursOnly.push({ date: o.date, away: { id: away, name: nm(away) }, home: { id: home, name: nm(home) }, ours: o.kind === 'dual' ? 'dual' : o.label, eventId: o.eventId, card: o.card })
  }
  out.unmatched = [...unmatched].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count)
  const byDate = (a: CheckRow, b: CheckRow) => a.date.localeCompare(b.date)
  for (const l of [out.trackOnly, out.inGroup, out.otherDate, out.homeDiff, out.notPushed, out.oursOnly]) l.sort(byDate)
  return out
}
