// FloWrestling bracket PDF → each weight's draw (bracket intake, 2026-11-26). NJSIAA's postseason is on Flo for
// 2026-27. One PDF holds a whole tournament; a weight's first page holds its first round: boxes of `seed Name (CODE)`
// or `BYE`, top to bottom. Rehearsed on 2013–2024 (every championship bout fit the draw): see
// docs/reviews/bracket_source_quirks.md §6 and scripts/bracket_intake/.
import { rows, type PageText, type Piece } from './rows'

// short: printed by last name only (a seed who enters in the second round: see wrestleIn)
export type DrawLine = { seed: number | null; name: string; code: string; short?: boolean } | null   // null = a bye / empty line
export type WeightDraw = {
  page: number            // 1-based page in the PDF (for the zoomed review crop)
  event: string
  weight: number
  pool: string            // '' for a plain bracket; 'Default Pool' / 'Pool A' at pool-play events
  paged: boolean          // the page says "Page 1 of N"
  lines: DrawLine[]
  tops: (number | null)[] // each line's y on its page (for cropping the PDF beside a review item)
  x: number               // the first column's x
  // a wrestle-in bracket (Dover Holiday 2026): the first column prints only the wrestle-in bouts and the top seeds
  // first appear in the second column. The draw is then twice the first column: each block of four lines = a seed who
  // came in at the second round (with a bye beside it) and one first-column pair. Each first-column pair's first line:
  wrestleIn?: number[]
}

/** a weight wrestled as a round robin, not a bracket: its draw's `pool` */
export const RR_POOL = 'Round Robin'

const EMPTY = /^(\d+\s*)?(BYE|Forfeit)$/i   // a bye, or a withdrawn seed's line ("1 Forfeit")
// "1 Killian Coluccio (CBA)"; a long name can push the closing parenthesis off the column, a nickname stays in the
// name: "Michael VanderMeulen (JETW", "Richard John (RJ) Hunnewell ("
const ENTRY = /^(\d+)?\s*(\D.*?)\s*\(([^()]*)\)?$/

