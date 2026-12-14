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

// The "How to score" course (src/app/how-to-score). COURSE_LIVE: the link shows on the tool. COURSE_REQUIRED: a school
// or parent scorer has to finish it once before scoring. Both wait for Kyle's OK on the course itself.
export const COURSE_PATH = '/how-to-score'
export const COURSE_LIVE = false
export const COURSE_REQUIRED = false
