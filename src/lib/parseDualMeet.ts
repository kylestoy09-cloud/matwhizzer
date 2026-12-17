// ─────────────────────────────────────────────────────────────────────────────
// parseDualMeet.ts
// Parses raw TrackWrestling dual-meet text (copy-paste) into structured data.
//
// Two format variants are supported:
//   Format A — proper tab/multi-space separated lines with newlines
//   Format B — whitespace-collapsed jammed string (no tabs, possibly no \n)
//
// Usage:
//   import { parseDualMeetText } from '@/lib/parseDualMeet'
//   const meets = parseDualMeetText(rawPastedText)
// ─────────────────────────────────────────────────────────────────────────────

import { parseTrackEmail } from './parseTrackEmail'

export type ParsedMatch = {
  weightClass: number
  winnerName: string | null
  winnerSchoolRaw: string | null
  loserName: string | null
  loserSchoolRaw: string | null
  resultType: string            // 'Fall' | 'Dec' | 'MD' | 'TF' | 'SV-1' | 'UTB' | 'MFFL' | 'For' | 'Double Forfeit'
  resultDetail: string | null   // score like '9-7', time like '1:34', or null
  team1Points: number
  team2Points: number
  isDoubleForfeit: boolean
  isForfeitWin: boolean
  // the weight TrackWrestling printed, when it isn't one of ours (weightClass is then the NJ weight)
  listedWeight?: number
}

// A team point adjustment listed after the bouts (usually a deduction; sometimes points awarded) ("Coach Misconduct  0  -1.0",
// "unsportsmanlike conduct 157  -1.0  0"): one side's points are negative.
export type ParsedDeduction = {
  label: string
  team1Points: number
  team2Points: number
}

export type ParsedMeet = {
  rawText: string
  date: string          // 'MM/DD/YYYY'
  team1Name: string
  team2Name: string
  team1Score: number
  team2Score: number
  matches: ParsedMatch[]
  deductions: ParsedDeduction[]
  isDuplicate?: true
}

// ── Constants ─────────────────────────────────────────────────────────────────

const WEIGHT_LIST = [106, 113, 120, 126, 132, 138, 144, 150, 157, 165, 175, 190, 215, 285] as const
const WEIGHT_ALT = WEIGHT_LIST.join('|')
// Some duals are listed at other weights (Lodi/Saddle Brook's 145, 152, 160, 170, 182, 195, 220;
// Pennsylvania's 107, 114, 121...). Line-based formats accept any weight line; the meet's weights
// are then mapped to ours (mapToNjWeights). Before 2026-11-06 such bouts were dropped.
const ANY_WEIGHT = '\\d{3}'
const isAnyWeight = (w: number) => w >= 90 && w <= 300

// The dual's listed weights, in order, are matched to ours in order: a weight that is one of ours
// stays, and each other weight becomes an NJ weight between its neighbours, as close to the listed
// number as possible (Lodi/Saddle Brook's 145 → 144, 160 → 157, 170 → 165, 220 → 215; PA's 107 → 106,
// 172 → 175). Kyle, 2026-11-06: map to the NJ weight.
function mapToNjWeights<T extends { weightClass: number; listedWeight?: number }>(matches: T[]): T[] {
  const std = WEIGHT_LIST as unknown as number[]
  const listed = [...new Set(matches.map(m => m.weightClass))].sort((a, b) => a - b)
  if (listed.every(w => std.includes(w))) return matches
  // cost[i][j]: best total distance placing listed[0..i] with listed[i] on std[j]
  const n = listed.length, k = std.length, INF = 1e9
  const cost = listed.map(() => std.map(() => INF)), from = listed.map(() => std.map(() => -1))
  const fit = (i: number, j: number) => (std.includes(listed[i]) ? (std[j] === listed[i] ? 0 : INF) : Math.abs(std[j] - listed[i]))
  for (let j = 0; j < k; j++) cost[0][j] = fit(0, j)
  for (let i = 1; i < n; i++) for (let j = i; j < k; j++) {
    const f = fit(i, j); if (f >= INF) continue
    for (let q = 0; q < j; q++) if (cost[i - 1][q] + f < cost[i][j]) { cost[i][j] = cost[i - 1][q] + f; from[i][j] = q }
  }
  let j = -1, best = INF
  for (let q = 0; q < k; q++) if (cost[n - 1][q] < best) { best = cost[n - 1][q]; j = q }
  if (j < 0) return matches.filter(m => std.includes(m.weightClass))   // more weights than ours
  const map = new Map<number, number>()
  for (let i = n - 1; i >= 0; i--) { map.set(listed[i], std[j]); j = from[i][j] }
  for (const m of matches) { const to = map.get(m.weightClass)!; if (to !== m.weightClass) { m.listedWeight = m.weightClass; m.weightClass = to } }
  return matches
}

