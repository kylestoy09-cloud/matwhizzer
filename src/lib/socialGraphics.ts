// The drawn-from-data social graphics (Kyle 2026-12-18): a list / table graphic (night schedule, a Daily Report table,
// a tournament's winners or podium) and the Tonight in Jersey map graphic. One look for all of them, drawn in code so
// every size keeps what matters inside Instagram's clear area ("make our graphic work with their format so nothing's
// blocked"): on a story the top 250px and the bottom 70px hold background only.
import map from '@/data/njMap.json'
import { POST_SIZES, type PostSize } from '@/lib/socialDesign'
import type { NightMap } from '@/lib/nightMap'
import type { SocialTemplate } from '@/lib/socialTemplates'

// tpl: one of the social templates as the background (its own bar and badge stand in for the hat + site name foot)
export type Theme = { key: string; label: string; bg: string; text: string; sub: string; accent: string; line: string; band: string; hat: string; kicker?: string; headText?: string; panel?: string; tpl?: SocialTemplate }
/** a social template as a From the site look: its picture behind, its own colors for the type */
export const templateTheme = (t: SocialTemplate): Theme => ({ key: t.key, label: t.label, bg: '#0b1f3f', text: t.colors.name, sub: t.colors.sub, accent: t.colors.rule, kicker: t.colors.kicker, headText: t.colors.num, line: t.colors.line, band: t.colors.name === '#ffffff' ? 'rgba(255,255,255,0.20)' : 'rgba(11,31,63,0.14)', hat: '', panel: t.colors.panel, tpl: t })
export const THEMES: Theme[] = [
  { key: 'navy', label: 'Navy', bg: '#0b1f3f', text: '#ffffff', sub: 'rgba(255,255,255,0.72)', accent: '#d4192a', line: 'rgba(255,255,255,0.16)', band: 'rgba(212,25,42,0.30)', hat: '/mw-headgear-white.png' },
  { key: 'white', label: 'White', bg: '#ffffff', text: '#0b1f3f', sub: 'rgba(11,31,63,0.70)', accent: '#d4192a', line: 'rgba(11,31,63,0.16)', band: 'rgba(140,200,242,0.45)', hat: '/mw-headgear.png' },
  { key: 'crimson', label: 'Crimson', bg: '#a50036', text: '#ffffff', sub: 'rgba(255,255,255,0.78)', accent: '#8cc8f2', line: 'rgba(255,255,255,0.20)', band: 'rgba(11,31,63,0.45)', hat: '/mw-headgear-white.png' },
]
/** Instagram's own buttons cover the top and bottom of a story */
// (bottom: a small buffer only, no taller than the MAT WHIZZER lettering — Kyle 2026-12-18: "too much at the bottom")
// (top: cut to 90 the same day — "the graphics start way too low, they need to be stretched to the top")
export const STORY_SAFE = { top: 90, bottom: 70 }
// strong: bold on a highlight band (in-state on a podium); dim: faded (out of state); head: a section line (a weight)
export type GRow = { cells: string[]; strong?: boolean; dim?: boolean; head?: boolean; group?: string }
export type GTable = { kicker: string; title: string; sub?: string; headers?: string[]; rows: GRow[]; note?: string; dense?: boolean }
export type Fonts = { title: string; body: string }

const imgs = new Map<string, HTMLImageElement>()
export const loadImg = (src: string) => new Promise<HTMLImageElement>((res, rej) => { const got = imgs.get(src); if (got) return res(got); const i = new Image(); i.onload = () => { imgs.set(src, i); res(i) }; i.onerror = rej; i.src = encodeURI(src) })
const NUMERIC = /^[\d.,:%+\-–\s]*$/
const clip = (x: CanvasRenderingContext2D, t: string, max: number) => { if (x.measureText(t).width <= max) return t; let s = t; while (s.length > 1 && x.measureText(s + '…').width > max) s = s.slice(0, -1); return s.trimEnd() + '…' }

/** the frame every graphic shares: background, kicker / title / sub at the top, hat + site name at the bottom.
 *  Returns the open box left for the content. */
