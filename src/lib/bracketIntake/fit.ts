// Does every bout fit the draw? (bracket intake, 2026-11-26). With the blank bracket loaded first, each result is
// placed by its two wrestlers' lines: on the championship side two lines meet at exactly one round, so a bout fits
// when its wrestlers' lines meet at the round it says (or at any round when the label is blank). Consolation bouts:
// both wrestlers must be on the draw. Anything that doesn't fit is returned for review — never placed by guessing.
import { RR_POOL, type WeightDraw } from './flo'
import { isPlaceholder, roundKind, type ResultRow, type RoundKind } from './results'

export type Placed = { row: ResultRow; side: 'champ' | 'cons' | 'rr'; lines: [number, number]; round: RoundKind }
// kind: what tripped the check (the review page explains each and offers its fixes)
export type FlagKind = 'bad-size' | 'not-on-bracket' | 'unknown-round' | 'wrong-round' | 'off-path' | 'rematch'
export type Flag = { row: ResultRow; kind: FlagKind; reason: string; lines?: [number | null, number | null] }
export type WeightFit = { weight: number; placed: Placed[]; flags: Flag[]; skipped: number }

/** is `short` the last word(s) of `full`? ("Franco" of "Kendall Franco"; "Santamaria Barbosa" of "Gabriel Santamaria Barbosa") */
export function shortFor(short: string, full: string): boolean {
  const w = (x: string) => x.replace(/`/g, "'").normalize('NFD').toLowerCase().split(/\s+/).map(t => t.replace(/[^a-z]/g, '')).filter(Boolean)
  const a = w(short), b = w(full)
  return a.length > 0 && a.length < b.length && a.every((t, i) => t === b[b.length - a.length + i])
}
export const norm = (s: string) => s.replace(/`/g, "'").replace(/\([^)]*\)/g, ' ').normalize('NFD').toLowerCase().replace(/[^a-z]/g, '')

function oneApart(a: string, b: string): boolean {
  if (a.length < b.length) [a, b] = [b, a]
  let i = 0; while (i < b.length && a[i] === b[i]) i++
  return a.length === b.length ? a.slice(i + 1) === b.slice(i + 1) : a.slice(i + 1) === b.slice(i)
}

/** codeToSchool: Kyle's Flo code → school name list (before the season); until then the code is matched by its
 *  letters against the CSV's team name — only needed when two wrestlers share a name at one weight */
