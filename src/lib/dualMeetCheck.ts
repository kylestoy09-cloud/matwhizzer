// Does a pasted dual meet add up? (Kyle 2026-11-30: "we need to make sure info isn't silently slipping through the
// cracks".) The bouts read from the paste plus its team point deductions must equal the meet's final score. When they
// don't, bouts were missed (5 boys meets from 2025-26 were saved with no bouts after the reader mis-took a deduction
// line), or the paste holds the other side's bouts (a girls meet in a boys paste reads 5 bouts). The import review
// shows each such meet in red and won't import it until it is skipped or marked "import anyway" (the final score itself
// can be wrong on the source); the import routes refuse it too. Same rule as scripts/integrity_check.mts
// ("final score differs from bout points"), including the criteria tiebreak point.

type Pts = { team1Points: number; team2Points: number }
export type MeetForCheck = { team1Score: number; team2Score: number; matches: Pts[]; deductions?: Pts[] }

/** null when the meet adds up; otherwise what the bouts (with deductions) add up to */
export function scoreOff(m: MeetForCheck): { bouts: [number, number]; boutCount: number } | null {
  const sum = (xs: Pts[] | undefined, k: keyof Pts) => (xs ?? []).reduce((a, x) => a + (Number(x[k]) || 0), 0)
  const p1 = sum(m.matches, 'team1Points') + sum(m.deductions, 'team1Points')
  const p2 = sum(m.matches, 'team2Points') + sum(m.deductions, 'team2Points')
  // a dual tied on bouts is settled by criteria: the winner's score carries 1 extra point
  const tiebreak = p1 === p2 && ((m.team1Score === p1 + 1 && m.team2Score === p2) || (m.team2Score === p2 + 1 && m.team1Score === p1))
  if (tiebreak || (p1 === m.team1Score && p2 === m.team2Score)) return null
  return { bouts: [p1, p2], boutCount: m.matches.length }
}