// ── Header / score helpers ─────────────────────────────────────────────────────

function splitIntoChunks(raw: string): string[] {
  const text = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  // Find every "Team A vs. Team B (MM/DD/YYYY)" header and record the start of
  // its line. That line-start becomes the beginning of a new meet chunk.
  const headerRe = /(.+?)\s+vs\.\s+(.+?)\s+\(\d{2}\/\d{2}\/\d{4}\)/g
  const positions: number[] = []
  let m: RegExpExecArray | null
  while ((m = headerRe.exec(text)) !== null) {
    const lineStart = text.lastIndexOf('\n', m.index)
    positions.push(lineStart < 0 ? 0 : lineStart + 1)
  }
  if (positions.length === 0) return [text]
  // Deduplicate and sort (guard against edge cases)
  const unique = [...new Set(positions)].sort((a, b) => a - b)
  return unique.map((pos, i) => {
    const end = i + 1 < unique.length ? unique[i + 1] : text.length
    return text.slice(pos, end).trim()
  })
}

function parseHeader(chunk: string): { team1: string; team2: string; date: string } | null {
  const m = chunk.match(/^(.+?)\s+vs\.\s+(.+?)\s+\((\d{1,2}\/\d{1,2}\/\d{4})\)/)
  if (!m) return null
  return { team1: m[1].trim(), team2: m[2].trim(), date: m[3] }
}

function parseTeamScore(chunk: string): { t1: number; t2: number } | null {
  const m = chunk.match(/Team\s+Score:\s+(\d+)\s+(\d+)/i)
  if (!m) return null
  return { t1: parseInt(m[1]), t2: parseInt(m[2]) }
}

// ── Result string parser ───────────────────────────────────────────────────────

function parseResult(s: string): { resultType: string; resultDetail: string | null } {
  s = s.trim()
  if (/^fall/i.test(s))    return { resultType: 'Fall',          resultDetail: s.replace(/^fall\s*/i, '').trim() || null }
  if (/^md/i.test(s))      return { resultType: 'MD',            resultDetail: s.replace(/^md\s*/i, '').trim() || null }
  if (/^tf/i.test(s))      return { resultType: 'TF',            resultDetail: s.replace(/^tf\s*/i, '').trim() || null }
  if (/^sv-?1/i.test(s))   return { resultType: 'SV-1',          resultDetail: s.replace(/^sv-?1\s*/i, '').trim() || null }
  if (/^utb/i.test(s))     return { resultType: 'UTB',           resultDetail: s.replace(/^utb\s*/i, '').trim() || null }
  if (/^mffl/i.test(s))    return { resultType: 'MFFL',          resultDetail: null }
  if (/^dec/i.test(s))     return { resultType: 'Dec',           resultDetail: s.replace(/^dec\s*/i, '').trim() || null }
  if (/^for/i.test(s))     return { resultType: 'For',           resultDetail: null }
  if (/^double\s*forfeit/i.test(s)) return { resultType: 'Double Forfeit', resultDetail: null }
  return { resultType: s, resultDetail: null }
}

// ── Name normalizer ────────────────────────────────────────────────────────────
// TrackWrestling sometimes prepends words like "Varsity" to wrestler names.
// Strip them before storing so they don't break matching.