async function frame(x: CanvasRenderingContext2D, size: PostSize, th: Theme, f: Fonts, head: { kicker: string; title: string; sub?: string }) {
  const { w: W, h: H } = POST_SIZES[size]
  const top = size === 'story' ? STORY_SAFE.top : 0, bottom = size === 'story' ? STORY_SAFE.bottom : 0
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.fillStyle = th.bg; x.fillRect(0, 0, W, H)
  let L = 70, R = W - 70, y = top + 64, foot = H - bottom - 56
  let hL: number | undefined, hR: number | undefined, bodyTop = 0   // a title range apart from the list's, and where the list may start
  if (th.tpl) {
    // the template's tall copy; the type goes in the template's own open space (clear of its badge and bar)
    try { const im = await loadImg(size === 'square' ? th.tpl.src : th.tpl.src.replace('/social/', `/social/${size}/`)); x.drawImage(im, 0, 0, W, H) } catch { /* the color stays */ }
    const a = th.tpl.area, rk = th.tpl.rank
    L = a.left; R = a.right; y = top + a.top + 10; foot = H - bottom - (1080 - a.bottom) + 44
    // Keeping the title off the Jersey stamp (Kyle 2026-12-18: "the nj stamps is overlapping on titles") and the list
    // up near the top ("the graphics start way too low"): the title sits beside a top-corner stamp, not under it,
    // and the list starts below the stamp at full width.
    if (rk) { hL = rk.titleLeft + (rk.titleLeft > 200 ? 50 : 0); hR = rk.titleRight; y = top + rk.titleTop; L = rk.left; R = rk.right; bodyTop = top + rk.rowsTop - 40 }
    else if (a.top >= 250) {
      const navy = (px: number, py: number) => { const d = x.getImageData(px, py, 1, 1).data; return d[0] < 45 && d[1] < 55 && d[2] < 95 }
      const mid = navy(W / 2, top + 60), left = !mid && navy(60, top + 60), right = !mid && navy(W - 60, top + 60)
      hL = left ? 330 : a.left; hR = right ? W - 330 : a.right; y = top + 56; bodyTop = left || right ? top + 300 : 0
    }
    // a photo's dark panel goes behind the title only as wide as the title (the stamp stays clear), then full width behind the list
    if (th.panel) { const split = Math.max(bodyTop, y + 236) - 14; x.fillStyle = th.panel; x.fillRect((hL ?? L) - 30, y - 26, (hR ?? R) - (hL ?? L) + 60, split - (y - 26)); x.fillRect(L - 30, split, R - L + 60, foot - 32 - split) }
  }
  const bL = L, bR = R
  if (hL !== undefined) L = hL
  if (hR !== undefined) R = hR
  x.textBaseline = 'alphabetic'; x.textAlign = 'left'
  x.fillStyle = th.kicker ?? th.accent; x.font = `700 34px ${f.body}`; x.fillText(head.kicker.toUpperCase().split('').join(' '), L, y + 30); y += 52
  let px = 92; x.font = `700 ${px}px ${f.title}`
  while (px > 46 && x.measureText(head.title).width > R - L) { px -= 2; x.font = `700 ${px}px ${f.title}` }
  x.fillStyle = th.text; x.fillText(clip(x, head.title, R - L), L, y + px * 0.86); y += px + 6
  if (head.sub) { x.fillStyle = th.sub; x.font = `600 34px ${f.body}`; x.fillText(clip(x, head.sub, R - L), L, y + 32); y += 46 }
  x.fillStyle = th.accent; x.fillRect(L, y + 10, R - L, 8); y += 40
  // the foot: hat left, site name right
  const fy = foot
  if (!th.tpl) try { const hat = await loadImg(th.hat); const hh = 64, hw = (hh * hat.width) / hat.height; x.drawImage(hat, bL, fy - hh / 2 - 4, hw, hh) } catch { /* the hat is decoration */ }
  if (!th.tpl) { x.fillStyle = th.text; x.font = `700 38px ${f.title}`; x.textAlign = 'right'; x.fillText('MATWHIZZER.COM', bR, fy + 10); x.textAlign = 'left' }
  return { L: bL, R: bR, top: Math.max(y, bodyTop), bottom: fy - 58, W, H }
}

