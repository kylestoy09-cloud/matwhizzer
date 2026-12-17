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
// forfeit / DQ / default, 5 tech fall, 4 major, 3 decision). A team point deduction is a line of its own after the
// bouts, in parentheses with the team's code first: "(ATCI Unsportmanlike Conduct at 150 -1.0)".
import type { ParsedMeet, ParsedMatch, ParsedDeduction } from './parseDualMeet'

// The first line of a dual. Track writes it more than one way ("A vs. B on 12/12/2026." and, from 2026-12-15,
// "SHAWNEE @ CHERRY HILL WEST ON 12/15/2026."), so it is read by its ending alone: any line that closes with
// "on <date>". The teams come from the score line, and a block with no score line and bouts is dropped below.
const HEAD = /^\S.*\s+on\s+(\d{1,2}\/\d{1,2}\/\d{4})\.?\s*$/i
const SCORE = /^(.+?)\s+\(([^()]+)\)\s+(\d+(?:\.\d+)?)\s+(.+?)\s+\(([^()]+)\)\s+(\d+(?:\.\d+)?)\s*$/
const BOUT = /^(\d{2,3})\s*:\s*(.+)$/
const DEDUCT = /^\(\s*(\S+)\s+(.+?)\s+(-?\d+(?:\.\d+)?)\s*\)\s*$/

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
    // nothing before the group: a wrestler Track left unnamed ("over   (COLL) (M. For.)", 2026-12-16) — no name, the
    // code alone. It used to come back as a wrestler named "(COLL)" for the review to match.
    else if (s[i] === '(' && --depth === 0) return { name: s.slice(0, i).trim(), code: s.slice(i + 1, close).trim() || null }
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
    const date = HEAD.exec(block[0])![1]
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
      const unknown = !lo.name || /^unknown$/i.test(lo.name)
      // a medical forfeit with no wrestler named for the losing side is a forfeit: the team gave up the weight, no
      // individual lost (Kyle 2026-12-16: "i think the medical forfeit was an actual forfeit… a team thing not an
      // individual"). Saved exactly as every other forfeit is (For, the winner alone).
      if (unknown && /^(m\.?\s*for|mff)/i.test(r.resultType)) r.resultType = 'For'
      const forfeit = r.resultType === 'For'
      const t1 = w.code === code1 ? r.pts : 0, t2 = w.code === code2 ? r.pts : 0
      matches.push({
        weightClass, winnerName: w.name.replace(/^(?:varsity|jv|junior varsity|freshman)\s*-?\s*/i, '') || null, winnerSchoolRaw: school(w.code),
        loserName: forfeit || !lo.name ? null : lo.name, loserSchoolRaw: forfeit || unknown ? null : school(lo.code),
        resultType: r.resultType, resultDetail: r.resultDetail, team1Points: t1, team2Points: t2,
        isDoubleForfeit: r.resultType === 'Double Forfeit', isForfeitWin: forfeit,
      })
    }
    if (!matches.length) return
    // team point changes: "(CODE what happened -1.0)", for one of the two teams
    const deductions: ParsedDeduction[] = []
    for (const l of block) {
      const d = DEDUCT.exec(l.trim())
      if (!d || (d[1] !== code1 && d[1] !== code2)) continue
      const pts = Number(d[3])
      if (pts) deductions.push({ label: d[2].trim(), team1Points: d[1] === code1 ? pts : 0, team2Points: d[1] === code2 ? pts : 0 })
    }
    const key = `${team1}|${team2}|${date}`
    const meet: ParsedMeet = { rawText: block.join('\n').trim(), date, team1Name: team1, team2Name: team2, team1Score: Number(sc[3]), team2Score: Number(sc[6]), matches, deductions }
    if (seen.has(key)) meet.isDuplicate = true
    seen.add(key)
    meets.push(meet)
  })
  return meets
}

const GIRLS_ONLY = new Set([100, 107, 114, 145, 152, 185, 235]), BOYS_ONLY = new Set([106, 113, 144, 150, 157, 175, 190, 215, 285])
/** what emailed_results keeps about an email's text: a dual and its summary, or 'other' */
export function emailedFields(body: string) {
  const m = parseTrackEmail(body)[0]
  const ws = (m?.matches ?? []).map(x => x.listedWeight ?? x.weightClass)
  const gender = ws.some(w => GIRLS_ONLY.has(w)) ? 'F' as const : ws.some(w => BOYS_ONLY.has(w)) ? 'M' as const : null
  const [mm, dd, yy] = (m?.date ?? '').split('/')
  return {
    meet: m ?? null, gender,
    row: {
      kind: m ? 'dual' : 'other', gender: m ? gender : null, track_dual_id: m ? trackDualId(body) : null,
      meet_date: m && yy ? `${yy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}` : null,
      team1: m?.team1Name ?? null, team2: m?.team2Name ?? null, team1_score: m?.team1Score ?? null, team2_score: m?.team2Score ?? null, bouts: m?.matches.length ?? null,
    },
  }
}

/** two emails carry the same result: same teams, score and bouts (the links at the foot differ on every send) */
export const sameResult = (a: ParsedMeet | null | undefined, b: ParsedMeet | null | undefined) =>
  !!a && !!b && JSON.stringify([a.date, a.team1Name, a.team2Name, a.team1Score, a.team2Score, a.matches, a.deductions]) === JSON.stringify([b.date, b.team1Name, b.team2Name, b.team1Score, b.team2Score, b.matches, b.deductions])

/** the dual's TrackWrestling id, from the link at the foot of the email */
export const trackDualId = (text: string) => /[?&]dualId=(\d+)/.exec(text)?.[1] ?? null
