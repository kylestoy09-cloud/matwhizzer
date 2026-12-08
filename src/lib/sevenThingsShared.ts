// 7 Things Hub (Kyle 2026-12-07; replaces the Article Hub). docs/migrations/20261207_seven_things_hub.sql
//
// An edition = a title and its tabs. Each tab: 7 text boxes ranked in order, and its Daily Report (rows Kyle checks
// off in that tab's Snap Shot, frozen when he completes the report).
//   From Yesterday (standard): title "From Yesterday"; a tab per section (boys North I / North II / Central / South,
//     girls North / South), each on unless Kyle makes it silent; a State tab, off unless he turns it on; every tab gets
//     its report.
//   Blank: Kyle's title; any State / section / group / district / region / county / conference tabs; each tab's report
//     on or off.
// One draft per side at a time ("using one turns off the other"). Publish → 8 AM Eastern (From Yesterday: the morning
// after the match day; blank: the next 8 AM), or right away once that time has passed. Live = publish_at passed.
// Issue numbers: the Preseason Rankings edition is No. 1; each published edition counts up in the order published.
// This file is safe for the browser (the hub and the page read it); the database parts are in src/lib/sevenThings.ts.
import { addDays, easternDate, TZ } from '@/lib/challenge'

export type Side = 'M' | 'F'
export type Kind = 'from_yesterday' | 'custom'
export const table = (g: Side) => (g === 'F' ? 'girls_seven_things' : 'boys_seven_things')
export const THINGS = 7
export const PUBLISH_HOUR = 8
export const FROM_YESTERDAY = 'From Yesterday'

/** a checked Snap Shot row: its table, the table's column headers, and the row's cells as shown */
export type Pick = { id: string; panel: string; order: number; headers: string[]; cells: string[] }
/** the completed report: each table with its headers and the checked rows, in Snap Shot order */
export type Report = { completed_at: string; tables: { panel: string; headers: string[]; rows: string[][] }[] }
export type Tab = { key: string; label: string; on: boolean; things: string[]; report_on: boolean; picks: Pick[]; report: Report | null }
export type Edition = {
  id: string; season_id: number; kind: Kind; title: string; covers_date: string | null
  status: 'draft' | 'scheduled'; publish_at: string | null; issue: number | null; tabs: Tab[]
  created_at: string; updated_at: string; created_by: string | null; published_by: string | null
}

export type TabOption = { key: string; label: string }
export type TabOptions = { kind: string; label: string; options: TabOption[] }[]

export const blankThings = () => Array.from({ length: THINGS }, () => '')
const newTab = (key: string, label: string, on: boolean, report_on: boolean): Tab => ({ key, label, on, things: blankThings(), report_on, picks: [], report: null })

/** The From Yesterday tabs: State (off), then the sections (on), each with its report */
export const SECTIONS: Record<Side, string[]> = { M: ['North I', 'North II', 'Central', 'South'], F: ['North', 'South'] }   // = WHIZ_SECTIONS
export function fromYesterdayTabs(g: Side): Tab[] {
  return [newTab('state', 'State', false, true), ...SECTIONS[g].map(s => newTab(`section:${s}`, s, true, true))]
}

/** a tab key → its kind and value: 'state', 'section:North I', 'group:3', 'district:District 12', 'region:Region 3',
 *  'county:Camden', 'conference:Olympic' */
export function parseKey(key: string): { kind: string; value: string } {
  const i = key.indexOf(':')
  return i < 0 ? { kind: key, value: '' } : { kind: key.slice(0, i), value: key.slice(i + 1) }
}

/** A wall-clock time in New York as a UTC instant (daylight saving handled): ("2026-12-08", 8) → 13:00Z */
export function easternInstant(dateIso: string, hour: number, minute = 0): Date {
  const guess = new Date(`${dateIso}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00Z`)
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(guess).map(p => [p.type, p.value]))
  const asNy = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute)
  return new Date(guess.getTime() + (guess.getTime() - asNy))
}