const NAME_PREFIX_RE = /^(?:varsity|jv|junior varsity|freshman)\s*-?\s*/i

function normalizeName(name: string): string {
  return name.replace(NAME_PREFIX_RE, '').trim()
}

// ── Name + school extractor ────────────────────────────────────────────────────
// Splits "First (Nickname) Last (School)" → { name: "First (Nickname) Last", school: "School" }
// Uses backward scan so nicknames in parens don't confuse the school boundary.

function splitNameSchool(s: string): { name: string; school: string | null } {
  const lastClose = s.lastIndexOf(')')
  if (lastClose === -1) return { name: s.trim(), school: null }
  let depth = 0
  let openIdx = -1
  for (let i = lastClose; i >= 0; i--) {
    if (s[i] === ')') depth++
    else if (s[i] === '(') { depth--; if (depth === 0) { openIdx = i; break } }
  }
  if (openIdx <= 0) return { name: s.trim(), school: null }
  const name   = s.slice(0, openIdx).trim()
  const school = s.slice(openIdx + 1, lastClose).trim()
  if (!name) return { name: s.trim(), school: null }
  return { name, school: school || null }
}

// ── Match summary parser ───────────────────────────────────────────────────────
// summary: everything between the weight class and the trailing team points.
// e.g. "Joe Smith (Garfield) over John Doe (Clifton) (Dec 9-7)"
//      "Jane Roe (Garfield) over Unknown (For.)"
//      "Double Forfeit"

