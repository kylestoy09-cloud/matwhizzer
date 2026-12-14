// The score tool's ways of scoring: the ONE list (Kyle 2026-12-14: "there will always be one version of the score tool
// and we should build and modify it there"). Everything that names a mode reads it from here: the tool's picker, the
// Settings page, the logins and the save step. scripts/check-one-score-tool.mjs fails the build on a second list.
export type ScoreMode = 'clock' | 'estimate' | 'stats' | 'final'

/** label, and one line on what it does */
export const SCORE_MODE_INFO: [ScoreMode, string, string][] = [
  ['clock', 'Running clock', 'Run the match clock; every score takes the time on it.'],
  ['estimate', 'Time estimates', 'No clock; each score asks which 30 seconds it came in.'],
  ['stats', 'Stats only', 'Log takedowns, escapes and the rest with no times.'],
  ['final', 'Final score only', 'Just the result and score of each bout.'],
]
export const SCORE_MODES: ScoreMode[] = SCORE_MODE_INFO.map(m => m[0])
export const DEFAULT_SCORE_MODE: ScoreMode = 'estimate'
export const asScoreMode = (v: unknown): ScoreMode => (SCORE_MODES.includes(v as ScoreMode) ? v as ScoreMode : DEFAULT_SCORE_MODE)
/** the modes that keep a time for each action (they get the First Attack buttons) */
export const modeHasTimes = (m: ScoreMode) => m === 'clock' || m === 'estimate'

/** the log entry a first attack leaves: no points, the wrestler and when (Kyle 2026-12-14) */
export const FIRST_ATTACK = 'First Attack'

// Whizzer Scoring 101, the course (src/app/whizzer-scoring-101; /how-to-score forwards to it). COURSE_LIVE: the link shows on the tool. COURSE_REQUIRED: a
// school account has to finish it once before scoring (the tool sends them to it). An approved PARENT is held to it
// separately and always: no Live Scoring tab and no scoring until it is done (src/lib/auth/parentScorer.ts).
// On since 2026-12-14, when Kyle set the approval process: approve → message with the course link → course → accept.
export const COURSE_PATH = '/whizzer-scoring-101'
export const COURSE_LIVE = true
export const COURSE_REQUIRED = true
