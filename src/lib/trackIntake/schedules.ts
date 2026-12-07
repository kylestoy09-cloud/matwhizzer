// TrackWrestling team schedule pages ("Edit Team → Schedule"), one school after another, saved as RTF or copied as
// text (preseason step 4, Kyle 2026-11-28). Read with rtfToText, each school starts with "<School> Schedule"; each event
// is one row, cells split by tabs:  Date | Event | Time | Level | Live Stream
//   "12/10/2026"  "A.P. Schalick, NJ @ Woodstown, NJ"  "5:00 p.m."  "Varsity"
//   "12/19 - 12/20/2026"  "Beast of the East 2026, DE"  "9:00 a.m."  "Varsity"
// An event Track greys out has no level (blank): often a real varsity event the team hasn't confirmed (Union County
// Conference: blank on Abraham Clark's page, Varsity on Arthur Johnson's).

export type TrackListing = { dateStart: string; dateEnd: string | null; name: string; time: string; level: string; stream: string }
export type TrackSchedule = { team: string; listings: TrackListing[] }

const DATE = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?(?:\s*-\s*(\d{1,2})\/(\d{1,2})\/(\d{4}))?$/
const iso = (y: string | number, m: string, d: string) => `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`

export function parseTrackDate(s: string): { start: string; end: string | null } | null {
  const m = DATE.exec(s.trim())
  if (!m) return null
  const [, m1, d1, y1, m2, d2, y2] = m
  if (y1) return { start: iso(y1, m1, d1), end: m2 ? iso(y2!, m2, d2!) : null }
  if (!m2) return null
  // "12/30 - 01/02/2027": the start is in the year before when its month is later
  const y = Number(y2) - (Number(m1) > Number(m2) ? 1 : 0)
  return { start: iso(y, m1, d1), end: iso(y2!, m2, d2!) }
}

export function readTrackSchedules(text: string): TrackSchedule[] {
  const out: TrackSchedule[] = []
  let cur: TrackSchedule | null = null
  for (const line of text.split(/\r?\n/)) {
    const head = /^\s*(.+?)\s+Schedule\s*$/.exec(line)
    if (head && !line.includes('\t')) { cur = { team: head[1].trim(), listings: [] }; out.push(cur); continue }
    if (!cur) continue
    const c = line.split('\t').map(x => x.trim())
    while (c.length && c[0] === '') c.shift()
    const d = c[0] ? parseTrackDate(c[0]) : null
    if (!d || !c[1]) continue
    cur.listings.push({ dateStart: d.start, dateEnd: d.end, name: c[1].replace(/\s+/g, ' '), time: c[2] ?? '', level: c[3] ?? '', stream: c[4] ?? '' })
  }
  return out.filter(s => s.listings.length)
}

/** the event name without Track's trailing state tag, and the state ("Beast of the East 2026, DE" → DE) */
export function stateOf(name: string): { text: string; state: string | null } {
  const m = /^(.*?),\s*([A-Z]{2})\s*$/.exec(name.trim())
  return m ? { text: m[1].trim(), state: m[2] } : { text: name.trim(), state: null }
}

export type ListingKind = 'dual' | 'multi' | 'tournament' | 'dual_tournament' | 'jamboree' | 'jv'

/** what a line is, from its words alone (schools are read afterwards) */
export function kindOf(l: TrackListing): ListingKind {
  const { text } = stateOf(l.name)
  if (/junior varsity/i.test(l.level) || /\bJV\b|junior varsity/i.test(text)) return 'jv'
  if (/jamboree/i.test(text)) return 'jamboree'
  if (/\bduals\b|\bdual tournament\b|\bdual tourney\b/i.test(text)) return 'dual_tournament'
  if (/\b(quad|tri|tri-meet|triangular|double dual)\b|^tri\b|^quad\b|\bquad@|\btri@/i.test(text)) return 'multi'
  if (/^.+\s@\s.+$/.test(text) && !/\bw\/|\bwith\b|,/.test(text.split(' @ ')[1] ?? '')) return 'dual'
  return 'tournament'
}

/** a tournament's name for grouping and matching: years, ordinals ("13th Annual"), punctuation and case dropped */
export function tournamentKey(name: string): string {
  return stateOf(name).text.toLowerCase()
    .replace(/\b(19|20)\d\d\b/g, ' ').replace(/\b\d+(st|nd|rd|th)\b/g, ' ').replace(/\bannual\b/g, ' ')
    .replace(/\binv\.?(?=\s|$)/g, 'invitational').replace(/\btournament\b|\btourney\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim()
}

// ── TrackWrestling's master dual list (Kyle 2026-12-06) ──────────────────────
// Results for a date range: "12/07/2026" then "Waldwick / Midland Park, NJ @ Leonia/Palisades Park, NJ" (or both on one
// line). Strictly duals, varsity. Read by the Schedule Check (src/lib/scheduleCheck.ts) and, as a source, by the Schedule
// Import: each dual becomes a line on both schools' schedules, written the way their own Track pages write it.
export type TrackDual = { date: string; away: string; home: string }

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

/** the master list as team schedules: each NJ school's duals from the list, as its own Track page would list them
 *  (out-of-state schools have no schedule of ours; their duals stay on the NJ school's schedule). Duplicates dropped. */
export function masterListToSchedules(duals: TrackDual[]): TrackSchedule[] {
  const by = new Map<string, TrackSchedule>()
  const seen = new Set<string>()
  const team = (raw: string) => {
    const st = /,\s*([A-Z]{2})$/.exec(raw)?.[1] ?? 'NJ'
    return st === 'NJ' ? raw.replace(/,\s*NJ$/, '').trim() : null
  }
  for (const d of duals) {
    const line = `${d.away} @ ${d.home}`
    for (const t of [team(d.away), team(d.home)]) {
      if (!t) continue
      const k = `${t}|${d.date}|${line}`
      if (seen.has(k)) continue
      seen.add(k)
      if (!by.has(t)) by.set(t, { team: t, listings: [] })
      by.get(t)!.listings.push({ dateStart: d.date, dateEnd: null, name: line, time: '', level: 'Varsity', stream: '' })
    }
  }
  return [...by.values()]
}

// ── TrackWrestling's group-event list (Kyle 2026-12-06: "Girls Quad-Tri-DualTourn Schedule") ──
// Results for a date range, one event a row: "12/12/2026 ⇥ Cinnaminson Quad, NJ", "12/15/2026 ⇥ Tri @ Hamilton West w/
// Hamilton East-Steinert, NJ". Rows written as a dual ("Away @ Home") belong to the dual list. Placed on the schedule
// server side: each school the name mentions gets the row as a line (src/app/api/admin/schedule-intake 'load').
export type TrackEventRow = { date: string; name: string }

export function parseTrackEventList(text: string): TrackEventRow[] {
  const out: TrackEventRow[] = []
  const lines = text.replace(/\r/g, '').split('\n').map(l => l.trim())
  const iso = (m: RegExpExecArray) => `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`
  for (let i = 0; i < lines.length; i++) {
    const same = /^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(.+)$/.exec(lines[i])
    let date: string | null = null, name = ''
    if (same) { date = iso(same); name = same[4] }
    else {
      const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(lines[i])
      if (!m) continue
      let j = i + 1
      while (j < lines.length && !lines[j]) j++
      date = iso(m); name = lines[j] ?? ''
    }
    name = name.replace(/\s+/g, ' ').trim()
    if (!name || name.includes(' @ ') && !/\b(tri|quad|duals?)\b/i.test(name)) continue   // a dual: the dual list's
    out.push({ date, name })
  }
  return out
}