function parseMatchSummary(summary: string, t1Pts: number, t2Pts: number, weight: number): ParsedMatch | null {
  // Normalize non-breaking spaces (TrackWrestling uses \u00a0 around "over")
  const s = summary.replace(/\u00a0/g, ' ').trim()

  // Skip exhibition bouts \u2014 TW labels them "Extra ..." and they don't count toward score
  if (/^extra\b/i.test(s)) return null

  // Double forfeit
  if (/^double\s+forfeit/i.test(s)) {
    return {
      weightClass: weight,
      winnerName: null, winnerSchoolRaw: null,
      loserName: null,  loserSchoolRaw: null,
      resultType: 'Double Forfeit', resultDetail: null,
      team1Points: t1Pts, team2Points: t2Pts,
      isDoubleForfeit: true, isForfeitWin: false,
    }
  }

  const overIdx = s.indexOf(' over ')
  if (overIdx === -1) {
    // If the summary contains "double forfeit" anywhere (even when formatted as
    // "Name (School) (Double Forfeit 0-0)" with no "over" keyword), treat it as
    // a true double forfeit so no wrestler profile is created.
    if (/double\s+forfeit/i.test(s)) {
      return {
        weightClass: weight,
        winnerName: null, winnerSchoolRaw: null,
        loserName: null,  loserSchoolRaw: null,
        resultType: 'Double Forfeit', resultDetail: null,
        team1Points: t1Pts, team2Points: t2Pts,
        isDoubleForfeit: true, isForfeitWin: false,
      }
    }
    // Truly unparseable — keep the raw text in resultDetail for display but
    // null out wrestler names so no stub profiles are created.
    return {
      weightClass: weight,
      winnerName: null, winnerSchoolRaw: null,
      loserName: null, loserSchoolRaw: null,
      resultType: 'Unknown', resultDetail: s,
      team1Points: t1Pts, team2Points: t2Pts,
      isDoubleForfeit: false, isForfeitWin: false,
    }
  }

  const winnerPart = s.slice(0, overIdx).trim()
  const afterOver  = s.slice(overIdx + 6).trim()

  const { name: _wName, school: winnerSchoolRaw } = splitNameSchool(winnerPart)
  const winnerName = normalizeName(_wName)

  // [winner] is a TW placeholder indicating a double forfeit — no real wrestler on either side
  if (/^\[winner\]$/i.test(winnerName)) {
    return {
      weightClass: weight,
      winnerName: null, winnerSchoolRaw: null,
      loserName: null,  loserSchoolRaw: null,
      resultType: 'Double Forfeit', resultDetail: null,
      team1Points: t1Pts, team2Points: t2Pts,
      isDoubleForfeit: true, isForfeitWin: false,
    }
  }

  // Forfeit win: afterOver is exactly "Unknown (For.)"
  if (/^unknown\s+\(for\.\)$/i.test(afterOver)) {
    return {
      weightClass: weight,
      winnerName, winnerSchoolRaw,
      loserName: null, loserSchoolRaw: null,
      resultType: 'For', resultDetail: null,
      team1Points: t1Pts, team2Points: t2Pts,
      isDoubleForfeit: false, isForfeitWin: true,
    }
  }

  // Normal match — two formats exist:
  //   Single-group: "Loser Name (School) (Dec 9-7)"
  //   Two-group:    "Loser Name (School) (SV-1) (4-1)"   ← TrackWrestling SV-1 / UTB
  //
  // For two-group, detect by checking whether the penultimate (...) is a known
  // result-type keyword. Without this, lastIndexOf treats "(4-1)" as the result
  // and "(SV-1)" bleeds into the school name.
  const SPLIT_RESULT_RE = /^(sv-?1|utb|mffl)/i
  const twoGroupM = afterOver.match(/^(.+?)\s+\(([^)]+)\)\s+\(([^)]+)\)\s*$/)

  let resultStr: string
  let loserAndSchool: string

  if (twoGroupM && SPLIT_RESULT_RE.test(twoGroupM[2])) {
    loserAndSchool = twoGroupM[1].trim()
    resultStr      = `${twoGroupM[2]} ${twoGroupM[3]}`
  } else {
    // Scan backward from the last ')' to find its matching '(' so nested-paren
    // results like "(SV-1 (Fall) 6:30)" are treated as one group instead of
    // lastIndexOf('(') landing on the inner "(Fall)" and splitting incorrectly.
    const lastClose = afterOver.lastIndexOf(')')
    let bStart = -1
    if (lastClose >= 0) {
      let depth = 0
      for (let i = lastClose; i >= 0; i--) {
        if (afterOver[i] === ')') depth++
        else if (afterOver[i] === '(') { depth--; if (depth === 0) { bStart = i; break } }
      }
    }

    if (bStart === -1 || lastClose === -1) {
      return {
        weightClass: weight,
        winnerName, winnerSchoolRaw,
        loserName: afterOver || null, loserSchoolRaw: null,
        resultType: 'Unknown', resultDetail: null,
        team1Points: t1Pts, team2Points: t2Pts,
        isDoubleForfeit: false, isForfeitWin: false,
      }
    }

    resultStr      = afterOver.slice(bStart + 1, lastClose)
    loserAndSchool = afterOver.slice(0, bStart).trim()
  }

  const { resultType, resultDetail } = parseResult(resultStr)
  const { name: _lName, school: loserSchoolRaw } = splitNameSchool(loserAndSchool)
  const loserNameRaw = loserAndSchool ? normalizeName(_lName) : null

  // "Unknown" in the loser slot = medical forfeit or similar.
  // Null it out so no stub wrestler profile is created.
  // ...as is a blank name ("over (Camden/Camden Eastside)"): a bout against an unnamed opponent,
  // kept with no wrestler on that side instead of being dropped for an unmatched wrestler
  const loserIsUnknown = /^unknown$/i.test((loserNameRaw ?? '').trim()) || (!!loserAndSchool && !(loserNameRaw ?? '').trim())

  // Treat any 'For' result as a forfeit win regardless of what TW put in the
  // loser slot (e.g. "Unknown (For.)" vs "Unknown (School) (For.)").
  // ...and a medical forfeit with no wrestler named for the losing side is a forfeit too: the team gave up the weight,
  // no individual lost (Kyle 2026-12-16). Saved as every other forfeit is (For, the winner alone).
  const teamForfeit = loserIsUnknown && /^(m\.?\s*for|mff)/i.test(resultType)
  const isForfeitWin = resultType === 'For' || teamForfeit

  // When the result is "Double Forfeit" (and we got here via the normal " over "
  // path), treat it the same as a leading "Double Forfeit" summary — no wrestlers.
  const isDoubleForfeit = resultType === 'Double Forfeit'

  return {
    weightClass: weight,
    winnerName:      isDoubleForfeit ? null : winnerName,
    winnerSchoolRaw: isDoubleForfeit ? null : winnerSchoolRaw,
    // Keep 'Unknown' as a string so MeetCard can display it as text.
    // Null the school so no resolution is attempted for a non-wrestler.
    loserName:       (isForfeitWin || isDoubleForfeit || !(loserNameRaw ?? '').trim()) ? null : loserNameRaw,
    loserSchoolRaw:  (isForfeitWin || loserIsUnknown || isDoubleForfeit) ? null : loserSchoolRaw,
    resultType: teamForfeit ? 'For' : resultType, resultDetail,
    team1Points: t1Pts, team2Points: t2Pts,
    isDoubleForfeit, isForfeitWin,
  }
}