/** When Publish sends it out: From Yesterday at 8 AM the day after the match day; blank at the next 8 AM; never in the past */
export function publishTime(kind: Kind, coversDate: string | null, now = new Date()): Date {
  const today = easternDate(now)
  const slot = kind === 'from_yesterday' && coversDate
    ? easternInstant(addDays(coversDate, 1), PUBLISH_HOUR)
    : (() => { const t = easternInstant(today, PUBLISH_HOUR); return t > now ? t : easternInstant(addDays(today, 1), PUBLISH_HOUR) })()
  return slot > now ? slot : now
}

/** "Tuesday, Dec 8 at 8:00 AM" in Eastern time */
export const fmtEastern = (iso: string) => new Date(iso).toLocaleString('en-US', { timeZone: TZ, weekday: 'long', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

// ── the text boxes: bold, underline, strike-through and highlight only ────────────────────────────────────────────────
// The editor's HTML is cleaned to a short list of tags with no attributes (a highlight comes in as a span with a
// background colour and leaves as <mark>), so nothing else can ride into the public page.
const KEEP = new Set(['b', 'strong', 'u', 's', 'strike', 'mark', 'br', 'div', 'p', 'i', 'em'])
export function cleanHtml(html: string): string {
  let s = String(html ?? '').slice(0, 20000)
  s = s.replace(/<(script|style|iframe|object|embed|svg|math|template)[\s\S]*?<\/\1\s*>/gi, '')
  s = s.replace(/<!--[\s\S]*?-->/g, '')
  const stack: string[] = []
  s = s.replace(/<(\/?)([a-zA-Z0-9]+)([^>]*)>/g, (_m, close: string, tagRaw: string, attrs: string) => {
    const tag = tagRaw.toLowerCase()
    if (tag === 'span') {
      // a highlighted span becomes <mark>; any other span is dropped (its text stays)
      if (close) { const t = stack.pop(); return t === 'mark' ? '</mark>' : '' }
      const hl = /background(-color)?\s*:/i.test(attrs)
      stack.push(hl ? 'mark' : '')
      return hl ? '<mark>' : ''
    }
    if (!KEEP.has(tag)) return ''
    const t = tag === 'strong' ? 'b' : tag === 'strike' ? 's' : tag === 'em' ? 'i' : tag
    return tag === 'br' ? '<br>' : `<${close}${t}>`
  })
  return s.replace(/<[^>]*$/, '')   // a cut-off tag at the end
}

/** text with no tags (for "is this box empty?") */
export const plain = (html: string) => String(html ?? '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim()

// ── the reader's view ─────────────────────────────────────────────────────────────────────────────────────────────

export type PublicTab = { key: string; label: string; things: string[]; report: Report | null }
export type PublicEdition = { id: string; title: string; issue: number | null; date: string; publish_at: string | null; live: boolean; tabs: PublicTab[] }

/** What a reader sees: the tabs that are on, their filled boxes in order, and the report when it's on and completed */
export function publicShape(e: Edition, now = new Date()): PublicEdition {
  const at = e.publish_at ?? publishTime(e.kind, e.covers_date, now).toISOString()
  return {
    id: e.id, title: e.title || (e.kind === 'from_yesterday' ? FROM_YESTERDAY : ''), issue: e.issue,
    date: easternDate(new Date(at)), publish_at: e.publish_at, live: e.status === 'scheduled' && !!e.publish_at && new Date(e.publish_at) <= now,
    tabs: e.tabs.filter(t => t.on).map(t => ({ key: t.key, label: t.label, things: t.things.filter(x => plain(x)), report: t.report_on ? t.report : null })),
  }
}

/** The checked rows → the report: each table once (in Snap Shot order) with its headers and its checked rows */
export function buildReport(picks: Pick[], now = new Date()): Report {
  const tables: Report['tables'] = []
  for (const p of [...picks].sort((a, b) => a.order - b.order)) {
    let t = tables.find(x => x.panel === p.panel)
    if (!t) { t = { panel: p.panel, headers: p.headers, rows: [] }; tables.push(t) }
    t.rows.push(p.cells)
  }
  return { completed_at: now.toISOString(), tables }
}