/** rows that fit one page at a readable size; pages break between groups when rows carry one */
export function paginate(rows: GRow[], size: PostSize, onePerGroup = false, dense = false): GRow[][] {
  // a podium: one weight to a graphic (Kyle 2026-12-18: "entire podium for tournaments should only be one weight")
  if (onePerGroup) { const by: GRow[][] = []; for (const r of rows) { const g = by[by.length - 1]; if (g && g[0].group === r.group) g.push(r); else by.push([r]) } return by.length ? by : [[]] }
  // a full set of weight classes fits one page; a dense list (the night schedule) packs in far more — a night can have
  // 10-15 ranked matches (Kyle 2026-12-18: "needs to be able to handle way more volume that is way too spread out")
  const cap = dense ? (size === 'story' ? 28 : size === 'portrait' ? 22 : 17) : size === 'story' ? 18 : size === 'portrait' ? 16 : 14
  if (rows.length <= cap) return [rows]
  const groups: GRow[][] = []
  for (const r of rows) { const g = groups[groups.length - 1]; if (g && r.group !== undefined && g[0].group === r.group) g.push(r); else groups.push([r]) }
  const pages: GRow[][] = [[]]
  for (const g of groups) {
    let cur = pages[pages.length - 1]
    if (cur.length && cur.length + g.length > cap) { cur = []; pages.push(cur) }
    for (const r of g) { if (cur.length >= cap) { cur = []; pages.push(cur) } cur.push(r) }
  }
  return pages
}

export async function drawTable(c: HTMLCanvasElement, size: PostSize, th: Theme, f: Fonts, t: GTable, page: GRow[], pageNo: number, pages: number) {
  const { w: W, h: H } = POST_SIZES[size]; c.width = W; c.height = H
  const x = c.getContext('2d')!
  const box = await frame(x, size, th, f, { kicker: t.kicker, title: t.title, sub: [t.sub, pages > 1 && !page[0]?.head ? `${pageNo} of ${pages}` : ''].filter(Boolean).join('  ·  ') })
  const n = page.length + (t.headers ? 0.7 : 0) + (t.note ? 0.8 : 0)
  const rowH = Math.min(t.dense ? 60 : 104, Math.max(40, (box.bottom - box.top) / Math.max(n, 1)))   // dense rows stay tight, never stretched to fill
  const cols = Math.max(...page.filter(r => !r.head).map(r => r.cells.length), t.headers?.length ?? 0, 1)
  const numeric = Array.from({ length: cols }, (_, i) => i > 0 && page.filter(r => !r.head).every(r => NUMERIC.test(r.cells[i] ?? '')))
  // the type shrinks until the columns fit; past that the widest column is cut with …
  let px = Math.round(rowH * (t.dense ? 0.62 : 0.56)), widths: number[] = []
  const gap = () => px * 0.7
  const measure = () => { widths = Array.from({ length: cols }, (_, i) => Math.max(...page.filter(r => !r.head).map(r => { x.font = `${r.strong ? 800 : 600} ${px}px ${f.body}`; return x.measureText(r.cells[i] ?? '').width }), (() => { x.font = `700 ${px * 0.62}px ${f.body}`; return t.headers?.[i] ? x.measureText(t.headers[i].toUpperCase()).width : 0 })())); return widths.reduce((a, b) => a + b, 0) + gap() * (cols - 1) }
  while (measure() > box.R - box.L && px > 26) px -= 1
  const over = measure() - (box.R - box.L)
  // still too wide at the smallest type: every text column gives up the same share (one column taking all of it
  // collapsed onto its neighbor — Kyle 2026-12-18: "some overlap on the winner"), and nothing is drawn past its column
  if (over > 0) { const textW = widths.reduce((a, w, i) => a + (numeric[i] ? 0 : w), 0) || 1, k = Math.max(0.2, (textW - over) / textW); widths = widths.map((w, i) => (numeric[i] ? w : w * k)) }
  const spare = box.R - box.L - (widths.reduce((a, b) => a + b, 0) + gap() * (cols - 1))
  const flex = widths.indexOf(Math.max(...widths.filter((_, i) => !numeric[i]), 0)); if (spare > 0 && flex >= 0) widths[flex] += spare
  const xs: number[] = []; widths.reduce((a, w, i) => { xs[i] = a; return a + w + gap() }, box.L)
  let y = box.top
  x.textBaseline = 'middle'
  if (t.headers) { x.font = `700 ${px * 0.62}px ${f.body}`; x.fillStyle = th.sub; t.headers.forEach((h, i) => { x.textAlign = numeric[i] ? 'right' : 'left'; x.fillText(h.toUpperCase(), numeric[i] ? xs[i] + widths[i] : xs[i], y + rowH * 0.35) }); y += rowH * 0.7 }
  for (const r of page) {
    if (r.head) {
      x.globalAlpha = 1; x.fillStyle = th.accent; x.fillRect(box.L, y + rowH * 0.14, box.R - box.L, rowH * 0.72)
      x.fillStyle = th.headText ?? (th.accent === '#8cc8f2' ? '#0b1f3f' : '#ffffff'); x.textAlign = 'left'; x.font = `800 ${px}px ${f.title}`; x.fillText(r.cells[0] ?? '', box.L + px * 0.5, y + rowH / 2 + 2)
    } else {
      if (r.strong) { x.fillStyle = th.band; x.fillRect(box.L - 14, y + 3, box.R - box.L + 28, rowH - 6) }
      x.globalAlpha = r.dim ? 0.38 : 1
      x.font = `${r.strong ? 800 : 600} ${px}px ${f.body}`; x.fillStyle = th.text
      r.cells.forEach((cell, i) => { if (i >= cols) return; x.save(); x.beginPath(); x.rect(xs[i] - 2, y, widths[i] + 4, rowH); x.clip(); x.textAlign = numeric[i] ? 'right' : 'left'; x.fillText(clip(x, cell ?? '', widths[i]), numeric[i] ? xs[i] + widths[i] : xs[i], y + rowH / 2 + 2); x.restore() })
      x.globalAlpha = 1; x.fillStyle = th.line; x.fillRect(box.L, y + rowH - 1, box.R - box.L, 2)
    }
    y += rowH
  }
  if (t.note) { x.textAlign = 'left'; x.fillStyle = th.sub; x.font = `600 ${Math.min(30, px * 0.8)}px ${f.body}`; x.fillText(clip(x, t.note, box.R - box.L), box.L, y + rowH * 0.45) }
}

