/**
 * parseRtf.ts
 * TypeScript port of scripts/parse_tournament_rtf.py
 *
 * Handles two RTF formats:
 *   full_bracket    — Format A: by weight → round → bouts; all participants visible.
 *   school_tracking — Format B: by school → weight → bout + Yes/No flags; TW export.
 */

// ── Bout-review types (school_tracking only) ─────────────────────────────────

export type InferenceConfidence = 'explicit' | 'inferred' | 'weak'

export type BoutForReview = {
  uid: number   // unique per entry in the master list — use this for duplicate state, not key
  key: string   // dedup key — shared between primary and all duplicates of the same bout
  weight_class: number
  wrestler1_name: string
  wrestler1_school: string
  wrestler2_name: string
  wrestler2_school: string
  result_type: string
  result_detail: string | null
  is_bye: boolean
  section_school: string
  tw_label: string | null
  inferred_round: string
  inference_confidence: InferenceConfidence
  inference_note: string | null
  is_duplicate: boolean
  bracket_size: number
}

// Raw entry type used internally by parseFormatB and extractBoutsForReview
// [bout, weight_class, flag2 (Yes/No), section_school, bracket]
type RawEntry = [Omit<ParsedBout, 'weight_class'>, number | null, string | null, string | null, string]

// ── Place/round constants ─────────────────────────────────────────────────────

const PLACE_ROUNDS: Record<string, [number, number]> = {
  '1st place match': [1, 2],
  '2nd place match': [1, 2],
  '3rd place match': [3, 4],
  '5th place match': [5, 6],
  '7th place match': [7, 8],
  'first place':     [1, 2],
  'third place':     [3, 4],
  'fifth place':     [5, 6],
  'seventh place':   [7, 8],
}

const PLACE_FROM_WIN: Record<string, number> = {
  '1st place match': 1, 'first place':   1,
  '3rd place match': 3, 'third place':   3,
  '5th place match': 5, 'fifth place':   5,
  '7th place match': 7, 'seventh place': 7,
}

const PLACE_FROM_LOSS: Record<string, number> = {
  '1st place match': 2, 'first place':   2,
  '3rd place match': 4, 'third place':   4,
  '5th place match': 6, 'fifth place':   6,
  '7th place match': 8, 'seventh place': 8,
}

const ROUND_PRIORITY: Record<string, number> = {
  'champ. round 1': 1, 'round 1': 1,
  'champ. round 2': 2, 'round 2': 2,
  'champ. round 3': 3,
  'cons. round 1': 4,  'cons. round 2': 5,  'cons. round 3': 6,
  'cons. round 4': 7,  'cons. round 5': 8,  'cons. round 6': 9,
  'cons. round 7': 10, 'cons. round 8': 11,
  'quarterfinals': 12, 'quarterfinal': 12,
  'cons. semis': 13, 'cons. semi': 13,
  'semifinals': 14,  'semifinal': 14,
  '7th place match': 15, 'seventh place': 15,
  '5th place match': 16, 'fifth place':   16,
  '3rd place match': 17, 'third place':   17,
  '1st place match': 18, 'first place':   18,
}

// ── Round normalization ───────────────────────────────────────────────────────

const ROUND_EXACT: Record<string, string> = {
  'quarterfinals': 'QF', 'quarterfinal': 'QF', 'quarters': 'QF',
  'semifinals':    'SF', 'semifinal':    'SF', 'semis':    'SF',
  '1st place match': 'F', 'final': 'F', 'finals': 'F',
  '3rd place match': '3rd_Place', '3rd place': '3rd_Place',
  '5th place match': '5th_Place', '5th place': '5th_Place',
  '7th place match': '7th_Place', '7th place': '7th_Place',
  'cons. semis': 'CSF', 'cons. semi': 'CSF',
  'cons. quarters': 'CQF', 'cons. quarter': 'CQF',
  'cons. 1st': 'CF', 'consolation 1st': 'CF',
  'prelim': 'PL',
  'varsity': 'V',
  'unknown': 'UNK',
}

export function normalizeRound(raw: string): string {
  const name = raw.replace(/\s*\([^)]*\)\s*$/, '').trim()
  const lower = name.toLowerCase()
  if (lower in ROUND_EXACT) return ROUND_EXACT[lower]
  let m: RegExpMatchArray | null
  m = lower.match(/^champ\.\s+round\s+(\d+)$/)
  if (m) return `R${m[1]}`
  m = lower.match(/^round\s+of\s+(\d+)$/)
  if (m) return `R${m[1]}`
  m = lower.match(/^round\s+(\d+)$/)
  if (m) return `R${m[1]}`
  m = lower.match(/^cons\.\s+round\s+(\d+)$/)
  if (m) return `C${m[1]}`
  return name.replace(/\s+/g, '_').slice(0, 20)
}

// ── Types ─────────────────────────────────────────────────────────────────────

export type ParsedBout = {
  round: string           // raw label from RTF (not yet normalized)
  wrestler1_name: string
  wrestler1_school: string
  wrestler2_name: string
  wrestler2_school: string
  winner: 1 | null        // 1 = wrestler1 won; null = DFF/unknown
  result_type: string
  result_detail: string | null
  weight_class: number
}

export type ParsedPlacement = {
  weight_class: number
  place: number
  wrestler_name: string
  school_name: string
  bracket: string  // '' for single-pool weights, 'A'/'B'/etc. for multi-pool (e.g. "Varsity 120A")
}

export type ParsedTeamScore = {
  place: number
  school_name: string
  score: number
}

export type ParsedTournament = {
  name: string
  date_raw: string
  source_format: 'full_bracket' | 'school_tracking'
  bout_count: number
  placement_count: number
  team_score_count: number
  bouts: ParsedBout[]
  placements: ParsedPlacement[]
  team_scores: ParsedTeamScore[]
  bouts_for_review?: BoutForReview[]
  venue_name: string | null
  venue_address: string | null
}

// ── Shared helpers ────────────────────────────────────────────────────────────

const WL_SUFFIX_RE = /\s+\d+-\d+$/

function cleanLine(raw: string): string {
  return raw
    .replace(/\u00a0/g, ' ')  // non-breaking space
    .replace(/\u2028/g, ' ')  // line separator
    .replace(/\u2029/g, ' ')  // paragraph separator
    .trim()
    .replace(/^[\u2022\u25aa\u25e6\u25e6\u2023\u2043\u2219\u25cf\u25cb]\s*/, '')  // strip leading bullet chars (\u2022\u25aa\u25e6\u2023\u2043\u2219\u25cf\u25cb)
}

function stripWl(s: string): string {
  return s.replace(WL_SUFFIX_RE, '').trim()
}

function normalizeSchool(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().replace(/\s*-\s*$/, '').trim()
}

function looksLikeBye(name: string, school: string): boolean {
  const combined = `${name} ${school}`.toLowerCase()
  return /\bbye\b/.test(combined) || /^\s*\)\s*\(/.test(name)
}

function parseResult(raw: string): [string, string | null] {
  const r = raw.trim()
  if (!r || r.toLowerCase() === 'bye') return ['BYE', null]
  if (r.toLowerCase().startsWith('fall')) {
    const parts = r.split(/\s+/, 2)
    return ['Fall', parts[1] ?? null]
  }
  if (['for.', 'for', 'forfeit', 'm. for.', 'm. for', 'medical forfeit'].includes(r.toLowerCase())) {
    return ['Forfeit', null]
  }
  if (['dff', 'double forfeit'].includes(r.toLowerCase())) {
    return ['DFF', null]
  }
  // "TF-1.5 3:15 (17-1)" or "TF 5:00 19-3" → Technical Fall; capture time + score
  if (/^tf/i.test(r)) {
    const tfMatch = r.match(/^tf(?:-[\d.]+)?\s+(.+)/i)
    return ['TF', tfMatch ? tfMatch[1].trim() : null]
  }
  const parts = r.split(/\s+/, 2)
  return [parts[0], parts[1] ?? null]
}

// Finds the outermost trailing (...) at the end of a string, handling one level
// of nesting — e.g. "(TF-1.5 3:15 (17-1))" or "(Fall 0:55)".
function extractTrailingResult(rest: string): { resultRaw: string; rest2: string } | null {
  if (!rest.endsWith(')')) return null
  let depth = 0
  for (let i = rest.length - 1; i >= 0; i--) {
    if (rest[i] === ')') depth++
    else if (rest[i] === '(') {
      depth--
      if (depth === 0) {
        return {
          resultRaw: rest.slice(i + 1, rest.length - 1),
          rest2:     rest.slice(0, i).trim(),
        }
      }
    }
  }
  return null
}