export function fitWeight(draw: WeightDraw, results: ResultRow[], codeToSchool?: Map<string, string>): WeightFit {
  const size = draw.lines.length, D = Math.log2(size)
  const placed: Placed[] = [], flags: Flag[] = []
  let skipped = 0
  const rr = draw.pool === RR_POOL
  if (!rr && !Number.isInteger(D)) return { weight: draw.weight, placed, flags: results.map(row => ({ row, kind: 'bad-size' as const, reason: `The bracket read as ${size} lines (should be 8, 16, 32 or 64) — reload this weight.` })), skipped }
  const byName = new Map<string, number[]>()
  draw.lines.forEach((l, i) => { if (l) { const k = norm(l.name); byName.set(k, [...(byName.get(k) ?? []), i]) } })
  const lineOf = (name: string, team: string): number | null => {
    let hit = byName.get(norm(name)) ?? []
    // a line printed by last name only (a seed who enters in the second round): the file's name ends with it, whole words
    if (!hit.length) hit = draw.lines.flatMap((l, i) => (l && shortFor(l.name, name) ? [i] : []))
    // a long name the page cut off (no school code after it: "Jason Javier Moreno Angele"): the file's name starts with it
    if (!hit.length) hit = draw.lines.flatMap((l, i) => (l && !l.code && norm(l.name).length >= 12 && norm(name).startsWith(norm(l.name)) ? [i] : []))
    // one letter apart, the first name the same (the bracket prints "Elijah Catanon", the results "Elijah Castanon":
    // Ironman 2026), when only one line fits
    if (!hit.length) {
      const n = norm(name), first = norm(name.trim().split(/\s+/)[0] ?? '')
      if (n.length >= 7) hit = draw.lines.flatMap((l, i) => { if (!l) return []; const k = norm(l.name); return Math.abs(k.length - n.length) <= 1 && first.length >= 2 && k.startsWith(first) && oneApart(k, n) ? [i] : [] })
      if (hit.length !== 1) hit = []
    }
    if (hit.length === 1) return hit[0]
    if (hit.length > 1) {
      // two wrestlers with this name at this weight: the school code decides
      const t = norm(team), initials = (team.match(/[A-Za-z]+/g) ?? []).map(w => w[0]).join('').toLowerCase()
      const fit = hit.filter(i => {
        const code = draw.lines[i]!.code, school = codeToSchool?.get(code.toUpperCase())
        if (school) return norm(school) === t
        const c = code.toLowerCase()
        return c.slice(0, 2) === initials.slice(0, 2) || c.slice(0, 2) === t.slice(0, 2) || initials.startsWith(c.slice(0, 3))
      })
      return fit.length === 1 ? fit[0] : null
    }
    return null
  }
  // a round robin: no path to fit, every bout between two of its wrestlers is one of its bouts
  if (rr) {
    for (const row of results) {
      if (/^bye$/i.test(row.winType) || !row.loser.trim() || isPlaceholder(row.winner) || isPlaceholder(row.loser)) { skipped++; continue }
      const a = lineOf(row.winner, row.winnerTeam), c = lineOf(row.loser, row.loserTeam)
      if (a == null || c == null) { flags.push({ row, kind: 'not-on-bracket', reason: `${a == null ? row.winner : row.loser} isn't in the ${draw.weight} round robin.`, lines: [a, c] }); continue }
      placed.push({ row, side: 'rr', lines: [a, c], round: 'BLANK' })
    }
    return { weight: draw.weight, placed, flags, skipped }
  }
  // every real bout, with its wrestlers' lines
  const bouts: { row: ResultRow; a: number; c: number; kind: RoundKind }[] = []
  for (const row of results) {
    // a bye, or a placeholder opponent (Forfeit Forfeit …), isn't a bout
    if (/^bye$/i.test(row.winType) || !row.loser.trim() || ((isPlaceholder(row.winner) || isPlaceholder(row.loser)) && (lineOf(row.winner, row.winnerTeam) == null || lineOf(row.loser, row.loserTeam) == null))) { skipped++; continue }
    const a = lineOf(row.winner, row.winnerTeam), c = lineOf(row.loser, row.loserTeam), kind = roundKind(row.round)
    if (a == null || c == null) { flags.push({ row, kind: 'not-on-bracket', reason: `${a == null ? row.winner : row.loser} isn't on the ${draw.weight} bracket.`, lines: [a, c] }); continue }
    if (kind === 'UNKNOWN') { flags.push({ row, kind: 'unknown-round', reason: `Round "${row.round}" isn't a round name the importer knows.`, lines: [a, c] }); continue }
    bouts.push({ row, a, c, kind })
  }
  // the championship side by its path: in each block, the bout between the two wrestlers who advanced into it (a bye
  // advances the lone wrestler); its winner advances. Round names only break ties (a rematch in the wrestlebacks)
  const meet = (a: number, c: number) => 31 - Math.clz32(a ^ c)                  // the championship column where two lines meet
  const champRow = new Set<ResultRow>()
  const used = new Set<number>()
  // memoized: a block's advancer is worked out once (a tie-break below looks at the neighbouring block's)
  const memo = new Map<string, number | null | undefined>(), busy = new Set<string>(), rematch = new Set<ResultRow>()
  const advance = (lvl: number, block: number): number | null | undefined => {     // undefined = not decided yet
    const key = `${lvl}:${block}`
    if (memo.has(key)) return memo.get(key)
    if (busy.has(key)) return undefined
    busy.add(key)
    const r = decide(lvl, block)
    busy.delete(key); memo.set(key, r)
    return r
  }
  const decide = (lvl: number, block: number): number | null | undefined => {
    const sides = lvl === 0 ? [2 * block, 2 * block + 1].map(i => (draw.lines[i] ? i : null)) : [advance(lvl - 1, 2 * block), advance(lvl - 1, 2 * block + 1)]
    const [x, y] = sides
    if (x === undefined || y === undefined) return undefined
    if (x == null || y == null) return x ?? y                                    // a bye
    const cand = bouts.map((b, i) => [b, i] as const).filter(([b, i]) => !used.has(i) && ((b.a === x && b.c === y) || (b.a === y && b.c === x)))
    if (!cand.length) return undefined                                         // not wrestled (yet)
    // two meetings (the championship bout and a wrestleback rematch: Region 7 2024 has four, all quarterfinals): a
    // single championship label decides; with no labels, the championship bout is the one whose winner then
    // wrestles the neighbouring block's advancer in the next championship round
    const champLabeled = cand.filter(([b2]) => b2.kind !== 'CONS' && b2.kind !== 'BLANK')
    let pick: (typeof cand)[number] | undefined = champLabeled.length === 1 ? champLabeled[0] : undefined
    if (!pick && cand.length > 1 && lvl < D - 1 && new Set(cand.map(([b2]) => b2.a)).size > 1) {
      const s = advance(lvl, block ^ 1)
      if (s != null) pick = cand.filter(([b2]) => b2.kind !== 'CONS').find(([b2]) => bouts.some(o => (o.a === b2.a && o.c === s) || (o.a === s && o.c === b2.a)))
    }
    // still two with nothing to tell them apart (same winner both times, no labels): which result belongs to the
    // championship bout is a guess, so neither is saved until the completed bracket settles it
    const open = cand.filter(([b2]) => b2.kind !== 'CONS')
    // the same winner and the same result both times (Region 7 2024 144: DEC 5-0 twice): either way it's the same data
    const alike = open.length > 1 && open.every(([b2]) => b2.a === open[0][0].a && b2.row.winType === open[0][0].row.winType && b2.row.result === open[0][0].row.result)
    if (!pick && open.length > 1 && !alike) for (const [b2] of open) if (!rematch.has(b2.row)) {
      rematch.add(b2.row)
      flags.push({ row: b2.row, kind: 'rematch', reason: `${b2.row.winner} and ${b2.row.loser} wrestled each other ${open.length} times and the file doesn't say which was the championship bout.`, lines: [b2.a, b2.c] })
    }
    const [b, i] = pick ?? cand.find(([b2]) => b2.kind !== 'CONS') ?? cand[0]
    used.add(i); champRow.add(b.row)
    return b.a
  }
  advance(D - 1, 0)
  const COL: Partial<Record<RoundKind, number>> = { F: D - 1, SF: D - 2, QF: D - 3, ...(D >= 6 ? { EARLY1: 0, EARLY2: 1, EARLY3: 2 } : D === 5 ? { EARLY1: 0, EARLY2: 1 } : { EARLY1: 0, EARLY2: 0 }) }
  const KIND = (lvl: number): RoundKind => (lvl === D - 1 ? 'F' : lvl === D - 2 ? 'SF' : lvl === D - 3 ? 'QF' : lvl === 0 ? 'EARLY1' : lvl === 1 ? 'EARLY2' : 'EARLY3')
  // wrestlers who lost on the championship path: a bout between two of them is a placement / wrestleback bout,
  // whatever its label says (2013: Flo's "Finals" round holds the 1st and the 3rd place bouts)
  const lostOnPath = new Set<number>()
  for (const b of bouts) if (champRow.has(b.row)) lostOnPath.add(b.c)
  for (const b of bouts) {
    if (rematch.has(b.row)) continue                                            // flagged above
    const lvl = meet(b.a, b.c)
    if (champRow.has(b.row)) {
      if (b.kind !== 'BLANK' && b.kind !== 'CONS' && COL[b.kind] !== lvl) { flags.push({ row: b.row, kind: 'wrong-round', reason: `${b.row.winner} and ${b.row.loser} meet in the ${KIND(lvl)} on the bracket, not the ${b.row.round}.`, lines: [b.a, b.c] }); continue }
      placed.push({ row: b.row, side: 'champ', lines: [b.a, b.c], round: KIND(lvl) })
    } else if (b.kind === 'CONS' || b.kind === 'BLANK' || (lostOnPath.has(b.a) && lostOnPath.has(b.c))) {
      placed.push({ row: b.row, side: 'cons', lines: [b.a, b.c], round: 'CONS' })
    } else {
      // labeled championship, but not on the bracket's path: who won (or who advanced) doesn't add up
      flags.push({ row: b.row, kind: 'off-path', reason: `${b.row.round}: ${b.row.winner} over ${b.row.loser} isn't on the bracket's championship path (lines ${b.a + 1} and ${b.c + 1}) — check who won the earlier rounds.`, lines: [b.a, b.c] })
    }
  }
  return { weight: draw.weight, placed, flags, skipped }
}

/** a round robin's finishing order (its wrestlers' lines) by record: wins, then the bout between two who are level;
 *  tied: the groups the record can't split (order is null then) */
export function rrOrder(bouts: { lines: [number, number] }[]): { order: number[] | null; tied: number[][] } {
  const wins = new Map<number, number>()
  for (const b of bouts) { wins.set(b.lines[0], (wins.get(b.lines[0]) ?? 0) + 1); if (!wins.has(b.lines[1])) wins.set(b.lines[1], 0) }
  const groups = new Map<number, number[]>()
  for (const [l, n] of wins) groups.set(n, [...(groups.get(n) ?? []), l])
  const order: number[] = [], tied: number[][] = []
  for (const n of [...groups.keys()].sort((a, b) => b - a)) {
    const g = groups.get(n)!
    if (g.length === 1) { order.push(g[0]); continue }
    const h2h = g.length === 2 ? bouts.find(b => g.includes(b.lines[0]) && g.includes(b.lines[1])) : undefined
    if (h2h) order.push(h2h.lines[0], h2h.lines[1]); else tied.push(g)
  }
  return { order: tied.length ? null : order, tied }
}

