// A TrackWrestling dual result as it arrives by email (Kyle 2026-12-12: schools have started sending results to
// info@matwhizzer.com). The email's text, pasted into the Dual Result Import or read from the inbox:
//
//   Red Bank Regional vs. Perth Amboy @ Quad@ Perth Amboy- Sayreville, Spotswood, Red Bank Regional on 12/12/2026.
//
//   Perth Amboy (PEAM) 46.0 Red Bank Regional (RBR) 28.0
//   106: Keury Perez (PEAM) over Cody Ruland (RBR) (Fall 3:24)
//   ...
//   https://www.trackwrestling.com/tw/seasons/LoadBalance.jsp?pageName=DualMatches.jsp&dualId=12938150132
//
// The bout lines carry team codes; the score line says which school each code is, so every bout is given its
// school's full name. The email prints no team points per bout: they are the standard ones for the result (6 fall /
// forfeit / DQ / default, 5 tech fall, 4 major, 3 decision). A team deduction isn't in the email, so the printed team
// score stays the meet's score and the importer's own check shows a difference.
import type { ParsedMeet, ParsedMatch } from './parseDualMeet'

const HEAD = /^(.+?)\s+vs\.\s+(.+?)\s+on\s+(\d{1,2}\/\d{1,2}\/\d{4})\.?\s*$/
const SCORE = /^(.+?)\s+\(([^()]+)\)\s+(\d+(?:\.\d+)?)\s+(.+?)\s+\(([^()]+)\)\s+(\d+(?:\.\d+)?)\s*$/
const BOUT = /^(\d{2,3})\s*:\s*(.+)$/

function result(s: string): { resultType: string; resultDetail: string | null; pts: number } {
  s = s.trim()
  const rest = (re: RegExp) => s.replace(re, '').trim() || null
  if (/^fall/i.test(s)) return { resultType: 'Fall', resultDetail: rest(/^fall\s*/i), pts: 6 }
  if (/^md/i.test(s)) return { resultType: 'MD', resultDetail: rest(/^md\s*/i), pts: 4 }
  if (/^tf/i.test(s)) return { resultType: 'TF', resultDetail: rest(/^tf[-\d.]*\s*/i), pts: 5 }
  if (/^sv-?1/i.test(s)) return { resultType: 'SV-1', resultDetail: rest(/^sv-?1\s*/i), pts: /fall/i.test(s) ? 6 : 3 }
  if (/^utb/i.test(s)) return { resultType: 'UTB', resultDetail: rest(/^utb\s*/i), pts: 3 }
  if (/^tb-?\d/i.test(s)) return { resultType: s.split(/\s+/)[0], resultDetail: rest(/^tb-?\d\s*/i), pts: /fall/i.test(s) ? 6 : 3 }
  if (/^mffl/i.test(s)) return { resultType: 'MFFL', resultDetail: null, pts: 6 }
  if (/^dec/i.test(s)) return { resultType: 'Dec', resultDetail: rest(/^dec\s*/i), pts: 3 }
  if (/^for/i.test(s)) return { resultType: 'For', resultDetail: null, pts: 6 }
  if (/^double\s*forfeit/i.test(s)) return { resultType: 'Double Forfeit', resultDetail: null, pts: 0 }
  return { resultType: s, resultDetail: null, pts: /^(dq|inj|def|m\.?\s*for)/i.test(s) ? 6 : 0 }
}

// "First (Nick) Last (CODE)" → name and code; the last parenthesis group is the code
function nameCode(s: string): { name: string; code: string | null } {
  const close = s.lastIndexOf(')')
  if (close !== s.trimEnd().length - 1) return { name: s.trim(), code: null }
  let depth = 0
  for (let i = close; i >= 0; i--) {
    if (s[i] === ')') depth++
    else if (s[i] === '(' && --depth === 0) return i > 0 ? { name: s.slice(0, i).trim(), code: s.slice(i + 1, close).trim() || null } : { name: s.trim(), code: null }
  }
  return { name: s.trim(), code: null }
}

/** every emailed dual in the text (none when the text isn't one) */
export function parseTrackEmail(raw: string): ParsedMeet[] {
  const lines = raw.replace(/ /g, ' ').split(/\r?\n/).map(l => l.replace(/^[>\s]+/, '').trimEnd())   // "> " = a forwarded email's quote marks
  const starts = lines.flatMap((l, i) => (HEAD.test(l) ? [i] : []))
  const meets: ParsedMeet[] = []
  const seen = new Set<string>()
  starts.forEach((at, n) => {
    const block = lines.slice(at, starts[n + 1] ?? lines.length)
    const date = HEAD.exec(block[0])![3]
    const sc = block.map(l => SCORE.exec(l)).find(Boolean)
    if (!sc) return
    const team1 = sc[1].trim(), code1 = sc[2].trim(), team2 = sc[4].trim(), code2 = sc[5].trim()
    const school = (code: string | null) => (code == null ? null : code === code1 ? team1 : code === code2 ? team2 : code)
    const matches: ParsedMatch[] = []
    for (const l of block) {
      const b = BOUT.exec(l)
      if (!b) continue
      const weightClass = Number(b[1]), s = b[2].trim()
      if (/^extra\b/i.test(s)) continue
      const none = { weightClass, winnerName: null, winnerSchoolRaw: null, loserName: null, loserSchoolRaw: null, resultDetail: null, team1Points: 0, team2Points: 0 }
      if (/^double\s+forfeit/i.test(s)) { matches.push({ ...none, resultType: 'Double Forfeit', isDoubleForfeit: true, isForfeitWin: false }); continue }
      const over = s.search(/\sover\s/i)
      if (over < 0) continue
      const w = nameCode(s.slice(0, over)), after = s.slice(over).replace(/^\sover\s+/i, '').trim()
      // the result is the last parenthesis group ("(SV-1 (Fall) 6:30)" is one group); what is before it is the loser
      const res = nameCode(after)
      const r = result(res.code ?? after)
      const lo = res.code != null ? nameCode(res.name) : { name: '', code: null }
      const forfeit = r.resultType === 'For'
      const unknown = !lo.name || /^unknown$/i.test(lo.name)
      const t1 = w.code === code1 ? r.pts : 0, t2 = w.code === code2 ? r.pts : 0
      matches.push({
        weightClass, winnerName: w.name.replace(/^(?:varsity|jv|junior varsity|freshman)\s*-?\s*/i, '') || null, winnerSchoolRaw: school(w.code),
        loserName: forfeit || !lo.name ? null : lo.name, loserSchoolRaw: forfeit || unknown ? null : school(lo.code),
        resultType: r.resultType, resultDetail: r.resultDetail, team1Points: t1, team2Points: t2,
        isDoubleForfeit: r.resultType === 'Double Forfeit', isForfeitWin: forfeit,
      })
    }
    if (!matches.length) return
    const key = `${team1}|${team2}|${date}`
    const meet: ParsedMeet = { rawText: block.join('\n').trim(), date, team1Name: team1, team2Name: team2, team1Score: Number(sc[3]), team2Score: Number(sc[6]), matches, deductions: [] }
    if (seen.has(key)) meet.isDuplicate = true
    seen.add(key)
    meets.push(meet)
  })
  return meets
}

/** the dual's TrackWrestling id, from the link at the foot of the email */
export const trackDualId = (text: string) => /[?&]dualId=(\d+)/.exec(text)?.[1] ?? null