function extractNameSchool(s: string): [string, string] {
  s = s.trim()
  // Strip trailing W-L record first so it doesn't interfere with paren search.
  s = s.replace(WL_SUFFIX_RE, '').trim()

  // Find the last BALANCED (...) group — this is the school block.
  // Walk leftward from the rightmost ')' counting depth to find its true matching '('.
  // This correctly handles nested school names like "Wilmette (Loyola Academy)"
  // where lastIndexOf('(') would wrongly grab the inner '('.
  const rpos = s.lastIndexOf(')')
  if (rpos >= 0) {
    // If text follows the last ')' and looks like a name component (letters/hyphens/apostrophes,
    // no digits or spaces), the paren is a mid-name nickname (e.g. "Niah (Kim) Lopez").
    // Guard against result strings like "2-1 won by fall" which also follow a school ')'.
    const afterParen = s.slice(rpos + 1).trim()
    if (afterParen && /^[A-Za-z'-]+$/.test(afterParen)) {
      const namePart = s.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim()
      return [namePart, '']
    }

    let depth = 0
    let lpos = -1
    for (let i = rpos; i >= 0; i--) {
      if (s[i] === ')') depth++
      else if (s[i] === '(') { depth--; if (depth === 0) { lpos = i; break } }
    }
    if (lpos >= 0) {
      // Strip nickname parens from name portion, e.g. "Charles (CJ) Palmisano" → "Charles Palmisano"
      const namePart = s.slice(0, lpos).trim().replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim()
      return [namePart, normalizeSchool(s.slice(lpos + 1, rpos))]
    }
  }

  // No closing ')' found — if there's an unclosed '(' strip from it onward
  const pstart = s.lastIndexOf('(')
  if (pstart >= 0) return [s.slice(0, pstart).trim(), '']

  return [s, '']
}

function looksLikeSchool(line: string): boolean {
  if (!line || line.length > 80) return false
  if (/^\d/.test(line.slice(0, 3))) return false
  if (['yes', 'no', 'weight', 'summary', 'stats', 'tw event'].includes(line.toLowerCase())) return false
  if (/ - /.test(line) && /\d{1,2}\/\d{1,2}/.test(line)) return false
  if (line.includes('(') && line.includes(')')) return false
  return /^[A-Za-z'\. &/\-,]+\s*-?\s*$/.test(line)
}

// ── Format detection ──────────────────────────────────────────────────────────

const GIRLS_BOYS_WEIGHT_RE = /^(?:Girls|Boys)\s+(\d{2,3})$/i
// "Varsity 100" / "Varsity 114A" / "Varsity 235B" — TrackWrestling round-results format
// Group 1 = weight digits, Group 2 = optional pool letter (A/B/etc.)
const VARSITY_WEIGHT_RE = /^Varsity\s+(\d{2,3})([A-Za-z])?$/i
const DATE_ONLY_RE = /^\d{1,2}\/\d{1,2}(?:\/\d{2,4})?$/

const ROUND_GROUP_RE = /\(\d+\s*(?:Man|Mats)\)/i
const TW_META_RE = /Teams.*Divisions.*Weights|Team:.*team|Show:.*of \d+|Event Team|Season Team/i
const WEIGHT_RE = /^\d{2,3}$/
// Weight class header formats: plain "106", or "106 - B" / "106 - G" (TrackWrestling CVC/full-bracket format)
const WEIGHT_WITH_GENDER_RE = /^(\d{2,3})\s*-\s*[BG]$/i
// Only accept standalone numbers that match real wrestling weight classes (avoids misreading team standings ranks as weights)
const VALID_WEIGHT_CLASSES = new Set([100, 106, 107, 113, 114, 120, 121, 126, 127, 132, 133, 138, 139, 144, 145, 150, 152, 157, 160, 165, 170, 175, 180, 185, 190, 195, 215, 220, 235, 285])
const GROUP_NOTE_RE = /^(?:this is |here is |start of )?(?:a |the )?(?:separate|different|new|second|next|other) (?:group|event|tournament)\b/i
const BOUT_LINE_RE = /\S - .+\(.+\) (?:over|vs\.?) .+\(/i
const TOURNEY_HEADER_RE = /^(.+?) - (\d{1,2}\/\d{1,2}(?:\/\d{2,4})?(?:\s*-\s*\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)?)$/
const CLEAN_TEXT_LINE_RE = /^\d{2,3} lbs - (?:Finals|Semifinal|Quarterfinal|Round of \d+)/i

function detectFormat(lines: string[], lookahead = 200): 'full_bracket' | 'school_tracking' | 'clean_text' {
  for (const raw of lines.slice(0, lookahead)) {
    const l = cleanLine(raw)
    if (CLEAN_TEXT_LINE_RE.test(l)) return 'clean_text'
    if (['Yes', 'No', 'Weight', 'Summary', 'Stats', 'TW Event'].includes(l)) return 'school_tracking'
    if (ROUND_GROUP_RE.test(l)) return 'full_bracket'
    if (['consolation semifinals', 'consolation quarterfinals', 'championship semifinals', 'round results'].includes(l.toLowerCase())) {
      return 'full_bracket'
    }
  }
  return 'full_bracket'
}

// ── Format A parser ───────────────────────────────────────────────────────────

function parseBoutA(line: string): Omit<ParsedBout, 'weight_class'> | null {
  const dash = line.indexOf(' - ')
  if (dash < 0) return null
  const roundLabel = line.slice(0, dash).trim()
  const rest = line.slice(dash + 3).trim()

  if (/received a bye/i.test(rest)) {
    const byeIdx = rest.search(/received a bye/i)
    const beforeBye = rest.slice(0, byeIdx).trim().replace(/\s+\d+-\d+\s*$/, '').trim()
    const [w1name, w1school] = extractNameSchool(beforeBye)
    if (!w1name) return null
    return { round: roundLabel, wrestler1_name: w1name, wrestler1_school: w1school, wrestler2_name: '', wrestler2_school: '', winner: null, result_type: 'BYE', result_detail: null }
  }

  if (!/\bover\b/i.test(rest)) return null

  const extracted = extractTrailingResult(rest)
  let resultRaw = ''
  let rest2 = rest
  if (extracted) {
    resultRaw = extracted.resultRaw
    rest2 = extracted.rest2
  }

  const trans = rest2.match(/\bwon (?:by|in) .+? over\b/i)
  if (!trans) return null

  const [name1, school1] = extractNameSchool(rest2.slice(0, trans.index))
  const loserAndResult = rest2.slice(trans.index! + trans[0].length)
  let name2: string, school2: string

  // When no trailing-paren result: extract result from text after loser's closing paren,
  // then pass only the "Name (School)" portion to extractNameSchool so the result tokens
  // don't corrupt the name/school parse (WL_SUFFIX_RE inside extractNameSchool could
  // strip digits and leave short tokens that look like name continuations).
  if (!resultRaw) {
    const lastClose = loserAndResult.lastIndexOf(')')
    if (lastClose >= 0) {
      resultRaw = loserAndResult.slice(lastClose + 1).trim()
      ;[name2, school2] = extractNameSchool(loserAndResult.slice(0, lastClose + 1))
    } else {
      ;[name2, school2] = extractNameSchool(loserAndResult)
    }
  } else {
    ;[name2, school2] = extractNameSchool(loserAndResult)
  }

  if (looksLikeBye(name2, school2)) {
    return { round: roundLabel, wrestler1_name: name1, wrestler1_school: school1, wrestler2_name: '', wrestler2_school: '', winner: null, result_type: 'BYE', result_detail: null }
  }
  const [rt, rd] = parseResult(resultRaw)

  return { round: roundLabel, wrestler1_name: name1, wrestler1_school: school1, wrestler2_name: name2, wrestler2_school: school2, winner: 1, result_type: rt, result_detail: rd }
}

function parseFormatA(lines: string[]): [ParsedBout[], ParsedPlacement[]] {
  const bouts: ParsedBout[] = []
  const placements: ParsedPlacement[] = []
  let currentWeight: number | null = null
  let currentBracket = ''  // '' for single-pool, 'A'/'B'/etc. for multi-pool

  const SKIP_LOWER = new Set([
    'consolation semifinals', 'consolation quarterfinals',
    'championship semifinals', 'round results',
    'seventh place', 'fifth place', 'third place', 'first place',
  ])

  for (const raw of lines) {
    const line = cleanLine(raw)
    if (!line) continue
    // "106 - B" / "106 - G" format (TrackWrestling CVC-style full-bracket header)
    const wgm = line.match(WEIGHT_WITH_GENDER_RE)
    if (wgm) { currentWeight = parseInt(wgm[1], 10); currentBracket = ''; continue }
    // "Girls 107" / "Boys 107" format (TrackWrestling bracket copy-paste)
    const gbm = line.match(GIRLS_BOYS_WEIGHT_RE)
    if (gbm && VALID_WEIGHT_CLASSES.has(parseInt(gbm[1], 10))) { currentWeight = parseInt(gbm[1], 10); currentBracket = ''; continue }
    // "Varsity 100" / "Varsity 114A" / "Varsity 235B" format (TrackWrestling round-results copy-paste)
    const vwm = line.match(VARSITY_WEIGHT_RE)
    if (vwm && VALID_WEIGHT_CLASSES.has(parseInt(vwm[1], 10))) {
      currentWeight = parseInt(vwm[1], 10)
      currentBracket = vwm[2] ? vwm[2].toUpperCase() : ''
      continue
    }
    // Plain weight class number — only accept known wrestling weights to avoid misreading team-standings ranks
    if (WEIGHT_RE.test(line) && VALID_WEIGHT_CLASSES.has(parseInt(line, 10))) { currentWeight = parseInt(line, 10); currentBracket = ''; continue }
    if (currentWeight === null) continue
    if (ROUND_GROUP_RE.test(line) || SKIP_LOWER.has(line.toLowerCase())) continue

    const b = parseBoutA(line)
    if (!b) continue
    const bout: ParsedBout = { ...b, weight_class: currentWeight }
    bouts.push(bout)

    const rn = bout.round.toLowerCase().trim()
    if (rn in PLACE_ROUNDS) {
      const [w1, w2] = PLACE_ROUNDS[rn]
      if (bout.winner === 1 && bout.wrestler1_name) {
        placements.push({ weight_class: currentWeight, place: w1, wrestler_name: bout.wrestler1_name, school_name: bout.wrestler1_school, bracket: currentBracket })
      }
      if (bout.wrestler2_name) {
        placements.push({ weight_class: currentWeight, place: w2, wrestler_name: bout.wrestler2_name, school_name: bout.wrestler2_school, bracket: currentBracket })
      }
    }
  }
  return [bouts, placements]
}

// ── Format B parser ───────────────────────────────────────────────────────────

function parseBoutB(line: string): Omit<ParsedBout, 'weight_class'> | null {
  const dash = line.indexOf(' - ')
  if (dash < 0) return null
  let roundLabel = line.slice(0, dash).trim()
  let rest = line.slice(dash + 3).trim()

  // "Varsity - Quarterfinals - Wrestler..." — strip division prefix, use inner round label.
  // "Varsity - Wrestler..." (no inner qualifier) — treat as unlabeled.
  if (/^varsity$/i.test(roundLabel)) {
    if (rest.includes(' - ')) {
      const inner = rest.indexOf(' - ')
      roundLabel = rest.slice(0, inner).trim()
      rest = rest.slice(inner + 3).trim()
    } else {
      roundLabel = 'Unknown'
    }
  }

  if (/received a bye/i.test(rest)) {
    const byeIdx = rest.search(/received a bye/i)
    const beforeBye = rest.slice(0, byeIdx).trim().replace(/\s+\d+-\d+\s*$/, '').trim()
    const [w1name, w1school] = extractNameSchool(beforeBye)
    if (!w1name) return null
    return { round: roundLabel, wrestler1_name: w1name, wrestler1_school: w1school, wrestler2_name: '', wrestler2_school: '', winner: null, result_type: 'BYE', result_detail: null }
  }

  if (!/\bover\b/i.test(rest)) return null

  const extracted = extractTrailingResult(rest)
  const resultRaw = extracted ? extracted.resultRaw : ''
  const rest2     = extracted ? extracted.rest2     : rest

  const overIdx = rest2.toLowerCase().lastIndexOf(' over ')
  if (overIdx < 0) return null

  const [name1, school1] = extractNameSchool(rest2.slice(0, overIdx))
  const [name2, school2] = extractNameSchool(rest2.slice(overIdx + 6))
  if (looksLikeBye(name2, school2)) {
    return { round: roundLabel, wrestler1_name: name1, wrestler1_school: school1, wrestler2_name: '', wrestler2_school: '', winner: null, result_type: 'BYE', result_detail: null }
  }
  const [rt, rd] = parseResult(resultRaw)

  return { round: roundLabel, wrestler1_name: name1, wrestler1_school: school1, wrestler2_name: name2, wrestler2_school: school2, winner: 1, result_type: rt, result_detail: rd }
}

function parseBoutBNoRound(line: string): Omit<ParsedBout, 'weight_class'> | null {
  // Strip division label prefixes that appear without a dash separator (e.g. "Varsity Antar Russell...")
  line = line.replace(/^(?:Varsity|JV|Junior Varsity|Freshman)\s+/i, '').trim()
  if (!/\bover\b/i.test(line) || / - /.test(line)) return null
  if (!line.includes('(') || !line.includes(')')) return null

  const extracted = extractTrailingResult(line)
  const resultRaw = extracted ? extracted.resultRaw : ''
  const rest      = extracted ? extracted.rest2     : line

  const overIdx = rest.toLowerCase().lastIndexOf(' over ')
  if (overIdx < 0) return null

  const [name1, school1] = extractNameSchool(rest.slice(0, overIdx))
  const [name2, school2] = extractNameSchool(rest.slice(overIdx + 6))
  if (!name1 || !name2) return null
  if (looksLikeBye(name2, school2)) {
    return { round: 'Unknown', wrestler1_name: name1, wrestler1_school: school1, wrestler2_name: '', wrestler2_school: '', winner: null, result_type: 'BYE', result_detail: null }
  }
  const [rt, rd] = parseResult(resultRaw)

  return { round: 'Unknown', wrestler1_name: name1, wrestler1_school: school1, wrestler2_name: name2, wrestler2_school: school2, winner: 1, result_type: rt, result_detail: rd }
}

function readFlags(cleaned: string[], idx: number): [string | null, string | null, number] {
  let flag1: string | null = null
  let flag2: string | null = null
  let la = 0
  while (la < 6 && idx < cleaned.length) {
    const fl = cleaned[idx++]
    la++
    if (fl === 'Yes' || fl === 'No') {
      if (!flag1) { flag1 = fl }
      else if (!flag2) { flag2 = fl; break }
    } else if (fl) {
      idx--; break
    }
  }
  return [flag1, flag2, idx]
}

function parseFormatB(lines: string[]): [ParsedBout[], ParsedPlacement[], RawEntry[]] {
  const cleaned = lines.map(cleanLine)
  const rawWithWeight: RawEntry[] = []
  let currentWeight: number | null = null
  let currentBracket = ''
  let currentSchool: string | null = null

  let i = 0
  while (i < cleaned.length) {
    const line = cleaned[i++]
    if (!line) continue
    if (TW_META_RE.test(line)) continue
    if (['Weight', 'Summary', 'Stats', 'TW Event'].includes(line)) continue
    const wgmB = line.match(WEIGHT_WITH_GENDER_RE)
    if (wgmB) { currentWeight = parseInt(wgmB[1], 10); currentBracket = ''; continue }
    const vwmB = line.match(VARSITY_WEIGHT_RE)
    if (vwmB && VALID_WEIGHT_CLASSES.has(parseInt(vwmB[1], 10))) {
      currentWeight = parseInt(vwmB[1], 10)
      currentBracket = vwmB[2] ? vwmB[2].toUpperCase() : ''
      continue
    }
    // a note typed between two pastes ("This is a separate group from here forward"): never a school, and what
    // follows starts fresh (Kyle 2026-12-13, Escape the Rock: two Track events pasted as one)
    if (GROUP_NOTE_RE.test(line)) { currentWeight = null; currentBracket = ''; currentSchool = null; continue }
    // the weight printed on the line above a bout is that bout's weight, whatever the number (another state's 118,
    // 124, 130, 142, 148): it used to be skipped, and the bout was filed under the last weight on our own list
    if (WEIGHT_RE.test(line) && (VALID_WEIGHT_CLASSES.has(parseInt(line, 10)) || BOUT_LINE_RE.test(cleaned.slice(i).find(x => x) ?? ''))) { currentWeight = parseInt(line, 10); currentBracket = ''; continue }

    let bout = parseBoutB(line)
    if (!bout && currentWeight !== null) bout = parseBoutBNoRound(line)

    if (!bout) {
      if (looksLikeSchool(line)) {
        currentSchool = normalizeSchool(line)
        if (currentWeight !== null && !/\bover\b/i.test(line)) { currentWeight = null; currentBracket = '' }
      }
      continue
    }

    const [, flag2, newI] = readFlags(cleaned, i)
    i = newI
    rawWithWeight.push([bout, currentWeight, flag2, currentSchool, currentBracket])
  }

  const anyYes2 = rawWithWeight.some(([, , f]) => f === 'Yes')

  const bouts: ParsedBout[] = []
  // Key: school → "${weight}|${bracket}" → bouts
  const schoolWeightBouts = new Map<string, Map<string, Omit<ParsedBout, 'weight_class'>[]>>()

  for (const [bout, wc, flag2, school, bracket] of rawWithWeight) {
    if (anyYes2 && flag2 !== 'Yes') continue
    if (!wc) continue
    const full: ParsedBout = { ...bout, weight_class: wc }
    bouts.push(full)
    if (school) {
      if (!schoolWeightBouts.has(school)) schoolWeightBouts.set(school, new Map())
      const wmap = schoolWeightBouts.get(school)!
      const wkey = `${wc}|${bracket}`
      if (!wmap.has(wkey)) wmap.set(wkey, [])
      wmap.get(wkey)!.push(bout)
    }
  }

  // Infer placements from last round reached per school per weight.
  //
  // The section header name (e.g. "Christian Brother Academy") may not exactly
  // match the school name in the bout lines ("Christian Brothers Academy") or
  // the header may be a short abbreviation ("Delbarton" vs "Delbarton School").
  // Exact comparison against the header fails, causing trackedSide to default
  // to wrestler1 (the winner), so OOS champions get credited.
  //
  // Fix: identify the tracked school by frequency. The NJ school appears in
  // every bout in the section; each opponent appears only once.
  const placements: ParsedPlacement[] = []
  for (const [school, weightMap] of schoolWeightBouts) {
    // Count every school name that appears across all bouts in this section.
    const freq = new Map<string, number>()
    for (const wbouts of weightMap.values()) {
      for (const b of wbouts) {
        const inc = (n: string) => { if (n) freq.set(n, (freq.get(n) ?? 0) + 1) }
        inc(normalizeSchool(b.wrestler1_school))
        inc(normalizeSchool(b.wrestler2_school))
      }
    }
    // Most-frequent normalized name = the tracked school.
    const trackedNorm = freq.size > 0
      ? [...freq.entries()].sort((a, b) => b[1] - a[1])[0][0]
      : normalizeSchool(school)

    // Recover the original (non-normalized) spelling for the placement record.
    let trackedRaw = school
    for (const wbouts of weightMap.values()) {
      let found = false
      for (const b of wbouts) {
        if (normalizeSchool(b.wrestler1_school) === trackedNorm) { trackedRaw = b.wrestler1_school; found = true; break }
        if (normalizeSchool(b.wrestler2_school) === trackedNorm) { trackedRaw = b.wrestler2_school; found = true; break }
      }
      if (found) break
    }

    for (const [wkey, wbouts] of weightMap) {
      if (!wbouts.length) continue
      const pipe = wkey.indexOf('|')
      const weight = parseInt(wkey.slice(0, pipe), 10)
      const bracket = wkey.slice(pipe + 1)

      const best = wbouts.reduce((a, b) =>
        (ROUND_PRIORITY[b.round.toLowerCase().trim()] ?? 0) > (ROUND_PRIORITY[a.round.toLowerCase().trim()] ?? 0) ? b : a
      )
      // our wrestler's side in the placing bout itself (2026-11-20). It used to be the side the school sat on most
      // often across the weight's bouts — when our wrestler was on the other side in the final, the placement took the
      // opponent's name with our school (Powerade 2025-26: Norwin's Landon Sidun filed 1st for St. Joseph (Montvale)).
      const inBest1 = normalizeSchool(best.wrestler1_school) === trackedNorm
      const inBest2 = normalizeSchool(best.wrestler2_school) === trackedNorm
      const s_w1 = wbouts.filter(b => normalizeSchool(b.wrestler1_school) === trackedNorm).length
      const s_w2 = wbouts.filter(b => normalizeSchool(b.wrestler2_school) === trackedNorm).length
      const trackedSide = inBest1 && !inBest2 ? 1 : inBest2 && !inBest1 ? 2 : s_w1 >= s_w2 ? 1 : 2
      const rn = best.round.toLowerCase().trim()
      const won = best.winner === trackedSide
      const name = trackedSide === 1 ? best.wrestler1_name : best.wrestler2_name

      if (rn in PLACE_FROM_WIN && won) {
        placements.push({ weight_class: weight, place: PLACE_FROM_WIN[rn], wrestler_name: name, school_name: trackedRaw, bracket })
      } else if (rn in PLACE_FROM_LOSS && !won) {
        placements.push({ weight_class: weight, place: PLACE_FROM_LOSS[rn], wrestler_name: name, school_name: trackedRaw, bracket })
      }
    }
  }

  // Direct extraction from explicitly-labeled placement bouts (handles data with no school headers).
  // Scans rawWithWeight (all bouts, not Stats-filtered) because TW frequently marks placement
  // matches Stats=No even though they are unique events. Deduplicates by (weight_class, place)
  // since the same bout appears once per school section.
  const directPlacements: ParsedPlacement[] = []
  const directSeen = new Set<string>()
  for (const [bout, wc, , , bracket] of rawWithWeight) {
    if (!wc) continue
    const rn = bout.round.toLowerCase().trim()
    if (!(rn in PLACE_ROUNDS)) continue
    const [w1, w2] = PLACE_ROUNDS[rn]
    const k1 = `${wc}|${w1}|${bracket}`
    if (bout.winner === 1 && bout.wrestler1_name && !directSeen.has(k1)) {
      directSeen.add(k1)
      directPlacements.push({ weight_class: wc, place: w1, wrestler_name: bout.wrestler1_name, school_name: bout.wrestler1_school, bracket })
    }
    const k2 = `${wc}|${w2}|${bracket}`
    if (bout.wrestler2_name && bout.wrestler2_name.toLowerCase() !== 'unknown' && !directSeen.has(k2)) {
      directSeen.add(k2)
      directPlacements.push({ weight_class: wc, place: w2, wrestler_name: bout.wrestler2_name, school_name: bout.wrestler2_school, bracket })
    }
  }

  // Merge: school-tracking inferences take priority; direct fills any gaps
  const allSeen = new Set(placements.map(p => `${p.weight_class}|${p.place}|${p.bracket}`))
  for (const p of directPlacements) {
    if (!allSeen.has(`${p.weight_class}|${p.place}|${p.bracket}`)) placements.push(p)
  }

  return [bouts, placements, rawWithWeight]
}

// ── Bout-review inference ─────────────────────────────────────────────────────

function nextPow2(n: number): number {
  if (n <= 2) return 2
  let p = 2
  while (p < n) p *= 2
  return p
}

function champRoundNames(bracketSize: number): string[] {
  const n = Math.log2(bracketSize)
  const ordinals = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th']
  const earlyCount = Math.max(0, n - 3)
  const named: string[] = []
  for (let i = 0; i < earlyCount; i++) named.push(`${ordinals[i] ?? (i + 1) + 'th'} Round`)
  if (n >= 3) named.push('Quarterfinals')
  if (n >= 2) named.push('Semifinals')
  named.push('Finals')
  return named
}

function consRoundCount(bracketSize: number): number {
  return Math.max(0, 2 * (Math.log2(bracketSize) - 2))
}

// Standard bracket seeding: seed S at position i is paired with (bracketSize + 1 - S).
// Recursively built so that adjacent pairs represent first-round matchups and the
// structure propagates correctly into consolation.
function buildBracketSlots(n: number): number[] {
  if (n <= 1) return [1]
  if (n === 2) return [1, 2]
  const half = buildBracketSlots(n / 2)
  const result: number[] = []
  for (const s of half) { result.push(s); result.push(n + 1 - s) }
  return result
}

// Simulate a full bracket from seeds and actual bout results.
// Returns a map of boutKey → round name for every bout the simulation can identify.
// Championship path is exact; consolation follows standard alternating structure
// (odd rounds pair within the consolation pool; even rounds absorb the next wave of
// championship losers and interleave with the current consolation pool).
export function inferRoundsFromSeeds(
  weightClass: number,
  entrants: { name: string; school: string; seed: number }[],
  primaryBouts: BoutForReview[],
): Record<string, string> {
  if (entrants.length < 2) return {}

  type W = { name: string; school: string }
  const bracketSize = nextPow2(entrants.length)
  const champSeq = champRoundNames(bracketSize)
  const consCount = consRoundCount(bracketSize)

  const seedToW = new Map<number, W>(entrants.map(e => [e.seed, { name: e.name, school: e.school }]))
  const slots = buildBracketSlots(bracketSize)
  let champPool: (W | null)[] = slots.map(s => seedToW.get(s) ?? null)

  // Strips common school name suffixes so "Pennsauken" matches "Pennsauken Sr High", etc.
  function normSchool(s: string): string {
    return s.toLowerCase().replace(/\s*(high school|sr\.?\s*high|hs)\s*$/i, '').trim()
  }

  const boutLookup = new Map<string, BoutForReview>()
  for (const b of primaryBouts) boutLookup.set(b.key, b)

  // Secondary lookup with normalized school names (handles seedings vs parsed RTF mismatches)
  const boutLookupNorm = new Map<string, BoutForReview>()
  for (const b of primaryBouts) {
    const nk = `${weightClass}|${[`${b.wrestler1_name}|${normSchool(b.wrestler1_school)}`, `${b.wrestler2_name}|${normSchool(b.wrestler2_school)}`].sort().join('|')}`
    boutLookupNorm.set(nk, b)
  }

  // Name-only fallback (school names too divergent) — scoped to weight class so collisions are rare
  const boutLookupNames = new Map<string, BoutForReview>()
  for (const b of primaryBouts) {
    boutLookupNames.set(`${weightClass}|${[b.wrestler1_name, b.wrestler2_name].sort().join('|')}`, b)
  }

  function lookupBout(w1: W, w2: W): BoutForReview | null {
    const k = `${weightClass}|${[`${w1.name}|${w1.school}`, `${w2.name}|${w2.school}`].sort().join('|')}`
    let found = boutLookup.get(k)
    if (found) return found
    const nk = `${weightClass}|${[`${w1.name}|${normSchool(w1.school)}`, `${w2.name}|${normSchool(w2.school)}`].sort().join('|')}`
    found = boutLookupNorm.get(nk)
    if (found) return found
    return boutLookupNames.get(`${weightClass}|${[w1.name, w2.name].sort().join('|')}`) ?? null
  }
  function boutWinner(b: BoutForReview, w1: W, w2: W): W {
    // Use name-only: school comparison is unreliable across seedings vs parsed bout data
    return b.wrestler1_name === w1.name ? w1 : w2
  }

  const result: Record<string, string> = {}
  const champLosers: W[][] = []

  // Championship bracket: walk round by round, track winners and losers
  for (let ri = 0; ri < champSeq.length; ri++) {
    const roundName = champSeq[ri]
    const isLast = ri === champSeq.length - 1
    const nextPool: (W | null)[] = []
    const losers: W[] = []

    for (let i = 0; i < champPool.length; i += 2) {
      const w1 = champPool[i] ?? null
      const w2 = champPool[i + 1] ?? null
      if (!w1 && !w2) { nextPool.push(null); continue }
      if (!w1 || !w2) { nextPool.push(w1 ?? w2); continue }  // bye
      const b = lookupBout(w1, w2)
      if (b) {
        result[b.key] = roundName
        const win = boutWinner(b, w1, w2)
        nextPool.push(win)
        if (!isLast) losers.push(win === w1 ? w2 : w1)
      } else {
        nextPool.push(null)
      }
    }

    champPool = nextPool
    if (!isLast) champLosers.push(losers)
  }

  // Consolation bracket:
  // - Odd rounds  (ci=0,2,4…): pair current consolation pool within itself
  // - Even rounds (ci=1,3,5…): interleave consolation pool with next wave of champ losers
  // champLosers[0]=R1 losers, [1]=R2 losers, ..., [k-2]=SF losers
  let consPool: W[] = champLosers[0] ?? []
  let champLoserIdx = 1

  for (let ci = 0; ci < consCount; ci++) {
    const consName = `Consolation ${ci + 1}`

    if (ci % 2 === 1) {
      const newLosers = champLosers[champLoserIdx++] ?? []
      const combined: W[] = []
      const len = Math.max(consPool.length, newLosers.length)
      for (let i = 0; i < len; i++) {
        if (consPool[i]) combined.push(consPool[i])
        if (newLosers[i]) combined.push(newLosers[i])
      }
      consPool = combined
    }

    const nextCons: W[] = []
    for (let i = 0; i < consPool.length; i += 2) {
      const w1 = consPool[i]
      const w2 = consPool[i + 1]
      if (!w1 && !w2) continue
      if (!w1 || !w2) { nextCons.push(w1 ?? w2); continue }
      const b = lookupBout(w1, w2)
      if (b) {
        result[b.key] = consName
        nextCons.push(boutWinner(b, w1, w2))
      }
    }
    consPool = nextCons
  }

  // 3rd place
  if (consPool.length >= 2) {
    const b = lookupBout(consPool[0], consPool[1])
    if (b) result[b.key] = '3rd Place'
  }

  // Any bout where both wrestlers are seeded but no bracket path connects them = Exhibition
  // Use name-only set since school names may differ between seedings and parsed bout data
  const seededNames = new Set<string>(entrants.map(e => e.name))
  for (const b of primaryBouts) {
    if (b.key in result || b.is_bye) continue
    if (
      seededNames.has(b.wrestler1_name) &&
      seededNames.has(b.wrestler2_name)
    ) {
      result[b.key] = 'Exhibition'
    }
  }

  return result
}

export function getRoundOptions(bracketSize: number): string[] {
  const consCount = consRoundCount(bracketSize)
  const cons = Array.from({ length: consCount }, (_, i) => `Consolation ${i + 1}`)
  return [
    '1st Round', '2nd Round', '3rd Round', '4th Round',
    'Quarterfinals', 'Semifinals', 'Finals',
    '3rd Place', '5th Place', '7th Place',
    ...cons,
    'Consolation Quarterfinals', 'Consolation Semifinals', 'Consolation Finals',
    'Exhibition',
  ]
}

function normalizeTwLabelToVocab(raw: string): string {
  const lower = raw.toLowerCase().trim()
  if (lower.includes('quarterfinal')) return 'Quarterfinals'
  if (lower.includes('semifinal')) return 'Semifinals'
  if (['1st place match', 'finals', 'final', 'first place'].includes(lower)) return 'Finals'
  if (['3rd place match', 'third place', '3rd place'].includes(lower)) return '3rd Place'
  if (['5th place match', 'fifth place', '5th place'].includes(lower)) return '5th Place'
  if (['7th place match', 'seventh place', '7th place'].includes(lower)) return '7th Place'
  let m = lower.match(/^champ\.\s*round\s*(\d+)$/)
  if (m) {
    const ordinals = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th']
    const n = parseInt(m[1], 10)
    return `${ordinals[n - 1] ?? (n + 'th')} Round`
  }
  m = lower.match(/^cons\.\s*round\s*(\d+)$/)
  if (m) return `Consolation ${m[1]}`
  m = lower.match(/^consolation\s*(\d+)$/)
  if (m) return `Consolation ${m[1]}`
  return raw.trim()
}

const PLACEMENT_VOCAB_LOWER = new Set(['1st place match', '3rd place match', '5th place match', '7th place match', 'first place', 'third place', 'fifth place', 'seventh place'])

function isPlacementLabel(label: string | null): boolean {
  return !!label && PLACEMENT_VOCAB_LOWER.has(label.toLowerCase().trim())
}

function boutReviewKey(wc: number, bout: Omit<ParsedBout, 'weight_class'>): string {
  if (bout.result_type === 'BYE') return `${wc}|bye|${bout.wrestler1_name}|${bout.wrestler1_school}`
  return `${wc}|${[`${bout.wrestler1_name}|${bout.wrestler1_school}`, `${bout.wrestler2_name}|${bout.wrestler2_school}`].sort().join('|')}`
}

export function extractBoutsForReview(rawWithWeight: RawEntry[]): BoutForReview[] {
  const master: BoutForReview[] = []
  const primaryByKey = new Map<string, number>()

  for (const [bout, wc, , school] of rawWithWeight as [Omit<ParsedBout, 'weight_class'>, number | null, string | null, string | null, string][]) {
    if (wc === null) continue
    const key = boutReviewKey(wc, bout)
    const isBye = bout.result_type === 'BYE'
    const rawLabel = bout.round?.trim()
    const lowerLabel = rawLabel?.toLowerCase() ?? ''
    const hasLabel = !!rawLabel && lowerLabel !== 'unknown' && lowerLabel !== 'varsity'
    const twLabel = hasLabel ? rawLabel : null

    if (!primaryByKey.has(key)) {
      primaryByKey.set(key, master.length)
      master.push({
        uid: master.length, key, weight_class: wc,
        wrestler1_name: bout.wrestler1_name, wrestler1_school: bout.wrestler1_school,
        wrestler2_name: bout.wrestler2_name, wrestler2_school: bout.wrestler2_school,
        result_type: bout.result_type, result_detail: bout.result_detail,
        is_bye: isBye, section_school: school ?? '',
        tw_label: twLabel, inferred_round: '', inference_confidence: 'weak',
        inference_note: null, is_duplicate: false, bracket_size: 8,
      })
    } else {
      const primary = master[primaryByKey.get(key)!]
      if (!primary.tw_label && twLabel) primary.tw_label = twLabel
      master.push({
        uid: master.length, key, weight_class: wc,
        wrestler1_name: bout.wrestler1_name, wrestler1_school: bout.wrestler1_school,
        wrestler2_name: bout.wrestler2_name, wrestler2_school: bout.wrestler2_school,
        result_type: bout.result_type, result_detail: bout.result_detail,
        is_bye: isBye, section_school: school ?? '',
        tw_label: twLabel, inferred_round: '', inference_confidence: 'weak',
        inference_note: null, is_duplicate: true, bracket_size: 8,
      })
    }
  }

  inferRoundsForReview(master)
  return master
}

function inferRoundsForReview(master: BoutForReview[]): void {
  const weightGroups = new Map<number, BoutForReview[]>()
  for (const b of master) {
    if (!weightGroups.has(b.weight_class)) weightGroups.set(b.weight_class, [])
    weightGroups.get(b.weight_class)!.push(b)
  }

  for (const [, weightBouts] of weightGroups) {
    const wrestlers = new Set<string>()
    for (const b of weightBouts) {
      if (b.is_duplicate || b.is_bye) continue
      if (b.wrestler1_name) wrestlers.add(`${b.wrestler1_name}|${b.wrestler1_school}`)
      if (b.wrestler2_name) wrestlers.add(`${b.wrestler2_name}|${b.wrestler2_school}`)
    }
    const bracketSize = nextPow2(Math.max(wrestlers.size, 2))
    const champSeq = champRoundNames(bracketSize)

    for (const b of weightBouts) b.bracket_size = bracketSize

    const hasAnyLabel = weightBouts.some(b => !b.is_duplicate && b.tw_label !== null)

    // Phase 1: resolve explicit TW labels
    for (const b of weightBouts) {
      if (b.is_duplicate || !b.tw_label) continue
      b.inferred_round = normalizeTwLabelToVocab(b.tw_label)
      b.inference_confidence = 'explicit'
      b.inference_note = null
    }

    // Phase 2: per-wrestler position inference
    // The home wrestler for a primary bout is the one from section_school.
    // Within each school's section TW lists bouts most-recent-first, so index 0 in
    // a wrestler's home-section sequence = their most recent match.
    const homeSeq = new Map<string, BoutForReview[]>()
    for (const b of weightBouts) {
      if (b.is_duplicate || b.is_bye || isPlacementLabel(b.tw_label)) continue
      const homeWrestlerName =
        b.wrestler1_school === b.section_school ? b.wrestler1_name :
        b.wrestler2_school === b.section_school ? b.wrestler2_name : null
      if (!homeWrestlerName) continue
      const hk = `${b.section_school}|${homeWrestlerName}`
      if (!homeSeq.has(hk)) homeSeq.set(hk, [])
      homeSeq.get(hk)!.push(b)
    }

    for (const [hk, wbouts] of homeSeq) {
      // wbouts[0] = most recent match; wbouts[n-1] = first match
      const champAnchors = wbouts.filter(
        b => b.inference_confidence === 'explicit' && champSeq.includes(b.inferred_round),
      )
      const n = wbouts.length

      if (champAnchors.length > 0) {
        for (let pos = 0; pos < n; pos++) {
          const b = wbouts[pos]
          if (b.inference_confidence === 'explicit') continue
          let bestDist = Infinity, bestRound = '', bestNote = ''
          for (let apos = 0; apos < n; apos++) {
            const anchor = wbouts[apos]
            if (anchor.inference_confidence !== 'explicit') continue
            const anchorIdx = champSeq.indexOf(anchor.inferred_round)
            if (anchorIdx < 0) continue
            // pos < apos → more recent than anchor → higher champ index
            const targetIdx = anchorIdx + (apos - pos)
            const dist = Math.abs(apos - pos)
            if (targetIdx >= 0 && targetIdx < champSeq.length && dist < bestDist) {
              bestDist = dist
              bestRound = champSeq[targetIdx]
              const rel = pos < apos ? 'more recent than' : 'earlier than'
              bestNote = `${dist} position${dist !== 1 ? 's' : ''} ${rel} labeled "${anchor.inferred_round}"`
            }
          }
          if (bestRound) {
            b.inferred_round = bestRound
            b.inference_confidence = bestDist <= 2 ? 'inferred' : 'weak'
            b.inference_note = bestNote
          } else {
            b.inferred_round = hasAnyLabel ? 'Consolation 1' : champSeq[0]
            b.inference_confidence = 'weak'
            b.inference_note = 'No championship anchor reachable; may be a consolation bout'
          }
        }
      } else {
        // No anchors: assign rounds by position — most recent (pos 0) = latest round reached
        const deepestIdx = Math.min(n - 1, champSeq.length - 1)
        for (let pos = 0; pos < n; pos++) {
          const b = wbouts[pos]
          if (b.inference_confidence === 'explicit') continue
          const targetIdx = deepestIdx - pos
          b.inferred_round = targetIdx >= 0 ? champSeq[targetIdx] : `Consolation ${-targetIdx}`
          b.inference_confidence = 'weak'
          b.inference_note = hasAnyLabel
            ? "No labeled bouts in this wrestler's section; position-based guess"
            : 'No round labels at this weight; position-based guess'
        }
      }
      // A guess can't put a wrestler in a championship round after he has lost (Blue Devil Classic 2026 106: three
      // unlabeled bouts were guessed quarterfinal, semifinal, final for a wrestler who lost the first two; Kyle
      // 2026-12-13). In the order wrestled, once he has lost, or has a labeled consolation / place bout behind him,
      // an unlabeled bout is a consolation bout, round unknown.
      const home = hk.slice(hk.indexOf('|') + 1)
      let out = false
      for (let pos = n - 1; pos >= 0; pos--) {
        const b = wbouts[pos]
        if (b.inference_confidence !== 'explicit' && out && champSeq.includes(b.inferred_round)) {
          b.inferred_round = 'Consolation 1'
          b.inference_confidence = 'weak'
          b.inference_note = 'No round label, and this wrestler had already lost: a consolation bout, round unknown'
        }
        const homeWon = b.wrestler1_name === home   // the winner is always listed first ("A over B")
        if (!homeWon || (b.inference_confidence === 'explicit' && !champSeq.includes(b.inferred_round))) out = true
      }
    }

    // Byes: assign earliest championship round
    for (const b of weightBouts) {
      if (b.is_duplicate || !b.is_bye || b.inferred_round) continue
      b.inferred_round = champSeq[0] ?? 'Quarterfinals'
      b.inference_confidence = hasAnyLabel ? 'inferred' : 'weak'
      b.inference_note = 'Bye; assumed earliest championship round'
    }

    // Unlabeled placement bouts
    for (const b of weightBouts) {
      if (b.is_duplicate || !isPlacementLabel(b.tw_label) || b.inference_confidence === 'explicit') continue
      b.inferred_round = '3rd Place'
      b.inference_confidence = 'weak'
      b.inference_note = 'Placement match without round label; defaulting to 3rd Place'
    }

    // Phase 3: copy inferred round from primary to duplicates
    const primaryMap = new Map<string, BoutForReview>()
    for (const b of weightBouts) if (!b.is_duplicate) primaryMap.set(b.key, b)
    for (const b of weightBouts) {
      if (!b.is_duplicate) continue
      const primary = primaryMap.get(b.key)
      if (primary) {
        b.inferred_round = primary.inferred_round
        b.inference_confidence = primary.inference_confidence
        b.inference_note = primary.inference_note
      }
    }

    // Phase 4: fallback
    for (const b of weightBouts) {
      if (!b.inferred_round) {
        b.inferred_round = champSeq[0] ?? 'Quarterfinals'
        b.inference_confidence = 'weak'
        b.inference_note = 'Could not determine round'
      }
    }
  }
}

// ── Format C — clean text (e.g. Doc Buchanan) ────────────────────────────────
// Line format:
//   NNN lbs - Finals [#N] NAME (School) over [#N] NAME (School), RESULT
//   NNN lbs - Semifinal|Quarterfinal|Round of N  NAME, School over NAME, School, RESULT
//
// Caller must prepend "Tournament Name - MM/DD/YYYY" so the tournament header
// detector fires; these lines are then the section body.

function stripSeed(s: string): string {
  return s.replace(/^#\d+\s+/, '').trim()
}

function parseCommaNameSchool(raw: string): [string, string] {
  const s = stripSeed(raw).trim()
  const comma = s.indexOf(', ')
  if (comma < 0) return [s, '']
  return [s.slice(0, comma).trim(), s.slice(comma + 2).trim()]
}

function splitResultFromEnd(s: string): [string, string] {
  // Walk backwards through comma-segments to find the one starting with a result token.
  const RESULT_START = /^(?:DEC|TF|F|MD|DQ|M FOR|FOR)\s/i
  const segments = s.split(', ')
  for (let i = segments.length - 1; i >= 1; i--) {
    if (RESULT_START.test(segments[i]) || /^M FOR -/i.test(segments[i])) {
      return [segments.slice(0, i).join(', '), segments[i]]
    }
  }
  const last = s.lastIndexOf(', ')
  if (last >= 0) return [s.slice(0, last), s.slice(last + 2)]
  return [s, '']
}

function parseCleanResult(raw: string): { result_type: string; result_detail: string | null } {
  const r = raw.trim()
  if (/^M FOR/i.test(r) || /^FOR\b/i.test(r)) {
    return { result_type: 'Forfeit', result_detail: null }
  }
  if (/^DQ\b/i.test(r)) {
    return { result_type: 'DQ', result_detail: null }
  }
  if (/^F\s/i.test(r) || r.toUpperCase() === 'F') {
    // F [score] [time] — fall_time is the M:SS token; boutResultToDb reads result_detail as the time
    const rest = r.slice(1).trim()
    const timeMatch = rest.match(/(\d+:\d{2})/)
    return { result_type: 'Fall', result_detail: timeMatch ? timeMatch[1] : null }
  }
  if (/^TF\s/i.test(r)) {
    // TF score time — boutResultToDb extracts both from result_detail
    return { result_type: 'TF', result_detail: r.slice(2).trim() }
  }
  if (/^MD\s/i.test(r)) {
    const scoreMatch = r.slice(2).trim().match(/(\d+-\d+)/)
    return { result_type: 'MD', result_detail: scoreMatch ? scoreMatch[1] : null }
  }
  if (/^DEC\s/i.test(r)) {
    const rest = r.slice(3).trim()
    const scoreMatch = rest.match(/(\d+-\d+)/)
    const detail = scoreMatch ? scoreMatch[1] : null
    // Preserve overtime variants that the site tracks separately
    if (/\bSV\b/i.test(rest))  return { result_type: 'SV-1', result_detail: detail }
    if (/\bUTB\b/i.test(rest)) return { result_type: 'UTB',  result_detail: detail }
    if (/\bTB2\b/i.test(rest)) return { result_type: 'TB-2', result_detail: detail }
    if (/\bTB1\b/i.test(rest)) return { result_type: 'TB-1', result_detail: detail }
    if (/\bOT\b/i.test(rest))  return { result_type: 'SV-1', result_detail: detail }
    return { result_type: 'Dec', result_detail: detail }
  }
  return { result_type: r, result_detail: null }
}

function parseFormatC(lines: string[]): [ParsedBout[], ParsedPlacement[]] {
  const bouts: ParsedBout[] = []
  const placements: ParsedPlacement[] = []

  for (const raw of lines) {
    const line = cleanLine(raw)
    const weightMatch = line.match(/^(\d{2,3}) lbs - (.+)$/)
    if (!weightMatch) continue
    const weight = parseInt(weightMatch[1], 10)
    const rest = weightMatch[2].trim()

    const roundMatch = rest.match(/^(Finals|Semifinal|Quarterfinal|Round of \d+)\s+/i)
    if (!roundMatch) continue
    const roundRaw = roundMatch[1]
    const afterRound = rest.slice(roundMatch[0].length).trim()

    const overMatch = /\bover\b/i.exec(afterRound)
    if (!overMatch) continue
    const winnerRaw = afterRound.slice(0, overMatch.index!).trim()
    const loserResultRaw = afterRound.slice(overMatch.index! + overMatch[0].length).trim()

    let w1: string, s1: string, w2: string, s2: string, resultStr: string

    if (roundRaw.toLowerCase() === 'finals') {
      // NAME (School) format — reuse balanced-paren extractor
      ;[w1, s1] = extractNameSchool(stripSeed(winnerRaw))
      const [loserPart, res] = splitResultFromEnd(loserResultRaw)
      ;[w2, s2] = extractNameSchool(stripSeed(loserPart))
      resultStr = res
    } else {
      // NAME, School format
      ;[w1, s1] = parseCommaNameSchool(winnerRaw)
      const [loserPart, res] = splitResultFromEnd(loserResultRaw)
      ;[w2, s2] = parseCommaNameSchool(loserPart)
      resultStr = res
    }

    if (!w1 || !w2) continue

    const { result_type, result_detail } = parseCleanResult(resultStr)

    bouts.push({
      round: roundRaw,
      wrestler1_name: w1,
      wrestler1_school: s1,
      wrestler2_name: w2,
      wrestler2_school: s2,
      winner: 1,
      result_type,
      result_detail,
      weight_class: weight,
    })

    if (roundRaw.toLowerCase() === 'finals') {
      if (w1) placements.push({ weight_class: weight, place: 1, wrestler_name: w1, school_name: s1, bracket: '' })
      if (w2) placements.push({ weight_class: weight, place: 2, wrestler_name: w2, school_name: s2, bracket: '' })
    }
  }

  return [bouts, placements]
}

// ── Team score block parser (standalone, no RTF context needed) ──────────────

export function parseTeamScoreBlock(text: string): ParsedTeamScore[] {
  const lines = text.split('\n')
  return parseTeamScores(lines).teamScores
}

// ── Team scores ───────────────────────────────────────────────────────────────
// Optional block placed right after the tournament header line (before bout data).
// Supported formats:
//   Team Scores:          ← optional header (case-insensitive)
//   1. West Milford 132.5
//   2. Delbarton 128
//   ...
// Lines matching <1-2 digit place>. <name> <score> are consumed as team scores.
// Everything after the last matching line is returned as the bout section.

const TEAM_SCORES_HEADER_RE = /^team\s*scores?:?$/i
const TEAM_SCORE_LINE_RE = /^(\d{1,2})[\.\)]?\s+(.+?)\s+(\d+(?:\.\d+)?)$/
const PLACE_ONLY_RE = /^(\d{1,2})$/
const SCORE_ONLY_RE = /^(\d+(?:\.\d+)?)$/
// Inline format: all entries on one line — "1 School 137.0 2 School 113.0 ..."
// Lookahead ensures the score is followed by the next place+space or end of string.
const INLINE_TEAM_SCORE_RE = /(\d{1,2})\s+(.+?)\s+(\d+(?:\.\d+)?)(?=\s+\d{1,2}\s|\s*$)/g
// Ordinal+em-dash format: "1st: School — 120" or "19th (tie): School — 22"
// Handles ordinal suffixes (st/nd/rd/th), optional tie notation, em/en dash separator.
const ORDINAL_EM_DASH_SCORE_RE = /^(\d{1,2})\D{0,20}:\s+(.+?)\s+[—–]\s+(\d+(?:\.\d+)?)\s*$/

// Handles inline format where all entries are on one long line:
//   1 Bloomfield 137.0 2 Perth Amboy 113.0 3 Vernon 110.0 ...
function parseTeamScoresInline(line: string): ParsedTeamScore[] | null {
  const scores: ParsedTeamScore[] = []
  const re = new RegExp(INLINE_TEAM_SCORE_RE.source, 'g')
  let m
  while ((m = re.exec(line)) !== null) {
    scores.push({ place: parseInt(m[1], 10), school_name: m[2].trim(), score: parseFloat(m[3]) })
  }
  return scores.length >= 2 ? scores : null
}

// Handles textutil-converted RTF where each standings entry splits across 3 lines:
//   14          ← place
//   WWP - South ← school name
//   33.5        ← score
function parseTeamScoresMultiLine(cleaned: string[]): { teamScores: ParsedTeamScore[]; nextLineIdx: number } | null {
  const scores: ParsedTeamScore[] = []
  let i = 0
  while (i < cleaned.length && !cleaned[i]) i++

  while (i < cleaned.length) {
    const placeLine = cleaned[i]
    if (!placeLine) { i++; continue }
    if (!PLACE_ONLY_RE.test(placeLine)) break

    let j = i + 1
    while (j < cleaned.length && !cleaned[j]) j++
    if (j >= cleaned.length || /^\d/.test(cleaned[j])) break
    const schoolLine = cleaned[j]

    let k = j + 1
    while (k < cleaned.length && !cleaned[k]) k++
    if (k >= cleaned.length || !SCORE_ONLY_RE.test(cleaned[k])) break
    const scoreLine = cleaned[k]

    scores.push({ place: parseInt(placeLine, 10), school_name: schoolLine.trim(), score: parseFloat(scoreLine) })
    i = k + 1
  }

  return scores.length >= 2 ? { teamScores: scores, nextLineIdx: i } : null
}

function parseTeamScores(lines: string[]): { teamScores: ParsedTeamScore[]; boutsSection: string[]; teamScoresStart: number } {
  const cleaned = lines.map(cleanLine)
  const teamScores: ParsedTeamScore[] = []
  let i = 0

  while (i < cleaned.length && !cleaned[i]) i++

  let hasHeader = false
  const headerStart = i
  if (i < cleaned.length && TEAM_SCORES_HEADER_RE.test(cleaned[i])) {
    hasHeader = true
    i++
    while (i < cleaned.length && !cleaned[i]) i++
  }

  if (!hasHeader && (i >= cleaned.length || !TEAM_SCORE_LINE_RE.test(cleaned[i]))) {
    // Try multi-line format. Scores may be preceded by a venue/address block, so scan
    // forward to the first place-number line rather than requiring scores to start immediately.
    let multi: { teamScores: ParsedTeamScore[]; nextLineIdx: number } | null = null
    let multiStart = i
    for (let si = i; si < cleaned.length; si++) {
      if (!cleaned[si] || !PLACE_ONLY_RE.test(cleaned[si])) continue
      const attempt = parseTeamScoresMultiLine(cleaned.slice(si))
      if (attempt) { multi = attempt; multiStart = si; break }
    }
    if (multi) {
      return { teamScores: multi.teamScores, boutsSection: lines.slice(multiStart + multi.nextLineIdx), teamScoresStart: multiStart }
    }
    // Try inline format: all scores on one long line ("1 School 137.0 2 School 113.0 ...")
    for (let si = i; si < cleaned.length; si++) {
      const line = cleaned[si]
      if (!line) continue
      const inline = parseTeamScoresInline(line)
      if (inline) {
        return { teamScores: inline, boutsSection: lines.slice(si + 1), teamScoresStart: si }
      }
    }
    // Try ordinal+em-dash format: "1st: School — 120" (Sam Cali / TW web export style)
    for (let si = i; si < cleaned.length; si++) {
      const line = cleaned[si]
      if (!line) continue
      if (!ORDINAL_EM_DASH_SCORE_RE.test(line)) continue
      const scores: ParsedTeamScore[] = []
      let j = si
      let lastJ = si
      while (j < cleaned.length) {
        const l = cleaned[j]
        if (!l) { j++; continue }
        const om = l.match(ORDINAL_EM_DASH_SCORE_RE)
        if (!om) break
        scores.push({ place: parseInt(om[1], 10), school_name: om[2].trim(), score: parseFloat(om[3]) })
        lastJ = j
        j++
      }
      if (scores.length >= 2) {
        return { teamScores: scores, boutsSection: lines.slice(lastJ + 1), teamScoresStart: si }
      }
      break
    }
    // Try single-line format with forward scan: "1 School Name 120" one per line,
    // preceded by a venue/address block (so the first non-empty line isn't a score line).
    for (let si = i; si < cleaned.length; si++) {
      const line = cleaned[si]
      if (!line) continue
      if (!TEAM_SCORE_LINE_RE.test(line)) continue
      // Found first matching line — collect all consecutive matches
      const scores: ParsedTeamScore[] = []
      let j = si
      while (j < cleaned.length) {
        const l = cleaned[j]
        if (!l) { j++; continue }
        const m = l.match(TEAM_SCORE_LINE_RE)
        if (!m) break
        scores.push({ place: parseInt(m[1], 10), school_name: m[2].trim(), score: parseFloat(m[3]) })
        j++
      }
      if (scores.length >= 2) {
        return { teamScores: scores, boutsSection: lines.slice(j), teamScoresStart: si }
      }
      break
    }
    return { teamScores: [], boutsSection: lines, teamScoresStart: lines.length }
  }

  const scoresStart = hasHeader ? headerStart : i
  while (i < cleaned.length) {
    const line = cleaned[i]
    if (!line) { i++; continue }
    const m = line.match(TEAM_SCORE_LINE_RE)
    if (!m) break
    teamScores.push({ place: parseInt(m[1], 10), school_name: m[2].trim(), score: parseFloat(m[3]) })
    i++
  }

  return { teamScores, boutsSection: lines.slice(i), teamScoresStart: scoresStart }
}

// ── Venue extraction ──────────────────────────────────────────────────────────
// Scans the lines between a tournament header and the first weight/round/bout line
// to find the venue name and address block.

function extractVenueBlock(lines: string[], startIdx: number, endIdx: number): { venue_name: string | null; venue_address: string | null } {
  const STOP_LOWER = new Set(['round results', 'yes', 'no', 'weight', 'summary', 'stats', 'tw event'])
  const vLines: string[] = []
  // TrackWrestling's own page menu, copied along with a results page ("Teams / Divisions / Weights / Wrestlers / Matches /
  // Dashboard" under the event's name): not a venue. Read as one, it had no "NJ" in it, so the event was treated as out
  // of state and every school had to be confirmed (2026-12-14: Lancer Kickoff, Blue Devil Classic, Blue Knight)
  const NAV = new Set(['teams', 'divisions', 'weights', 'wrestlers', 'matches', 'dashboard', 'brackets', 'team scores', 'results'])
  let nav = 0

  for (let i = startIdx; i < endIdx; i++) {
    const line = cleanLine(lines[i])
    if (!line) continue
    if (NAV.has(line.toLowerCase())) { nav++; continue }
    if (STOP_LOWER.has(line.toLowerCase())) break
    if (DATE_ONLY_RE.test(line)) continue  // skip date lines that bleed in from split headers
    if (ROUND_GROUP_RE.test(line) || TW_META_RE.test(line)) break
    if (WEIGHT_RE.test(line) && VALID_WEIGHT_CLASSES.has(parseInt(line, 10))) break
    const vm = line.match(VARSITY_WEIGHT_RE)
    if (vm && VALID_WEIGHT_CLASSES.has(parseInt(vm[1], 10))) break
    const gbm = line.match(GIRLS_BOYS_WEIGHT_RE)
    if (gbm && VALID_WEIGHT_CLASSES.has(parseInt(gbm[1], 10))) break
    if (/\bover\b/i.test(line) && line.includes('(')) break
    vLines.push(line)
  }

  // with the menu there, what is left above it is the event's own name, not a venue
  if (!vLines.length || (nav >= 3 && vLines.length <= 1)) return { venue_name: null, venue_address: null }
  return {
    venue_name: vLines[0],
    venue_address: vLines.slice(1).join(', ') || null,
  }
}

// ── Top-level ─────────────────────────────────────────────────────────────────

// "Buena, NJ 08310" — the last line of a venue address
const ADDRESS_LINE_RE = /,\s*[A-Z]{2}\.?\s+\d{5}(?:-\d{4})?\s*$/

export function parseRtfText(text: string, only?: string): ParsedTournament[] {
  const lines = text.split('\n')
  const cleaned = lines.map(cleanLine)
  const starts: Array<[number, string, string]> = []
  const seenNames = new Set<string>()
  // Per-team TW exports repeat the tournament header once per school section.
  // Track extra section start indices so we can process each school's section
  // separately and merge the results instead of collapsing all sections into one.
  const extraSectionStarts = new Map<string, number[]>()

  for (let i = 0; i < cleaned.length; i++) {
    const line = cleaned[i]

    // Explicit "Name - Date" header
    const m = line.match(TOURNEY_HEADER_RE)
    if (m) {
      const name = m[1].trim()
      const nameKey = name.toLowerCase()
      if (!seenNames.has(nameKey)) {
        starts.push([i, name, m[2].trim()])
        seenNames.add(nameKey)
      } else {
        if (!extraSectionStarts.has(nameKey)) extraSectionStarts.set(nameKey, [])
        extraSectionStarts.get(nameKey)!.push(i)
      }
      continue
    }

    // "Name\nDate" split header: tournament name on one line, date on next non-empty line.
    // Handles TrackWrestling bracket copy-paste format.
    if (line && line.length >= 5 && line.length <= 120 &&
        !seenNames.has(line.toLowerCase()) &&
        !TW_META_RE.test(line) && !WEIGHT_RE.test(line) &&
        !line.includes('(') && !/\bover\b/i.test(line)) {
      const nextNonEmpty = cleaned.slice(i + 1, i + 4).find(l => l)
      if (nextNonEmpty && DATE_ONLY_RE.test(nextNonEmpty)) {
        const combined = `${line} - ${nextNonEmpty}`
        const cm = combined.match(TOURNEY_HEADER_RE)
        if (cm) {
          starts.push([i, cm[1].trim(), cm[2].trim()])
          seenNames.add(cm[1].trim().toLowerCase())
          continue
        }
      }
    }

    // Plain name header: no date, but immediately followed by TW navigation block.
    // Handles TrackWrestling copy-paste where the title line has no " - date" suffix.
    // seenNames prevents firing on Format B repetitions where the tournament name
    // appears before every school's data block (each followed by a TW nav line).
    // The venue's "City, ST 12345" line can sit right above the nav block too — it
    // is part of the header above, never a tournament (Cape Atlantic League 2026).
    if (line && line.length >= 5 && line.length <= 120 &&
        !ADDRESS_LINE_RE.test(line) &&
        !seenNames.has(line.toLowerCase()) &&
        !TW_META_RE.test(line) && !WEIGHT_RE.test(line) &&
        !line.includes('(') && !/\bover\b/i.test(line)) {
      for (let j = i + 1; j < Math.min(i + 5, cleaned.length); j++) {
        const next = cleaned[j]
        if (!next) continue
        if (TW_META_RE.test(next)) {
          starts.push([i, line, ''])
          seenNames.add(line.toLowerCase())
        }
        break
      }
    }
  }

  const results: ParsedTournament[] = []
  for (let idx = 0; idx < starts.length; idx++) {
    const [lineIdx, name, dateRaw] = starts[idx]
    if (only && !name.toLowerCase().includes(only.toLowerCase())) continue

    const nextStart = idx + 1 < starts.length ? starts[idx + 1][0] : lines.length
    const extras = extraSectionStarts.get(name.toLowerCase()) ?? []

    if (extras.length === 0) {
      // ── Single-section tournament (normal case) ──────────────────────────────
      const rawSection = lines.slice(lineIdx + 1, nextStart)
      const { teamScores, boutsSection: section, teamScoresStart } = parseTeamScores(rawSection)
      const fmt = detectFormat(section)
      let bouts: ParsedBout[], placements: ParsedPlacement[], boutsForReview: BoutForReview[] | undefined
      if (fmt === 'clean_text') {
        ;[bouts, placements] = parseFormatC(section)
      } else if (fmt === 'full_bracket') {
        ;[bouts, placements] = parseFormatA(section)
      } else {
        const [b, p, raw] = parseFormatB(section)
        bouts = b; placements = p
        boutsForReview = extractBoutsForReview(raw)
      }

      // Venue: scan rawSection from 0 up to where team scores begin (or the full
      // section when there are no team scores). extractVenueBlock's own break
      // conditions stop it before the first weight class / bout line.
      const { venue_name, venue_address } = extractVenueBlock(rawSection, 0, teamScoresStart)

      results.push({
        name,
        date_raw: dateRaw,
        source_format: fmt === 'clean_text' ? 'full_bracket' : fmt,
        bout_count: bouts.length,
        placement_count: placements.length,
        team_score_count: teamScores.length,
        bouts,
        placements,
        team_scores: teamScores,
        bouts_for_review: boutsForReview,
        venue_name,
        venue_address,
      })
    } else {
      // ── Per-team TW export: process each school section independently ─────────
      // Each section has its own Yes/No tracking flags that only make sense for
      // that school. Collapsing all sections confuses the anyYes2 filter in
      // parseFormatB and causes ~half the bouts to be dropped.
      const allSectionStarts = [lineIdx, ...extras].sort((a, b) => a - b)
      const allBouts: ParsedBout[] = []
      const allPlacements: ParsedPlacement[] = []
      let teamScores: ParsedTeamScore[] = []
      let resultFmt: 'full_bracket' | 'school_tracking' = 'school_tracking'
      let venue_name: string | null = null
      let venue_address: string | null = null

      for (let si = 0; si < allSectionStarts.length; si++) {
        const sectionStart = allSectionStarts[si]
        const sectionEnd = si + 1 < allSectionStarts.length ? allSectionStarts[si + 1] : nextStart
        const sectionLines = lines.slice(sectionStart + 1, sectionEnd)
        const { teamScores: ts, boutsSection, teamScoresStart } = parseTeamScores(sectionLines)

        if (si === 0) {
          teamScores = ts
          const vb = extractVenueBlock(sectionLines, 0, teamScoresStart)
          venue_name = vb.venue_name
          venue_address = vb.venue_address
        }

        const sectionFmt = detectFormat(boutsSection)
        // Use the first section that is actually a bout section (not the venue/scores preamble)
        if (resultFmt === 'school_tracking' && sectionFmt !== 'school_tracking') { /* keep */ }
        else if (sectionFmt !== 'full_bracket' || si === 0) {
          resultFmt = sectionFmt === 'clean_text' ? 'full_bracket' : sectionFmt
        }

        let sectionBouts: ParsedBout[], sectionPlacements: ParsedPlacement[]
        if (sectionFmt === 'clean_text') {
          ;[sectionBouts, sectionPlacements] = parseFormatC(boutsSection)
        } else if (sectionFmt === 'full_bracket') {
          ;[sectionBouts, sectionPlacements] = parseFormatA(boutsSection)
        } else {
          const [b, p] = parseFormatB(boutsSection)
          sectionBouts = b; sectionPlacements = p
        }
        allBouts.push(...sectionBouts)
        allPlacements.push(...sectionPlacements)
      }

      // Deduplicate bouts: same wrestlers + weight + normalized round + full result fingerprint.
      // Using normalizeRound prevents "3rd Place Match" vs "Third Place" from producing two DB rows.
      // Including result_type+detail prevents dropping genuinely different bouts that share the same
      // wrestlers and round (e.g., same pair meeting twice in a round-robin or data quirk).
      const boutSeen = new Set<string>()
      const bouts = allBouts.filter(b => {
        const key = `${b.weight_class}|${normalizeRound(b.round)}|${b.result_type}|${b.result_detail ?? ''}|${[
          `${b.wrestler1_name}|${b.wrestler1_school}`,
          `${b.wrestler2_name}|${b.wrestler2_school}`,
        ].sort().join('|')}`
        if (boutSeen.has(key)) return false
        boutSeen.add(key); return true
      })

      // Deduplicate placements
      const placSeen = new Set<string>()
      const placements = allPlacements.filter(p => {
        const key = `${p.weight_class}|${p.place}|${p.wrestler_name}|${p.school_name}`
        if (placSeen.has(key)) return false
        placSeen.add(key); return true
      })

      results.push({
        name,
        date_raw: dateRaw,
        source_format: resultFmt,
        bout_count: bouts.length,
        placement_count: placements.length,
        team_score_count: teamScores.length,
        bouts,
        placements,
        team_scores: teamScores,
        venue_name,
        venue_address,
      })
    }
  }
  return results
}

// ── Date parsing ──────────────────────────────────────────────────────────────

export function parseDateRange(dateRaw: string, year: number): [string, string | null] {
  const m = dateRaw.match(/(\d{1,2})\/(\d{1,2})(?:\s*[-–]\s*(\d{1,2})\/(\d{1,2}))?/)
  if (!m) return [`${year}-01-01`, null]
  const yearOverride = dateRaw.match(/\b(20\d{2})\b/)
  const y = yearOverride ? parseInt(yearOverride[1], 10) : year
  const [, m1, d1, m2, d2] = m
  const start = `${y}-${m1.padStart(2, '0')}-${d1.padStart(2, '0')}`
  const end = m2 ? `${y}-${m2.padStart(2, '0')}-${d2.padStart(2, '0')}` : start
  return [start, end]
}

// ── Fall time → seconds ───────────────────────────────────────────────────────

export function parseTime(s: string): number | null {
  const m = s.trim().match(/^(\d+):(\d{2})$/)
  return m ? parseInt(m[1], 10) * 60 + parseInt(m[2], 10) : null
}

function parseScore(scoreStr: string | null): [number | null, number | null] {
  if (!scoreStr) return [null, null]
  const m = scoreStr.match(/^(\d+)-(\d+)$/)
  return m ? [parseInt(m[1], 10), parseInt(m[2], 10)] : [null, null]
}

export function boutResultToDb(resultType: string, resultDetail: string | null): {
  db_type: string | null
  db_detail: string | null
  fall_time_seconds: number | null
  result_time_estimated: boolean
  winner_score: number | null
  loser_score: number | null
  winner: 1 | null
} {
  const rt = (resultType ?? '').trim()
  if (!rt || rt.toUpperCase() === 'BYE') return { db_type: null, db_detail: null, fall_time_seconds: null, result_time_estimated: false, winner_score: null, loser_score: null, winner: null }
  if (rt.toUpperCase() === 'DFF') return { db_type: 'DFF', db_detail: null, fall_time_seconds: null, result_time_estimated: false, winner_score: null, loser_score: null, winner: null }
  if (rt.toLowerCase() === 'fall') {
    const timeSecs = resultDetail ? parseTime(resultDetail) : null
    const estimated = !timeSecs
    return { db_type: 'Fall', db_detail: null, fall_time_seconds: estimated ? 360 : timeSecs, result_time_estimated: estimated, winner_score: null, loser_score: null, winner: 1 }
  }
  if (rt.toUpperCase() === 'TF') {
    const detail = (resultDetail ?? '').trim()
    const timeMatch = detail.match(/(\d+:\d{2})/)
    const scoreMatch = detail.match(/(\d+-\d+)/)
    const timeSecs = timeMatch ? parseTime(timeMatch[1]) : null
    const estimated = !timeSecs
    const [ws, ls] = parseScore(scoreMatch?.[1] ?? null)
    return {
      db_type: 'TF',
      db_detail: scoreMatch ? scoreMatch[1] : null,
      fall_time_seconds: estimated ? 360 : timeSecs,
      result_time_estimated: estimated,
      winner_score: ws,
      loser_score: ls,
      winner: 1,
    }
  }
  // Dec, MD, and any other scored result — result_detail is the score string e.g. "5-2"
  const [ws, ls] = parseScore(resultDetail)
  return { db_type: rt, db_detail: resultDetail, fall_time_seconds: null, result_time_estimated: false, winner_score: ws, loser_score: ls, winner: 1 }
}