// ── Format detection ───────────────────────────────────────────────────────────

function isFormatA(chunk: string): boolean {
  // Format A has at least one line where a weight class and its summary are
  // on the same line, separated by non-newline whitespace (tabs or spaces).
  // Using [^\S\n]+ instead of \s+ so we don't cross line boundaries —
  // \s matches \n, which would falsely match Format C where the weight class
  // and the next line's content are adjacent in the string.
  // The line must be a bout ("over" / "Double Forfeit" on it): a deduction labeled with a weight ("157 post match",
  // its points on the next lines) is not, and used to send a one-field-per-line meet here, reading 0 bouts
  // (season-readiness review 2026-11-30: 5 boys meets from 2025-26 were saved with no bouts this way).
  const lineStartRe = new RegExp(`^[^\\S\\n]*(${WEIGHT_ALT})[^\\S\\n]+\\S[^\\n]*(?:\\sover\\s|Double\\s*Forfeit)`, 'mi')
  return lineStartRe.test(chunk)
}

function isFormatC(chunk: string): boolean {
  // Format C has weight classes alone on their own lines (one field per line). Only boys weights count here: a
  // boys paste can hold girls bouts at 107 / 114 that must not be read as boys bouts (checked 2026-11-30).
  const re = new RegExp(`^(${WEIGHT_ALT})$`, 'm')
  return re.test(chunk)
}

// ── Format A parser ────────────────────────────────────────────────────────────

function parseMatchLine(line: string): { weight: number; summary: string; t1: number; t2: number } | null {
  const t = line.trim()
  const weightM = t.match(new RegExp(`^(${ANY_WEIGHT})\\s+`))
  if (!weightM || !isAnyWeight(parseInt(weightM[1]))) return null

  const weight = parseInt(weightM[1])
  const rest   = t.slice(weightM[0].length)

  // Trailing: two space-separated integers at end of line
  const trailM = rest.match(/\s+(\d+)\s+(\d+)\s*$/)
  if (!trailM) return null

  return {
    weight,
    summary: rest.slice(0, trailM.index!).trim(),
    t1: parseInt(trailM[1]),
    t2: parseInt(trailM[2]),
  }
}

function parseFormatA(chunk: string): ParsedMatch[] {
  return chunk.split('\n')
    .map(parseMatchLine)
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .map(({ weight, summary, t1, t2 }) => parseMatchSummary(summary, t1, t2, weight))
    .filter((x): x is ParsedMatch => x !== null)
}

// ── Format B parser ────────────────────────────────────────────────────────────
// Works on jammed/continuous text.
//
// Key insight: per-match team points are always a single digit 0–6.
// That lets us use ([0-6])([0-6]) to cap each entry, which naturally
// separates "...Fall 2:14) 6 0113Double..." into:
//   • entry 106 → team pts 6, 0  → next entry starts at 113
// Even when team2_pts and the next weight class have no space between them,
// the single-digit captures consume only one digit each, leaving the
// 3-digit weight class for the next iteration.