const MONTHS = ['Jan.', 'Feb.', 'March', 'April', 'May', 'June', 'July', 'Aug.', 'Sept.', 'Oct.', 'Nov.', 'Dec.']
const nth = (d: number) => `${d}${d % 100 >= 11 && d % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][d % 10] ?? 'th'}`
export const dayLabel = (date: string) => { const [, m, d] = date.split('-').map(Number); return `${MONTHS[m - 1]} ${nth(d)}` }
/** the home map's heading rules: Tonight (Today on a weekend), Yesterday, Tomorrow, else the date */
export function nightHeading(date: string, today: string | null) {
  const days = today ? Math.round((Date.parse(`${date}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86400000) : 99
  if (days === 0) return [0, 6].includes(new Date(`${date}T12:00:00Z`).getUTCDay()) ? 'Today in Jersey' : 'Tonight in Jersey'
  return days === -1 ? 'Yesterday in Jersey' : days === 1 ? 'Tomorrow in Jersey' : `${dayLabel(date)} in Jersey`
}
export const timeLabel = (t: string | null) => { const m = /^(\d{1,2}):(\d\d)/.exec(t ?? ''); if (!m) return ''; const h = Number(m[1]); if (h < 7) return ''; return `${((h + 11) % 12) + 1}:${m[2]} ${h < 12 ? 'AM' : 'PM'}` }

/** Tonight in Jersey: Kyle's drawing of the state with a hat at every place there is wrestling, and the picked match-ups beside it */
// One line of the Tonight in Jersey list: a section label, a dual in columns (rank, team, "at", rank, team, time), or
// a tournament / tri / quad by its name. tag: "#5" (State, st true) or "N1 #8" (section only).
export type NightTeam = { tag: string; st: boolean; name: string }
export type NightLine = { head: string } | { a: NightTeam; b: NightTeam; time: string } | { title: string; time: string }
export async function drawNight(c: HTMLCanvasElement, size: PostSize, th: Theme, f: Fonts, night: NightMap, picked: NightLine[]) {
  const { w: W, h: H } = POST_SIZES[size]; c.width = W; c.height = H
  const x = c.getContext('2d')!
  const places = night.points.length + (night.unplaced.length ? 1 : 0)
  const box = await frame(x, size, th, f, { kicker: `${night.gender === 'F' ? 'Girls' : 'Boys'} wrestling  ·  ${new Date(`${night.date}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' })}, ${dayLabel(night.date)}`, title: nightHeading(night.date, night.today ?? null), sub: `${night.total} ${night.total === 1 ? 'event' : 'events'} on the schedule${places > 1 ? `  ·  ${night.points.length} sites` : ''}` })
  // the state on top, the list under it at full width so both team names always fit (Kyle 2026-12-18: the list beside
  // the state "doesn't even show both teams names"); the list takes what its lines need, the state the rest
  const VB = { x: 150, y: 70, w: 570, h: 1075 }
  const mh = box.bottom - box.top, units = picked.reduce((n, l) => n + ('head' in l ? 0.85 : 1), 0)
  const rowH = units ? Math.min(58, (mh * 0.66) / units) : 0, listH = units * rowH
  const mapH = mh - listH - (units ? 18 : 0), k = Math.min(mapH / VB.h, (box.R - box.L) / VB.w), mw = VB.w * k
  const mx = (box.L + box.R - mw) / 2, my = box.top + (mapH - VB.h * k) / 2
  x.save(); x.translate(mx, my); x.scale(k, k); x.translate(-VB.x, -VB.y)
  const HAT = map.hat as { w: number; h: number; blue: string }
  for (const q of map.paths as { d: string; fill: string; rule: string }[]) { x.fillStyle = night.gender === 'F' && q.fill === HAT.blue ? '#db99b0' : q.fill; x.fill(new Path2D(q.d), q.rule as CanvasFillRule) }
  const [one, many] = await Promise.all([loadImg('/images/night-hat.png'), loadImg('/images/night-hat-solid.png')])
  for (const p of [...night.points].sort((a, b) => a.events.length - b.events.length)) {
    const n = p.events.length, w = n > 1 ? 54 : 40, h = (w * HAT.h) / HAT.w
    x.drawImage(n > 1 ? many : one, p.x - w / 2, p.y - h / 2, w, h)
    if (n > 1) { x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.font = `700 ${w * 0.36}px ${f.body}`; x.fillText(String(n), p.x - w * 0.03, p.y + h * 0.27) }
  }
  x.restore()
  if (picked.length) {
    const px = Math.min(36, rowH * 0.62), Wd = box.R - box.L
    const tagW = px * 2.9, timeW = px * 3.3, atW = px * 1.5, half = (Wd - timeW - atW) / 2
    const body = (w: number, k2 = 1) => `${w} ${px * k2}px ${f.body}`
    x.textBaseline = 'middle'
    let y = box.top + mapH + 18
    const team = (t: NightTeam, x0: number, mid: number) => {
      x.textAlign = 'left'
      if (t.tag) { x.font = body(700, t.st ? 1 : 0.74); x.fillStyle = t.st ? (th.kicker ?? th.accent) : th.sub; x.fillText(t.tag, x0, mid) }
      x.font = body(t.st ? 700 : 600); x.fillStyle = th.text; x.fillText(clip(x, t.name, half - tagW - 6), x0 + tagW, mid)
    }
    for (const l of picked) {
      if ('head' in l) {
        const h = rowH * 0.85
        x.textAlign = 'left'; x.font = body(700, 0.72); x.fillStyle = th.kicker ?? th.accent; x.fillText(l.head.toUpperCase(), box.L, y + h * 0.58)
        x.fillStyle = th.accent; x.fillRect(box.L, y + h - 3, Wd, 3)
        y += h; continue
      }
      const mid = y + rowH / 2 + 2
      if ('a' in l) {
        team(l.a, box.L, mid)
        x.textAlign = 'center'; x.font = body(600, 0.74); x.fillStyle = th.sub; x.fillText('at', box.L + half + atW / 2, mid)
        team(l.b, box.L + half + atW, mid)
      } else { x.textAlign = 'left'; x.font = body(700); x.fillStyle = th.text; x.fillText(clip(x, l.title, Wd - timeW - 6), box.L, mid) }
      x.textAlign = 'right'; x.font = body(600, 0.74); x.fillStyle = th.sub; x.fillText(l.time, box.R, mid)
      x.fillStyle = th.line; x.fillRect(box.L, y + rowH - 1, Wd, 1)
      y += rowH
    }
    x.textAlign = 'left'
  }
}

// The match card (Kyle 2026-12-18: "a way to share match cards with predicted lineups … share high ranked matches like
// southern delsea tonight"): one dual, each weight's projected wrestlers either side of the weight, our pick marked,
// and the predicted team score. The lineups and picks are the lineup game's (src/lib/dualPredictions.ts).
export type CardBout = { weight: number; home: string | null; away: string | null; winner: 'home' | 'away' | 'even' | null; kind: string | null; pts: number }
export type Card = { kicker: string; title?: string; away: string; home: string; awayPts: number; homePts: number; bouts: CardBout[] }
const KIND: Record<string, string> = { pin: 'Fall', tech: 'Tech', major: 'Major', dec: 'Dec', ot: 'Dec', forfeit: 'FF' }
export async function drawCard(c: HTMLCanvasElement, size: PostSize, th: Theme, f: Fonts, card: Card) {
  const { w: W, h: H } = POST_SIZES[size]; c.width = W; c.height = H
  const x = c.getContext('2d')!
  const box = await frame(x, size, th, f, { kicker: card.kicker, title: card.title || `${card.away} at ${card.home}`, sub: 'Predicted lineups' })
  const Wd = box.R - box.L, n = card.bouts.length, mh = box.bottom - box.top
  const rowH = Math.min(86, mh / (n + 2.9)), px = Math.min(38, rowH * 0.56), cw = px * 2.7, cx = (box.L + box.R) / 2, tagW = px * 2.4
  const half = (Wd - cw) / 2 - 10
  x.textBaseline = 'middle'
  // the two teams over their columns
  let y = box.top
  x.font = `700 ${px * 1.05}px ${f.title}`; x.fillStyle = th.text
  x.textAlign = 'left'; x.fillText(clip(x, card.away, half), box.L, y + rowH * 0.5)
  x.textAlign = 'right'; x.fillText(clip(x, card.home, half), box.R, y + rowH * 0.5)
  x.fillStyle = th.accent; x.fillRect(box.L, y + rowH - 5, Wd, 4)
  y += rowH
  for (const b of card.bouts) {
    const mid = y + rowH / 2 + 2
    const side = (who: 'away' | 'home') => {
      const name = b[who] ?? '—', won = b.winner === who, lost = b.winner != null && b.winner !== 'even' && !won, left = who === 'away'
      if (won) { x.globalAlpha = 1; x.fillStyle = th.band; x.fillRect(left ? box.L - 12 : cx + cw / 2, y + 3, half + 22, rowH - 6) }
      x.globalAlpha = lost ? 0.5 : 1
      x.font = `${won ? 800 : 600} ${px}px ${f.body}`; x.fillStyle = th.text; x.textAlign = left ? 'left' : 'right'
      x.fillText(clip(x, name, half - (won ? tagW : 0)), left ? box.L : box.R, mid)
      if (won && b.kind) { x.font = `700 ${px * 0.66}px ${f.body}`; x.fillStyle = th.text; x.textAlign = left ? 'right' : 'left'; x.fillText(KIND[b.kind] ?? '', left ? cx - cw / 2 - 12 : cx + cw / 2 + 12, mid) }
      x.globalAlpha = 1
    }
    side('away'); side('home')
    x.fillStyle = th.accent; x.fillRect(cx - cw / 2, y + rowH * 0.14, cw, rowH * 0.72)
    x.fillStyle = th.headText ?? (th.accent === '#8cc8f2' ? '#0b1f3f' : '#ffffff'); x.textAlign = 'center'; x.font = `800 ${px * 0.9}px ${f.body}`; x.fillText(String(b.weight), cx, mid)
    x.fillStyle = th.line; x.fillRect(box.L, y + rowH - 1, Wd, 1)
    y += rowH
  }
  // our pick
  const even = card.awayPts === card.homePts, win = card.awayPts > card.homePts ? card.away : card.home
  const hi = Math.max(card.awayPts, card.homePts), lo = Math.min(card.awayPts, card.homePts)
  y += rowH * 0.3
  x.textAlign = 'center'; x.font = `700 ${px * 0.7}px ${f.body}`; x.fillStyle = th.kicker ?? th.accent; x.fillText('THE WHIZZER PICK', cx, y + rowH * 0.3)
  x.font = `700 ${px * 1.35}px ${f.title}`; x.fillStyle = th.text
  x.fillText(clip(x, even ? `Even, ${hi}–${lo}` : `${win} ${hi}–${lo}`, Wd), cx, y + rowH * 1.05)
  x.textAlign = 'left'
}
