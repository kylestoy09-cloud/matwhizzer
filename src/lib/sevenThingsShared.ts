// 7 Things Hub (Kyle 2026-12-07; replaces the Article Hub). docs/migrations/20261207_seven_things_hub.sql
//
// An edition = a title and its tabs. Each tab: 7 text boxes ranked in order, and its Daily Report (rows Kyle checks
// off in that tab's Snap Shot, frozen when he completes the report).
//   From Yesterday (standard): title "From Yesterday"; a tab per section (boys North I / North II / Central / South,
//     girls North / South), each on unless Kyle makes it silent; a State tab, off unless he turns it on; every tab gets
//     its report.
//   Blank: Kyle's title; any State / section / group / district / region / county / conference tabs; each tab's report
//     on or off.
// One draft per side at a time ("using one turns off the other"). Publish → live right away (the noon wait was removed
// 2026-12-17). Live = publish_at passed.
// Issue numbers: the Preseason Rankings edition is No. 1; each published edition counts up in the order published.
// This file is safe for the browser (the hub and the page read it); the database parts are in src/lib/sevenThings.ts.
import { easternDate, TZ } from '@/lib/challenge'

export type Side = 'M' | 'F'
export type Kind = 'from_yesterday' | 'custom'
export const table = (g: Side) => (g === 'F' ? 'girls_seven_things' : 'boys_seven_things')
export const THINGS = 7
export const PUBLISH_HOUR = 12   // noon Eastern (Kyle 2026-12-09: "seems like scores aren't done till then"; was 8 AM)
export const FROM_YESTERDAY = 'From Yesterday'
// the author line under the title (Kyle 2026-12-10): "prefill with K. Stoy but let us change it if someone else does it";
// the Preseason Rankings card is always the staff's ("make the rankings always come from - Whizzer Staff")
export const DEFAULT_AUTHOR = 'K. Stoy'
export const RANKINGS_AUTHOR = 'Whizzer Staff'
export const authorOf = (e: { author?: string | null }) => e.author?.trim() || DEFAULT_AUTHOR

/** a checked Snap Shot row: its table, the table's column headers, and the row's cells as shown */
// daily: in the day's Daily Report (unset = yes: lines checked before 2026-12-08); weekly: in that week's This Week's Report
// (Kyle 2026-12-08: "an extra check box on each line … so everything from the daily doesn't make weekly"); date: an
// Upcoming Week line's day (it drops off the public report once the day has passed)
// weekly (Kyle 2026-12-10: "remove the double check marks… if i pick something to go on the daily report, it automatically
// goes to the weekly report"): a Daily Report line is on the week's report unless taken off there (weekly: false); a line
// marked weekly: true before then is on it too. wpos: its place in its table on the week's report when moved by hand.
export type Pick = { id: string; panel: string; order: number; headers: string[]; cells: string[]; daily?: boolean; weekly?: boolean; wpos?: number; date?: string }
export const isDaily = (p: Pick) => p.daily !== false
export const inWeek = (p: Pick) => p.weekly === true || (p.daily !== false && p.weekly !== false)