function parseFormatB(chunk: string): ParsedMatch[] {
  // Scan after the "•" separator to skip nav-bar text.
  const bulletIdx = chunk.indexOf('•')
  const bodyRaw   = bulletIdx >= 0 ? chunk.slice(bulletIdx + 1) : chunk

  // Stop before "Team Score:" (colon required to avoid "Team Scores" in nav).
  const scoreIdx = bodyRaw.search(/Team\s+Score:/i)
  const body     = scoreIdx > 0 ? bodyRaw.slice(0, scoreIdx) : bodyRaw

  // One regex matches a complete match entry:
  //   (weight_class)
  //   (summary: "Double Forfeit"  OR  anything ending with "(result)")
  //   (team1_pts: single digit 0-6)
  //   (team2_pts: single digit 0-6)
  //
  // The lazy .+? in the summary group backtracks until the two trailing
  // single-digit captures succeed — which only happens at the real result paren.
  const entryRe = new RegExp(
    `(${WEIGHT_ALT})` +
    `((?:Double\\s*Forfeit|.+?\\([^)]+\\)))` +
    `\\s*([0-6])\\s*([0-6])`,
    'gs',   // s = dotAll so . matches newlines in multi-line jammed text
  )

  const matches: ParsedMatch[] = []
  let m: RegExpExecArray | null
  while ((m = entryRe.exec(body)) !== null) {
    const weight  = parseInt(m[1])
    const summary = m[2].trim()
    const t1      = parseInt(m[3])
    const t2      = parseInt(m[4])
    const pm = parseMatchSummary(summary, t1, t2, weight)
    if (pm) matches.push(pm)
  }
  return matches
}

// ── Format C parser ────────────────────────────────────────────────────────────
// One field per line, blank lines between match blocks:
//   Line 1: weight class alone  ("106")
//   Line 2: summary text        ("Name (School) over Name (School) (Result)")
//   Line 3: team1 points
//   Line 4: team2 points
//   (one or more blank lines, then next block)
//
// This is what browsers produce when copy-pasting from TrackWrestling tables —
// each cell lands on its own line instead of being tab-separated.

function parseFormatC(chunk: string): ParsedMatch[] {
  const lines    = chunk.split('\n').map(l => l.trim())
  const weightSet = new Set<number>(WEIGHT_LIST as unknown as number[])
  const matches: ParsedMatch[] = []

  let i = 0
  while (i < lines.length) {
    if (!lines[i]) { i++; continue }   // skip blank lines between blocks

    const weight = parseInt(lines[i])
    // a weight class line: one of ours, or another weight followed by a bout summary
    // the line is the weight alone ("157 post match" is a deduction label, not a bout)
    if (!/^\d{3}$/.test(lines[i])) { i++; continue }
    if (!weightSet.has(weight) && !(isAnyWeight(weight) && /\sover\s|Double\s*Forfeit/i.test(lines[i + 1] ?? ''))) { i++; continue }

    const summary = lines[i + 1] ?? ''
    const t1      = parseInt(lines[i + 2] ?? '')
    const t2      = parseInt(lines[i + 3] ?? '')

    if (!summary || isNaN(t1) || isNaN(t2)) { i++; continue }

    const pm = parseMatchSummary(summary, t1, t2, weight)
    if (pm) matches.push(pm)
    i += 4
  }

  return matches
}

// ── Team point deductions ──────────────────────────────────────────────────────
// Listed after the bouts, before "Team Score:": a label and the two sides' points,
// one of them negative (bout points never are). Cells come one per line (Format C),
// tab / multi-space separated (Format A), or jammed together (Format B).

const NUM = /^-?\d+(?:\.\d+)?$/