export function readFloDraws(pages: PageText[]): WeightDraw[] {
  const found: WeightDraw[] = []
  pages.forEach((pg, n) => {
    const W = pg.width
    const all = rows(pg)
    const topRight = all.filter(p => p.x > W * 0.6 && p.top < 150).map(p => p.text).join(' ')
    const pageNo = /Page (\d+) of (\d+)/.exec(topRight)
    // a weight's first page holds the first round; a 64-man bracket (Ironman 2026) prints it over two pages, the
    // second also headed "Champ. Round 1": its lines carry on from the first page's
    const cont = !!pageNo && pageNo[1] !== '1'
    // a bracket drawn right to left on the weight's LAST page (Ironman 2026 165: pages 1-3 are the wrestlebacks, page 4
    // of 4 has "Champ. Round 1" on the right and the final on the left), printed by last name only
    const mirrorTitle = pageNo ? all.find(p => p.top < 150 && p.x > W * 0.5 && /^Champ\. Round 1$/.test(p.text)) : undefined
    if (mirrorTitle) {
      let weightM: number | null = null
      for (const p of all.filter(q => q.top < 150 && q.x > W * 0.7 && q.top > 40)) { const m = /^(\d{2,3})(?:\s*lbs\b.*)?$/.exec(p.text); if (m) { weightM = Number(m[1]); break } }
      const ents = all.filter(p => p.top > mirrorTitle.top && p.x > W * 0.45 && (EMPTY.test(p.text) || (p.text.includes('(') && /\([^()]*\)?$/.test(p.text))))
      const named = ents.filter(p => !EMPTY.test(p.text))
      if (weightM != null && named.length) {
        const xr = Math.max(...named.map(p => p.x))
        const lines: DrawLine[] = [], tops: (number | null)[] = []
        for (const p of ents) {
          if (Math.abs(p.x - xr) > 12) continue
          if (EMPTY.test(p.text)) { lines.push(null); tops.push(p.top); continue }
          const m = ENTRY.exec(p.text)
          if (m) { const name = m[2].trim(); lines.push({ seed: m[1] ? Number(m[1]) : null, name, code: m[3].trim(), ...(/\s/.test(name) ? {} : { short: true }) }); tops.push(p.top) }
        }
        if (lines.length >= 4 && Number.isInteger(Math.log2(lines.length))) found.push({ page: n + 1, event: '', weight: weightM, pool: '', paged: true, lines, tops, x: xr })
      }
      return
    }
    if (cont && !(pageNo![1] === '2' && all.some(p => p.top < 70 && p.x < W * 0.32 && /^Champ\. Round 1$/.test(p.text)))) return
    // the event and weight: top right (newer PDFs), else the first lines (2013: no page numbers, top left)
    const head = all.filter(p => p.top < 150 && !p.text.includes('Page'))
    // the weight sits top right: x > 0.75W on Flo's own brackets, ~0.74W on a TrackWrestling event shown on Flo
    const right = head.filter(p => p.x > W * 0.7 && p.top > 40).map(p => p.text)
    const pool_ = right.length ? right : head.map(p => p.text)
    let weight: number | null = null
    for (const t of pool_) { const m = /^(\d{2,3})(?:\s*lbs\b.*)?$/.exec(t); if (m) { weight = Number(m[1]); break } }   // "106" or "106 lbs - Pool A"
    if (weight == null) return
    const event = pool_.find(t => /^[A-Z][A-Za-z].*[A-Za-z0-9]$/.test(t) && !t.includes('(')) ?? ''
    const pool = (/lbs\s*-\s*(.+)$/.exec(pool_.join(' '))?.[1] ?? '').split(' Page')[0].trim()
    // A round robin (Harry McLaughlin 2026 113: three wrestlers, columns headed "Round 1" "Round 2" "Round 3", one bout
    // each): not a bracket. Every wrestler printed on the page is in it; the one who sits out the first round only
    // shows from the second, by last name. Its lines are its wrestlers by seed, and its pool is 'Round Robin'.
    if (!pool && !cont && all.filter(p => /^Round \d$/.test(p.text)).length >= 2 && !all.some(p => /^(Champ\. Round \d|Quarterfinal|Semifinal|Cons\. |1st Place|3rd Place)/.test(p.text))) {
      const who = new Map<string, { seed: number | null; name: string; code: string; top: number; x: number }>()
      for (const p of all) {
        if (p.top < 60 || !p.text.includes('(')) continue
        const m = ENTRY.exec(p.text); if (!m || !m[3]) continue
        const name = m[2].trim(), code = m[3].trim(), last = sur(name.split(/\s+/).slice(-1)[0] ?? '')
        const key = m[1] ? `s${m[1]}` : `${code}|${last}`
        const cur = who.get(key)
        if (!cur || (/\s/.test(name) && !/\s/.test(cur.name))) who.set(key, { seed: m[1] ? Number(m[1]) : null, name, code, top: p.top, x: p.x })
      }
      const list = [...who.values()].sort((a, b) => (a.seed ?? 99) - (b.seed ?? 99) || a.name.localeCompare(b.name))
      if (list.length >= 3 && list.length <= 6) {
        found.push({ page: n + 1, event, weight, pool: RR_POOL, paged: !!pageNo, lines: list.map(w => ({ seed: w.seed, name: w.name, code: w.code, ...(/\s/.test(w.name) ? {} : { short: true }) })), tops: list.map(w => w.top), x: Math.min(...list.map(w => w.x)) })
        return
      }
    }
    // the first column: the left-most entry lines (later rounds' boxes sit further right)
    // (a 32-man TrackWrestling-on-Flo bracket starts its first line at ~38, under the round titles)
    const left = rows(pg, { xMax: W * 0.32 }).filter(p => p.top > 20)
    // an entry: "Name (CODE)"; or a seeded name cut off before its code ("2Quinton Richardson-Wright" — TrackWrestling
    // events on Flo cut long lines), never a bout number, result or round title
    const cut = (t: string) => /^\d{1,2}\s?[A-Z][A-Za-z'.-]*\s+[A-Z]/.test(t) && !t.includes('(') && !/\d:\d\d|\d-\d/.test(t)
    const cand = left.filter(p => EMPTY.test(p.text) || (p.text.includes('(') && /\([^()]*\)?$/.test(p.text)) || cut(p.text))
    if (!cand.length) return
    const x0 = Math.min(...cand.map(p => p.x))
    const column = (from: Piece[]) => {
      const lines: DrawLine[] = [], tops: (number | null)[] = []
      for (const p of from) {
        if (Math.abs(p.x - x0) > 25) continue
        if (EMPTY.test(p.text)) { lines.push(null); tops.push(p.top); continue }
        const m = ENTRY.exec(p.text) ?? (cut(p.text) ? /^(\d+)?\s*(\D.*?)()$/.exec(p.text) : null)
        if (m) { lines.push({ seed: m[1] ? Number(m[1]) : null, name: m[2].trim(), code: m[3].trim() }); tops.push(p.top) }
      }
      return { lines, tops }
    }
    let { lines, tops } = column(cand)
    if (cont) {
      const prev = found[found.length - 1]
      if (prev && prev.weight === weight && prev.pool === pool && prev.page === n && !prev.wrestleIn && lines.length === prev.lines.length) { prev.lines.push(...lines); prev.tops.push(...lines.map(() => null)) }
      return
    }
    let x1 = x0
    // a one-page bracket (Ronald Bond 2026: 8 wrestlers, the whole weight on one page): the first round sits in the
    // middle of the page, the wrestlebacks fan out to its left and the later rounds to its right, so the left-most names
    // are a place match, not the draw. The draw is then the column with the most lines: read each column further in on
    // its own (so a long name doesn't run into the next one) and take it when it holds more than the left-most did
    const isEntry = (p: Piece) => EMPTY.test(p.text) || (p.text.includes('(') && /\([^()]*\)?$/.test(p.text)) || cut(p.text)
    const inner = rows(pg, { xMin: x0 + 60, xMax: W * 0.62 }).filter(p => p.top > 20 && isEntry(p) && !EMPTY.test(p.text))
    const starts: number[] = []
    for (const x of inner.map(p => p.x).sort((a, b) => a - b)) if (!starts.length || x - starts[starts.length - 1] > 40) starts.push(x)
    // only when the left-most column is a lone pair (a place match), and only for clean entries: older scanned brackets
    // (Beast of the East) have score text further in that must never be taken for wrestlers
    for (const xc of lines.length === 2 ? starts : []) {
      const col = rows(pg, { xMin: xc - 12, xMax: xc + 125 }).filter(p => p.top > 20 && isEntry(p) && p.x - xc <= 25)
      const got = { lines: [] as DrawLine[], tops: [] as (number | null)[] }
      for (const p of col) {
        if (EMPTY.test(p.text)) { got.lines.push(null); got.tops.push(p.top); continue }
        const m = ENTRY.exec(p.text) ?? (cut(p.text) ? /^(\d+)?\s*(\D.*?)()$/.exec(p.text) : null)
        if (m) { got.lines.push({ seed: m[1] ? Number(m[1]) : null, name: m[2].trim(), code: m[3].trim() }); got.tops.push(p.top) }
      }
      // the draw prints full names (first and last); later rounds print last names only
      const full = got.lines.filter(l => l && /\s/.test(l.name)).length, named = got.lines.filter(Boolean).length
      const clean = got.lines.every(l => !l || (!/\d/.test(l.name) && /^[A-Za-z .'&-]{0,8}$/.test(l.code)))
      if (clean && got.lines.length > lines.length && got.lines.length >= 4 && Number.isInteger(Math.log2(got.lines.length)) && full * 2 > named) { lines = got.lines; tops = got.tops; x1 = xc }
    }
    if (x1 !== x0) { found.push({ page: n + 1, event, weight, pool, paged: !!pageNo, lines, tops, x: x1 }); return }
    // a wrestle-in bracket: the second column read on its own (a long first-column name runs into it otherwise), and
    // the first column again without it
    const second = rows(pg, { xMin: x0 + 125, xMax: W * 0.32 })
    if (isWrestleIn(second, tops)) {
      const first = column(rows(pg, { xMax: x0 + 125 }).filter(p => p.top > 20 && (EMPTY.test(p.text) || (p.text.includes('(') && /\([^()]*\)?$/.test(p.text)) || cut(p.text))))
      const wide = wrestleIn(second, first.lines, first.tops)
      found.push({ page: n + 1, event, weight, pool, paged: !!pageNo, lines: wide.lines, tops: wide.tops, x: x0, wrestleIn: wide.starts })
      return
    }
    found.push({ page: n + 1, event, weight, pool, paged: !!pageNo, lines, tops, x: x0 })
  })
  // pool-play events: a weight's round-robin pool pages have no "Page 1 of N"; its bracket does. Keep the numbered
  // bracket page when a weight has one, else its unnumbered page (2013 has no page numbers at all)
  const best = new Map<number, WeightDraw>()
  for (const d of found) {
    const cur = best.get(d.weight)
    if (!cur || (d.paged && !cur.paged) || (d.paged === cur.paged && d.lines.length > cur.lines.length)) best.set(d.weight, d)
  }
  return [...best.values()].sort((a, b) => a.weight - b.weight)
}

const sur = (t: string) => t.replace(/\([^)]*\)/g, ' ').normalize('NFD').toLowerCase().replace(/[^a-z]/g, '')

const entryLike = (p: Piece) => EMPTY.test(p.text) || (p.text.includes('(') && ENTRY.test(p.text))
/**
 * Is this a wrestle-in bracket? On a plain bracket the second column's names sit between the first column's pairs;
 * here they sit on the same rows as the first column, because the second round has as many boxes as the first: each
 * one = a seed who comes in there against the winner of the wrestle-in bout beside it.
 */
function isWrestleIn(second: Piece[], tops: (number | null)[]): boolean {
  const named = second.filter(p => entryLike(p) && !EMPTY.test(p.text))
  // (a round-robin page also lines its rounds up row for row: its first column isn't 4, 8, 16 … lines — Powerade 2018 180)
  return tops.length >= 4 && Number.isInteger(Math.log2(tops.length)) && named.length >= 2 && named.every(p => tops.some(t => t != null && Math.abs(t - p.top) <= 3))
}

/** the draw of a wrestle-in bracket, at twice the first column: the seeds from the second column put in beside each pair */
function wrestleIn(second: Piece[], lines: DrawLine[], tops: (number | null)[]): { lines: DrawLine[]; tops: (number | null)[]; starts: number[] } {
  const col2 = second.filter(entryLike)
  const at = (top: number | null) => (top == null ? undefined : col2.find(p => Math.abs(p.top - top) <= 3))
  const out: DrawLine[] = [], outTops: (number | null)[] = [], starts: number[] = []
  for (let j = 0; j < lines.length / 2; j++) {
    const pair = [lines[2 * j], lines[2 * j + 1]]
    const q = [at(tops[2 * j]), at(tops[2 * j + 1])].map(p => {
      if (!p || EMPTY.test(p.text)) return null
      const m = ENTRY.exec(p.text)
      return m ? { line: { seed: m[1] ? Number(m[1]) : null, name: m[2].trim(), code: (m[3] ?? '').trim(), short: true } as NonNullable<DrawLine>, top: p.top } : null
    })
    // which of the two is the wrestle-in winner (already on the first column): the same seed and school, or the same
    // last name and school (a long name's code can be cut short in the first column: "(SUM" for SUMM)
    const sameCode = (a: string, b: string) => !!a && !!b && (a.startsWith(b) || b.startsWith(a))
    const mate = (e: (typeof q)[number]) => (e ? pair.findIndex(l => !!l && sameCode(l.code, e.line.code) && ((l.seed != null && l.seed === e.line.seed) || sur(l.name).endsWith(sur(e.line.name)))) : -1)
    const anyone = pair.some(Boolean)
    let slot = mate(q[0]) >= 0 ? 0 : mate(q[1]) >= 0 ? 1 : -1
    if (slot >= 0) {
      const e = q[slot]!, i = mate(e), l = pair[i]!
      if (l.code.length < e.line.code.length) pair[i] = { ...l, code: e.line.code }
      // the same seed and school under another last name, past a bye: the wrestler was replaced after the draw was
      // printed, and the second round has who wrestled (Dover 2026 106: "6 Adam Asmar" → "6 Eustic")
      if (!sur(l.name).endsWith(sur(e.line.name)) && pair.filter(Boolean).length === 1) pair[i] = { ...e.line, code: pair[i]!.code }
    } else if (!q[0] !== !q[1]) slot = q[0] ? 1 : 0                          // one box filled: the pair feeds the empty one
    else if (!q[0] && !q[1]) slot = 1
    else if (anyone) slot = (q[0]!.line.seed ?? 99) > (q[1]!.line.seed ?? 99) ? 0 : 1   // both filled, no match: the worse seed wrestled in
    for (const s of [0, 1]) {
      if (s === slot) { starts.push(out.length); out.push(pair[0], pair[1]); outTops.push(tops[2 * j], tops[2 * j + 1]) }
      else { const e = q[s]; out.push(e ? e.line : null, null); outTops.push(e ? e.top : null, null) }
    }
    if (slot < 0) starts.push(-1)                                            // two seeds, no wrestle-in bout here
  }
  return { lines: out, tops: outTops, starts }
}