// the week's tables in order of what each measures (Kyle 2026-12-10: "it should all populate the weekly report based on
// ratings when possible. so fastest pins go in order of time"): the first of these columns a table has decides it
const WEEK_SORT: [string, 1 | -1][] = [['Combined', -1], ['Gap', -1], ['Team WRR', -1], ['Opp WRR', -1], ['Bonus%', -1], ['Count', -1], ['Pct Used', 1], ['Time', 1], ['Rank', 1]]
const cellNum = (c: string) => { const t = String(c ?? '').trim(); const m = /^(\d+):(\d\d)$/.exec(t); if (m) return Number(m[1]) * 60 + Number(m[2]); const n = parseFloat(t.replace(/[%,]/g, '')); return Number.isFinite(n) ? n : null }
export function weekRowOrder(headers: string[], rows: string[][]): number[] {
  const idx = rows.map((_, i) => i)
  const rule = WEEK_SORT.find(([h]) => headers.includes(h))
  if (!rule) return idx   // no measure (Final Bout Victories…): by day
  const col = headers.indexOf(rule[0]), avg = headers.indexOf('Avg Time')
  const v = (i: number, c: number) => cellNum(rows[i][c])
  return idx.sort((a, b) => {
    const x = v(a, col), y = v(b, col)
    if (x !== y) return x === null ? 1 : y === null ? -1 : (x - y) * rule[1]
    if (avg >= 0) { const p = v(a, avg), q = v(b, avg); if (p !== null && q !== null && p !== q) return p - q }   // most pins: quicker on top
    return a - b
  })
}
/** the completed report: each table with its headers and the checked rows, in Snap Shot order */
// refs (the hub's This Week's Report only): each row's edition and line, so a box there can take the line off (Kyle 2026-12-08)
export type Report = { completed_at: string; tables: { panel: string; headers: string[]; rows: string[][]; refs?: { edition: string; pick: string }[] }[] }
// tags: one list per box, the locked #tags (Kyle 2026-12-09; unset on tabs saved before)
// photos: one list per box, the pictures shown under that box's words (Kyle 2026-12-18: "the option to add a picture or
// pictures to the 7 things article"; unset on tabs saved before)
export type Photo = { url: string; caption?: string }
export const MAX_PHOTOS = 6   // per box
export const PHOTO_BUCKET = 'article-photos'
export type Tab = { key: string; label: string; on: boolean; things: string[]; report_on: boolean; picks: Pick[]; report: Report | null; tags?: BoxTag[][]; photos?: Photo[][] }
/** a tab's pictures as saved: one list per box, only pictures in our own article-photos bucket, captions as plain text */
export function cleanPhotos(raw: unknown, boxes: number): Photo[][] {
  const lists = Array.isArray(raw) ? raw : []
  return Array.from({ length: boxes }, (_, i) => (Array.isArray(lists[i]) ? lists[i] : []).slice(0, MAX_PHOTOS).flatMap((p: Partial<Photo>): Photo[] => {
    const url = String(p?.url ?? '')
    if (!new RegExp(`^https://[a-z0-9]+\\.supabase\\.co/storage/v1/object/public/${PHOTO_BUCKET}/[A-Za-z0-9/_.-]+$`).test(url)) return []
    const caption = String(p?.caption ?? '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, 200)
    return [{ url, ...(caption ? { caption } : {}) }]
  }))
}
export type Edition = {
  id: string; season_id: number; kind: Kind; title: string; covers_date: string | null
  status: 'draft' | 'scheduled'; publish_at: string | null; issue: number | null; tabs: Tab[]
  author?: string | null   // the author line (Kyle 2026-12-10); empty = DEFAULT_AUTHOR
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

/** When Publish sends it out: right away, always (Kyle 2026-12-17: "i thought we already eliminated that rule" — the
 *  wait until noon is gone; No. 10 sat behind No. 9 for it) */
export function publishTime(_kind: Kind, _coversDate: string | null, now = new Date()): Date {
  return now
}

/** "Tuesday, Dec 8 at 12:00 PM" in Eastern time */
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
    // a name tag put in from the hub's people list (Kyle 2026-12-10): <mark data-tag="wrestler:<id>"> — who it links to
    // rides on the highlight, so the words inside can be anything ("Prep", a made-up middle name)
    if (tag === 'mark' && !close) { const ref = /data-tag\s*=\s*"([^"]*)"/i.exec(attrs)?.[1]; if (ref && TAG_REF.test(ref)) return `<mark data-tag="${ref}">` }
    // a match card link (Kyle 2026-12-10: "when we do a write up that references a match - link the match card"): <mark data-meet="<dual id>">
    if (tag === 'mark' && !close) { const m = /data-meet\s*=\s*"([^"]*)"/i.exec(attrs)?.[1]; if (m && MEET_ID.test(m)) return `<mark data-meet="${m}">` }
    const t = tag === 'strong' ? 'b' : tag === 'strike' ? 's' : tag === 'em' ? 'i' : tag
    return tag === 'br' ? '<br>' : `<${close}${t}>`
  })
  return s.replace(/<[^>]*$/, '')   // a cut-off tag at the end
}