function parseDeductions(chunk: string): ParsedDeduction[] {
  const scoreIdx = chunk.search(/Team\s+Score:/i)
  const body = scoreIdx > 0 ? chunk.slice(0, scoreIdx) : chunk
  const out: ParsedDeduction[] = []
  if (body.includes('\n')) {
    const cells = body.split('\n').flatMap(l => l.split(/\t|\s{2,}/)).map(c => c.trim()).filter(Boolean)
    for (let i = 0; i + 2 < cells.length; i++) {
      const [label, a, b] = [cells[i], cells[i + 1], cells[i + 2]]
      if (/\sover\s/i.test(label) || !NUM.test(a) || !NUM.test(b)) continue
      const t1 = parseFloat(a), t2 = parseFloat(b)
      // an adjustment is written with a decimal ("-1.0", "18.0"; bout points never are) or is
      // negative; it can add points ("Steinert Wrestler Throwing Headgear  1.0  0", "kids not present
      // on track  0  18.0") and its label can be just a weight ("157  0  -1.0")
      const decimal = a.includes('.') || b.includes('.')
      if ((t1 >= 0 && t2 >= 0 && !decimal) || (t1 === 0 && t2 === 0)) continue
      // label: words, or (with a decimal amount) a weight ("157") or punctuation only (".")
      if (!/[A-Za-z]/.test(label) && !(decimal && (/^\d{3}$/.test(label) || !/\d/.test(label)))) continue
      out.push({ label, team1Points: t1, team2Points: t2 })
      i += 2
    }
    return out
  }
  // jammed text: deductions are the last entries before "Team Score:"
  const re = /([A-Za-z][A-Za-z ()@`'\/:.-]*?)\s*(0|-?\d+\.\d+)\s*(0|-?\d+\.\d+)$/
  let rest = body.trimEnd(), m: RegExpMatchArray | null
  while ((m = rest.match(re)) && (m[2].startsWith('-') || m[3].startsWith('-'))) {
    out.unshift({ label: m[1].trim(), team1Points: parseFloat(m[2]), team2Points: parseFloat(m[3]) })
    rest = rest.slice(0, m.index).trimEnd()
  }
  return out
}

// ── Public API ─────────────────────────────────────────────────────────────────

export function parseDualMeetText(raw: string): ParsedMeet[] {
  // a result as TrackWrestling emails it (src/lib/parseTrackEmail.ts)
  const mail = parseTrackEmail(raw)
  if (mail.length) return mail.map(m => ({ ...m, matches: mapToNjWeights(m.matches) }))

  const chunks = splitIntoChunks(raw)
  const seen   = new Map<string, true>()
  const results: ParsedMeet[] = []

  for (const chunk of chunks) {
    if (!chunk.trim()) continue

    const header = parseHeader(chunk)
    if (!header) continue

    const score   = parseTeamScore(chunk)
    const matches = mapToNjWeights(isFormatA(chunk) ? parseFormatA(chunk)
                  : isFormatC(chunk) ? parseFormatC(chunk)
                  : parseFormatB(chunk))

    const key         = `${header.team1}|${header.team2}|${header.date}`
    const isDuplicate = seen.has(key)
    seen.set(key, true)

    // Backfill null school names by inferring from the meet teams.
    // When one side's school parsed successfully, the other side must be the opposite team.
    for (const match of matches) {
      if (match.isDoubleForfeit || match.isForfeitWin) continue
      if (!match.loserSchoolRaw && match.loserName && match.winnerSchoolRaw) {
        match.loserSchoolRaw =
          match.winnerSchoolRaw === header.team1 ? header.team2 :
          match.winnerSchoolRaw === header.team2 ? header.team1 : null
      }
      if (!match.winnerSchoolRaw && match.winnerName && match.loserSchoolRaw) {
        match.winnerSchoolRaw =
          match.loserSchoolRaw === header.team1 ? header.team2 :
          match.loserSchoolRaw === header.team2 ? header.team1 : null
      }
    }

    const meet: ParsedMeet = {
      rawText:    chunk,
      date:       header.date,
      team1Name:  header.team1,
      team2Name:  header.team2,
      team1Score: score?.t1 ?? 0,
      team2Score: score?.t2 ?? 0,
      matches,
      deductions: parseDeductions(chunk),
    }
    if (isDuplicate) meet.isDuplicate = true

    results.push(meet)
  }

  return results
}