/** text with no tags (for "is this box empty?") */
export const plain = (html: string) => String(html ?? '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim()

// ── tags (Kyle 2026-12-09) ────────────────────────────────────────────────────────────────────────────────────────────
// In a box Kyle types #Collingswood or #John Smith. Each # (followed by a letter: "#1 seed" is not a tag) gets a card under
// the box that matches it to a school or wrestler, and he locks it with a check. A locked tag is saved with the tab
// (tags[box] = [{ text, kind, id, name }]): text is the words it links. On the site the # goes and those words link to
// the profile; a # he never locked just loses its #. Rows in {boys,girls}_seven_things_tags (rebuilt on save) let a
// profile find the editions that tag it.

export type TagKind = 'wrestler' | 'school'
// rank: the ranking written around the name from the card's buttons (the exact words, so another click can swap them)
// mark: a name tag put in by clicking (a highlight carrying who it links to — see markTags); text is then the words shown
export type BoxTag = { text: string; kind: TagKind; id: string; name: string; rank?: TagRankUse; mark?: true }

// ── name tags put in by clicking (Kyle 2026-12-10) ────────────────────────────────────────────────────────────────────
// "when i click a school or wrestler to add, it gets added with the hashtag and highlight. i can change how the name is
// presented in the highlight … it keeps everything bold for the name since it's all in the highlighted space": the box
// holds <mark data-tag="wrestler:<id>">#Name</mark>. Everything inside the highlight is the name, whatever he types
// there; on the site it is one bold link (the # and the highlight go).
export const TAG_REF = /^(wrestler:[0-9a-f-]{36}|school:\d{1,9})$/i
export const tagRef = (t: { kind: TagKind; id: string }) => `${t.kind}:${t.id}`
const MARK_TAG = /<mark data-tag="(wrestler|school):([^"]+)">([\s\S]*?)<\/mark>/gi
/** the name tags in a box, in order: who, and the words shown (the # off) */
export function markTags(html: string): { kind: TagKind; id: string; text: string }[] {
  return [...String(html ?? '').matchAll(MARK_TAG)].map(m => ({ kind: m[1].toLowerCase() as TagKind, id: m[2], text: boxText(m[3]).replace(/^\s*#/, '').replace(/\s+/g, ' ').trim() }))
}
/** the box without its name tags (for the typed # cards) */
export const withoutMarkTags = (html: string) => String(html ?? '').replace(MARK_TAG, ' ')
/** the tag mark to drop into a box */
export const markTagHtml = (t: { kind: TagKind; id: string }, text: string) =>
  `<mark data-tag="${tagRef(t)}">#${text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</mark>`
export type TagRankUse = { key: string; v: number; before: string; after: string }
export const MAX_TAG_WORDS = 5

/** a box's words as a reader sees them: tags out, line breaks as spaces, entities back to characters */
export function boxText(html: string): string {
  return String(html ?? '').replace(/<(br|\/div|\/p)[^>]*>/gi, ' ').replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
}

const STOP = /[,;:!?()"“”[\]{}<>#]/
const SHORT_DOT = /^[A-Za-z]{1,3}\.$/          // St. Jr. Mt. keep their period
/** each # in a box: the words after it (up to 5), stopping at punctuation, a sentence's end or a possessive */
export function hashSpots(text: string): string[][] {
  const out: string[][] = []
  const re = /#(?=[A-Za-zÀ-ÿ])/g
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    const words: string[] = []
    for (const tok of text.slice(m.index + 1).split(/\s+/)) {
      if (!tok) break
      const cut = tok.search(STOP)
      let w = cut < 0 ? tok : tok.slice(0, cut)
      let stop = cut >= 0
      if (/['’]s$/i.test(w) && w.length > 2) { w = w.slice(0, -2); stop = true }          // Collingswood's
      if (w.endsWith('.') && !SHORT_DOT.test(w)) { w = w.slice(0, -1); stop = true }       // end of a sentence
      if (w) words.push(w)
      if (stop || !w || words.length >= MAX_TAG_WORDS) break
    }
    if (words.length) out.push(words)
  }
  return out
}
export const tagText = (words: string[], n: number) => words.slice(0, Math.max(1, n)).join(' ')

/** the locked tag for a # (its words), skipping tags already used by an earlier # in the box */
export function tagForSpot(words: string[], tags: BoxTag[], used: Set<number>): number {
  return tags.findIndex((t, k) => !used.has(k) && t.text === tagText(words, t.text.split(' ').length))
}

/** the locked tags whose # is still in the box, in the box's order */
export function liveTags(html: string, tags: BoxTag[] | undefined): BoxTag[] {
  const list = tags ?? []
  // name tags first: the box itself says who each links to; the saved tag (if any) keeps its name and ranking words
  const marks = markTags(html).map((m): BoxTag => {
    const saved = list.find(t => t.mark && t.kind === m.kind && t.id === m.id)
    return { ...(saved ?? { name: m.text }), kind: m.kind, id: m.id, text: m.text || saved?.text || '', mark: true }
  })
  if (!list.some(t => !t.mark)) return marks
  // typed tags (#Collingswood): the words after a # in the text (a name tag's own # is inside its highlight, so it's skipped)
  const plainTags = list.filter(t => !t.mark)
  const used = new Set<number>()
  const typed = hashSpots(boxText(String(html ?? '').replace(MARK_TAG, ' '))).flatMap(w => { const k = tagForSpot(w, plainTags, used); if (k < 0) return []; used.add(k); return [plainTags[k]] })
  return [...marks, ...typed]
}

// ── match card links (Kyle 2026-12-10) ─────────────────────────────────────────────────────────────────────────────────
// The hub drops <mark data-meet="<dual id>">match card</mark> in where the cursor is; the words inside can be anything. On
// the site it is a link to the dual's card (/meets/<id>: the result once wrestled, the match card before).
export const MEET_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MARK_MEET = /<mark data-meet="([^"]+)">([\s\S]*?)<\/mark>/gi
export const meetMarkHtml = (id: string, text: string) => `<mark data-meet="${id}">${text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</mark>`

export const tagHref = (t: { kind: TagKind; id: string }, g: Side) => `/${g === 'F' ? 'girls' : 'boys'}/${t.kind === 'wrestler' ? 'wrestler' : 'schools'}/${encodeURIComponent(t.id)}`
const escHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const escRx = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** the box as a reader sees it: each locked tag's #words → a link to the profile; any other #word loses its # */
export function linkTags(html: string, tags: BoxTag[] | undefined, g: Side): string {
  const parts = String(html ?? '').split(/(<[^>]*>)/)
  for (const t of liveTags(html, tags).filter(x => !x.mark)) {
    const pat = new RegExp('#' + escHtml(t.text).split(' ').map(escRx).join('(?:\\s|&nbsp;)+'))
    for (let i = 0; i < parts.length; i++) {
      if (parts[i].startsWith('<') || !pat.test(parts[i])) continue
      parts[i] = parts[i].replace(pat, w => `\u0000${t.kind}\u0001${t.id}\u0002${w.slice(1)}\u0003`)
      break
    }
  }
  return parts.map(p => p.startsWith('<') ? p : p.replace(/#(?=[A-Za-zÀ-ÿ])/g, '')).join('')
    .replace(MARK_MEET, (_m, id: string, inner: string) => MEET_ID.test(id) ? `<a class="meet-link" href="/meets/${id}">${inner.replace(/<\/?mark>/gi, '')}</a>` : inner)
    // a name tag: everything in its highlight is the name — one bold link, no highlight
    .replace(MARK_TAG, (_m, kind: string, id: string, inner: string) => TAG_REF.test(`${kind}:${id}`)
      ? `<a class="tag-link" href="${tagHref({ kind: kind.toLowerCase() as TagKind, id }, g)}"><strong>${inner.replace(/<\/?(b|strong|mark)>/gi, '').replace(/^(\s|&nbsp;)*#/, '')}</strong></a>` : inner)
    .replace(/\u0000(wrestler|school)\u0001([^\u0002]*)\u0002([^\u0003]*)\u0003/g, (_m, kind: TagKind, id: string, w: string) =>
      // a tagged name is bold, automatically (Kyle 2026-12-09: "let's make their names bold too and make that automatic")
      `<a class="tag-link" href="${tagHref({ kind, id }, g)}"><strong>${w}</strong></a>`)
}

/** a saved tab's tags, cleaned: one list per box, only tags whose # is still in that box */
export function cleanTags(raw: unknown, things: string[]): BoxTag[][] {
  const lists = Array.isArray(raw) ? raw : []
  return things.map((html, i) => {
    const list = (Array.isArray(lists[i]) ? lists[i] : []).slice(0, 40).flatMap((t: Partial<BoxTag>): BoxTag[] => {
      const kind = t?.kind === 'school' ? 'school' : t?.kind === 'wrestler' ? 'wrestler' : null
      const id = String(t?.id ?? '')
      const ok = kind === 'school' ? /^\d{1,9}$/.test(id) : /^[0-9a-f-]{36}$/i.test(id)
      const text = String(t?.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 120)
      const r = t?.rank, rank = r && typeof r.key === 'string' && typeof r.before === 'string' && typeof r.after === 'string'
        ? { key: r.key.slice(0, 40), v: Math.max(0, Math.floor(Number(r.v) || 0)), before: r.before.slice(0, 300), after: r.after.slice(0, 300) } : undefined
      return kind && ok && text ? [{ kind, id, text, name: String(t?.name ?? text).slice(0, 120), ...(rank ? { rank } : {}), ...(t?.mark ? { mark: true as const } : {}) }] : []
    })
    return liveTags(html, list)
  })
}

// ── the reader's view ─────────────────────────────────────────────────────────────────────────────────────────────

// photos: the pictures under each shown box, in step with `things` (absent when the tab has none)
export type PublicTab = { key: string; label: string; things: string[]; report: Report | null; photos?: Photo[][] }
// covers: the match day (From Yesterday) / report day; tournaments: that day's Tournament Report is in the edition and has
// results to show (set where the edition is read for a page: src/lib/sevenThingsPublic.ts withTournaments)
export type PublicEdition = { id: string; title: string; issue: number | null; date: string; publish_at: string | null; live: boolean; author?: string; tabs: PublicTab[]; covers?: string | null; tournaments?: boolean }

/** What a reader sees: the tabs that are on, their filled boxes in order, and the report when it's on and completed */
export function publicShape(e: Edition, g: Side, now = new Date()): PublicEdition {
  const at = e.publish_at ?? publishTime(e.kind, e.covers_date, now).toISOString()
  return {
    id: e.id, title: e.title || (e.kind === 'from_yesterday' ? FROM_YESTERDAY : ''), issue: e.issue, covers: e.covers_date,
    date: easternDate(new Date(at)), publish_at: e.publish_at, author: authorOf(e), live: e.status === 'scheduled' && !!e.publish_at && new Date(e.publish_at) <= now,
    // the tab's report: the completed one, else its checked lines as they stand (Kyle 2026-12-08: Preview showed no
    // report for 32 checked lines because Complete Report hadn't been clicked)
    // tagged names (#tags) link to their profiles
    // a box shows when it has words or a picture; its pictures ride beside it
    tabs: e.tabs.filter(t => t.on).map(t => {
      const shown = t.things.map((x, i) => ({ x, i })).filter(({ x, i }) => plain(x) || (t.photos?.[i]?.length ?? 0) > 0)
      const photos = shown.map(({ i }) => t.photos?.[i] ?? [])
      return { key: t.key, label: t.label, things: shown.map(({ x, i }) => (plain(x) ? linkTags(x, t.tags?.[i], g) : '')), report: !t.report_on ? null : t.report ?? (t.picks?.length ? buildReport(t.picks, now) : null), ...(photos.some(l => l.length) ? { photos } : {}) }
    }),
  }
}

/** 1st, 2nd, 3rd, 4th … with the letters small and raised (Kyle 2026-12-08: "standard format in many places"); only in the
 *  text, never inside a tag */
export function ordinals(html: string): string {
  return html.split(/(<[^>]*>)/).map(part => part.startsWith('<') ? part
    : part.replace(/\b(\d+)(st|nd|rd|th)\b/gi, '$1<sup class="ord">$2</sup>')).join('')
}

/** This Week's Report (Kyle 2026-12-08): every line marked "Weekly" on the week's Daily Reports, each table once (in Snap
 *  Shot order) with a Day column first, the days in order. eds: the week's editions (match day + tabs). */
export function weekReport(eds: { id?: string; covers_date: string | null; tabs: Tab[] }[], now = new Date()): Report {
  // the day it happened (Kyle 2026-12-10: "show the date so i can see when they happened")
  const dayLbl = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })
  const seen = new Set<string>()
  const lines: { d: string; p: Pick; ed?: string }[] = []
  for (const e of [...eds].sort((a, b) => String(a.covers_date).localeCompare(String(b.covers_date)))) {
    if (!e.covers_date) continue
    for (const t of e.tabs) for (const p of t.picks ?? []) {
      if (!inWeek(p)) continue
      const k = `${e.covers_date}|${p.id}`
      if (seen.has(k)) continue   // the same line on two tabs (State and a section)
      seen.add(k); lines.push({ d: e.covers_date, p, ed: e.id })
    }
  }
  const tables: (Report['tables'][number] & { order: number; pos: (number | null)[] })[] = []
  for (const { d, p, ed } of lines) {
    const panel = reportTitle(p.panel)
    let t = tables.find(x => x.panel === panel)
    if (!t) { t = { panel, headers: ['Day', ...p.headers], rows: [], order: p.order, pos: [], ...(ed ? { refs: [] } : {}) }; tables.push(t) }
    t.pos.push(typeof p.wpos === 'number' ? p.wpos : null)
    if (ed) t.refs!.push({ edition: ed, pick: p.id })
    t.order = Math.min(t.order, p.order)
    // each cell under its own column name (code review 2026-12-08: a column moved midweek put later rows out of line);
    // a column a later line has is added, blank for the rows before it
    // (a name can repeat — two School columns — so a column is its name and which of that name it is)
    const keyed = (hs: string[]) => { const n = new Map<string, number>(); return hs.map(h => { const k = n.get(h) ?? 0; n.set(h, k + 1); return `${h}#${k}` }) }
    const tk = () => keyed(t!.headers)
    const pk = keyed(p.headers)
    for (let i = 0; i < pk.length; i++) if (!tk().includes(pk[i])) { t.headers.push(p.headers[i]); for (const r of t.rows) r.push('') }
    const at = new Map(pk.map((k, i) => [k, p.cells[i]]))
    t.rows.push(tk().map((k, i) => (i === 0 ? dayLbl(d) : at.get(k) ?? '')))
  }
  // each table in order: lines moved by hand keep their places; the rest by the table's measure
  for (const t of tables) {
    const auto = weekRowOrder(t.headers, t.rows), rankOf = new Map(auto.map((r, i) => [r, i]))
    const order = t.rows.map((_, i) => i).sort((a, b) => {
      const x = t.pos[a], y = t.pos[b]
      if (x !== null && y !== null && x !== y) return x - y
      if ((x === null) !== (y === null)) return x === null ? 1 : -1
      return rankOf.get(a)! - rankOf.get(b)!
    })
    t.rows = order.map(i => t.rows[i]); if (t.refs) t.refs = order.map(i => t.refs![i])
    const n = t.headers.indexOf('#'); if (n >= 0) t.rows.forEach((r, i) => { r[n] = String(i + 1) })   // "#" counts the week's lines
  }
  return { completed_at: now.toISOString(), tables: tables.sort((a, b) => a.order - b.order).map(({ order: _o, pos: _p, ...t }) => t) }
}

/** The checked rows → the report: each table once (in Snap Shot order) with its headers and its checked rows */
/** a Snap Shot box's title as the report shows it: "Top 10 Highest-Rated Matches" → "Highest-Rated Matches" (Kyle 2026-12-08) */
export const reportTitle = (panel: string) => panel.replace(/^Top 10\s+/i, '')

export function buildReport(all: Pick[], now = new Date()): Report {
  const picks = all.filter(isDaily)   // a line marked only "Weekly" isn't in the day's report
  const tables: Report['tables'] = []
  for (const p of [...picks].sort((a, b) => a.order - b.order)) {
    const panel = reportTitle(p.panel)
    let t = tables.find(x => x.panel === panel)
    if (!t) { t = { panel, headers: p.headers, rows: [] }; tables.push(t) }
    t.rows.push(p.cells)
  }
  // Totals: one line per row (the day, the season), the last checked; an older draft could hold a line twice
  for (const t of tables) {
    if (t.panel !== 'Totals') continue
    const last = new Map<string, string[]>()
    for (const r of t.rows) last.set(r[0] === 'Season' ? 'season' : 'day', r)
    t.rows = ['day', 'season'].filter(k => last.has(k)).map(k => last.get(k)!)
    t.headers = picks.filter(p => reportTitle(p.panel) === 'Totals').at(-1)?.headers ?? t.headers   // the newest columns
  }
  // a ranked table (first column Rank): one row per line, by rank (an older draft could hold a moved line twice)
  for (const t of tables) {
    if (t.headers[0] !== 'Rank') continue
    const seen = new Map<string, string[]>()
    for (const r of t.rows) seen.set(r.slice(1).join('|'), r)   // the last one checked wins
    t.rows = [...seen.values()].sort((a, b) => (Number(a[0]) || 999) - (Number(b[0]) || 999))
  }
  return { completed_at: now.toISOString(), tables }
}

// ── ranking intelligence (Kyle 2026-12-09) ─────────────────────────────────────────────────────────────────────────────
// Under a locked tag: a button per ranking it has (a team: State, its group, its section — top 25 on the published
// lists; a wrestler: State and section, and his region only when he is No. 1 there). A click writes the ranking around
// the name in one of several ways ("the 10th ranked team in the South, Collingswood," / "Collingswood – Group 1's No. 1
// team" / "Sean Ferguson, currently the top ranked 126-pounder in Region 8,"); the same button again tries the next way;
// another button swaps it; × takes it out. The words land in the box, so he can still edit them.

// p4p: the pound-for-pound board (Kyle 2026-12-10: "add p4p ranks for wrestler options")
export type TagRank = { scope: 'state' | 'section' | 'group' | 'region' | 'district'; where: string; rank: number; weight?: number; p4p?: boolean }
export const RANK_ORDER: TagRank['scope'][] = ['state', 'group', 'section', 'region', 'district']
const ordinal = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? 'th'}`
const place = (r: TagRank): { inW: string; of: string } => {
  if (r.scope === 'state') return { inW: 'in the state', of: "the state's" }
  if (r.where === 'North' || r.where === 'South') return { inW: `in the ${r.where}`, of: `the ${r.where}'s` }
  if (r.where === 'Central') return { inW: 'in Central Jersey', of: "Central Jersey's" }
  return { inW: `in ${r.where}`, of: `${r.where}'s` }
}
/** the button's short label: "State 10", "Group 1 · 4", "South 10 · 106" */
export const rankLabel = (r: TagRank) => `${r.where}${r.scope === 'state' ? ' ' : ' · '}${r.rank === 1 ? 'No. 1' : ordinal(r.rank)}${r.p4p ? ' P4P' : r.weight ? ` @ ${r.weight}` : ''}`
export const rankKey = (r: TagRank) => `${r.scope}:${r.where}:${r.p4p ? 'p4p' : r.weight ?? ''}`

/** the ways to say it: pos = before the name or after it */
export function rankPhrases(r: TagRank, kind: TagKind): { pos: 'before' | 'after'; text: string }[] {
  const { inW, of } = place(r), n = r.rank, o = ordinal(n), w = r.weight
  if (kind === 'school') return n === 1 ? [
    { pos: 'before', text: `the top ranked team ${inW}` }, { pos: 'after', text: `${of} No. 1 team` },
    { pos: 'before', text: `${of} top ranked team` }, { pos: 'after', text: `currently the top ranked team ${inW}` },
  ] : [
    { pos: 'before', text: `the ${o} ranked team ${inW}` }, { pos: 'after', text: `${of} No. ${n} team` },
    { pos: 'before', text: `${of} ${o} ranked team` }, { pos: 'after', text: `the ${o} ranked team ${inW}` },
  ]
  if (r.p4p) return n === 1 ? [
    { pos: 'after', text: `the top pound-for-pound wrestler ${inW}` }, { pos: 'before', text: `${of} No. 1 pound-for-pound wrestler` },
    { pos: 'after', text: `${of} No. 1 P4P` }, { pos: 'before', text: `the best pound-for-pound wrestler ${inW}` },
  ] : [
    { pos: 'after', text: `the No. ${n} pound-for-pound wrestler ${inW}` }, { pos: 'before', text: `${of} ${o} ranked pound-for-pound wrestler` },
    { pos: 'after', text: `No. ${n} P4P ${inW}` }, { pos: 'before', text: `the ${o} best pound-for-pound wrestler ${inW}` },
  ]
  return n === 1 ? [
    { pos: 'after', text: `currently the top ranked ${w}-pounder ${inW}` }, { pos: 'before', text: `${of} top ranked ${w}-pounder` },
    { pos: 'after', text: `${of} No. 1 at ${w}` }, { pos: 'before', text: `the top ranked ${w}-pounder ${inW}` },
  ] : [
    { pos: 'after', text: `the No. ${n} ${w}-pounder ${inW}` }, { pos: 'before', text: `${of} ${o} ranked ${w}-pounder` },
    { pos: 'after', text: `ranked ${o} at ${w} ${inW}` }, { pos: 'before', text: `the No. ${n} ${w}-pounder ${inW}` },
  ]
}

const namePat = (text: string) => '#' + escHtml(text).split(' ').map(escRx).join('(?:\\s|&nbsp;)+')
/** take the tag's ranking words out of the box (when they are still there as written), then write the new ones (if any)
 *  around its #name: capitalised at the start of a sentence, with a comma after the name unless punctuation follows */
export function applyRank(html: string, tag: BoxTag, next: { key: string; v: number; pos: 'before' | 'after'; text: string } | null): { html: string; rank?: TagRankUse } {
  if (tag.mark) return applyRankMark(html, tag, next)
  const parts = String(html ?? '').split(/(<[^>]*>)/)
  const name = namePat(tag.text)
  if (tag.rank) {
    const old = new RegExp(escRx(escHtml(tag.rank.before)) + '(' + name + ')' + escRx(escHtml(tag.rank.after)))
    for (let i = 0; i < parts.length; i++) {
      if (parts[i].startsWith('<') || !old.test(parts[i])) continue
      parts[i] = parts[i].replace(old, (_m, nm: string) => nm)
      break
    }
  }
  if (!next) return { html: parts.join('') }
  const at = new RegExp(name)
  for (let i = 0; i < parts.length; i++) {
    if (parts[i].startsWith('<')) continue
    const m = at.exec(parts[i])
    if (!m) continue
    const lead = boxText(parts.slice(0, i).join('') + parts[i].slice(0, m.index)).trim()
    const tail = boxText(parts[i].slice(m.index + m[0].length) + parts.slice(i + 1).join('')).trimStart()
    const comma = !!tail && !/^[.,;:!?)\]–—-]/.test(tail) && !/^['’]s\b/.test(tail)
    const start = !lead || /[.!?:]["”')]*$/.test(lead)
    const text = start && next.pos === 'before' ? next.text[0].toUpperCase() + next.text.slice(1) : next.text
    const before = next.pos === 'before' ? `${text}, ` : ''
    const after = next.pos === 'before' ? (comma ? ',' : '') : `, ${text}${comma ? ',' : ''}`
    parts[i] = parts[i].slice(0, m.index) + escHtml(before) + m[0] + escHtml(after) + parts[i].slice(m.index + m[0].length)
    return { html: parts.join(''), rank: { key: next.key, v: next.v, before, after } }
  }
  return { html: parts.join('') }
}

/** applyRank for a name tag: the words go just outside its highlight */
function applyRankMark(html: string, tag: BoxTag, next: { key: string; v: number; pos: 'before' | 'after'; text: string } | null): { html: string; rank?: TagRankUse } {
  const el = `<mark data-tag="${tagRef(tag)}">[\\s\\S]*?<\\/mark>`
  let h = String(html ?? '')
  if (tag.rank) h = h.replace(new RegExp(escRx(escHtml(tag.rank.before)) + '(' + el + ')' + escRx(escHtml(tag.rank.after)), 'i'), (_m, mk: string) => mk)
  if (!next) return { html: h }
  const m = new RegExp(el, 'i').exec(h)
  if (!m) return { html: h }
  const lead = boxText(h.slice(0, m.index)).trim(), tail = boxText(h.slice(m.index + m[0].length)).trimStart()
  const comma = !!tail && !/^[.,;:!?)\]–—-]/.test(tail) && !/^['’]s\b/.test(tail)
  const start = !lead || /[.!?:]["”')]*$/.test(lead)
  const text = start && next.pos === 'before' ? next.text[0].toUpperCase() + next.text.slice(1) : next.text
  const before = next.pos === 'before' ? `${text}, ` : ''
  const after = next.pos === 'before' ? (comma ? ',' : '') : `, ${text}${comma ? ',' : ''}`
  return { html: h.slice(0, m.index) + escHtml(before) + m[0] + escHtml(after) + h.slice(m.index + m[0].length), rank: { key: next.key, v: next.v, before, after } }
}

// ── the day's stats line (Kyle 2026-12-10: "i always include the days stats, so take a look at how i've been describing
// them. sometimes i combine two, sometimes i give %… create the days stats automatically… make it so that i can change
// to a different version"). Each version is one way he has written it (No. 3 – No. 4 editions); % is of all bouts, as he
// gives them. The numbers are the tab's Snap Shot totals for the day.
export type DayTotals = { duals: number; matches: number; forfeits: number; doubleForfeits: number; pins: number; techs: number; majors: number; decisions: number }
const pct = (n: number, of: number) => (of ? `${(Math.round((n / of) * 1000) / 10).toString()}%` : '0%')
const pl = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
/** "the South" / "North I" / "Group 2" / "the state" — how the sentence names the tab */
export function statsWho(label: string): { name: string; Name: string } {
  const l = label.trim()
  if (!l || /^state$/i.test(l)) return { name: 'the state', Name: 'Across the state,' }
  const the = /^(north|south|central)$/i.test(l)
  return { name: the ? `the ${l}` : l, Name: the ? `The ${l}` : l }
}
export const STATS_VERSIONS = 6
export function statsLine(t: DayTotals, label: string, v: number): string {
  const { name, Name } = statsWho(label)
  const M = t.matches, U = t.forfeits + t.doubleForfeits, C = M - U, dist = t.majors + t.decisions, fin = t.pins + t.techs
  const no = (n: number, what: string) => (n ? `${n} ${what}` : `no ${what}`)
  switch (((v % STATS_VERSIONS) + STATS_VERSIONS) % STATS_VERSIONS) {
    case 0: return `${Name === 'Across the state,' ? 'Across the state, there were' : `${Name} had`} ${pl(t.duals, 'dual')} with ${M} total bouts. ${U} bouts were uncontested${t.doubleForfeits ? ` with ${t.doubleForfeits} resulting in no points for either team` : ''}, ${t.pins} pins (${pct(t.pins, M)}), ${pl(t.techs, 'tech')} (${pct(t.techs, M)}) and ${dist} (${pct(dist, M)}) matches went the distance with ${t.majors} being majors.`
    case 1: return `${name[0].toUpperCase()}${name.slice(1)} was in ${pl(t.duals, 'dual')} with ${M} matches. ${U} uncontested (${pct(U, M)}), ${t.pins} pins (${pct(t.pins, M)}), ${pl(t.techs, 'tech')} (${pct(t.techs, M)}), ${pl(t.majors, 'major')} (${pct(t.majors, M)}) and ${pl(t.decisions, 'decision')} (${pct(t.decisions, M)}).`
    case 2: return `${pl(t.duals, 'match', 'matches')} wrestled, ${M} total bouts, ${U} didn't happen, ${t.pins} pins (${pct(t.pins, M)}), ${pl(t.techs, 'tech')} (${pct(t.techs, M)}) and ${dist} (${pct(dist, M)}) bouts went the distance with ${t.majors} securing the additional team point.`
    case 3: return `${pl(t.duals, 'dual')}, with ${M} bouts, ${U} didn't happen, ${fin} (${pct(fin, M)}) were finishes (${t.pins} pins, ${pl(t.techs, 'tech')}) and only ${dist} bouts used the entire clock with ${t.majors} securing team bonus points.`
    case 4: return `${pl(t.duals, 'match', 'matches')} had results posted. We saw ${no(t.doubleForfeits, t.doubleForfeits === 1 ? 'double forfeit' : 'double forfeits')} and ${t.forfeits} (${pct(t.forfeits, M)}) forfeits. Finishes dominated the day as we had ${t.pins} (${pct(t.pins, M)}) pins and ${t.techs} (${pct(t.techs, M)}) techs. ${dist} bouts went the distance with ${pl(t.majors, 'major')} and ${pl(t.decisions, 'decision')}.`
    default: return `The ${pl(t.duals, 'dual')} had the potential for ${M} bouts. ${t.forfeits} were forfeits and ${t.doubleForfeits} were double forfeits, so ${pct(U, M)} of the bouts didn't happen. Of the ${C} contested bouts, only ${dist} went the distance. ${fin} ended in falls or techs, ${pct(fin, C)} of contested bouts ended in a finish.`
  }
}
