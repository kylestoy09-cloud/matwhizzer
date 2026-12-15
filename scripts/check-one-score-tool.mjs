// Build check: ONE score tool (Kyle 2026-12-14: "there will always be one version of the score tool and we should
// build and modify it there").
//   1. The scoring pad (LiveScoringPanel) is only put on a page by the score tool itself: ScoreTool.tsx (one bout),
//      LiveDual.tsx (a whole dual) and the How to score course, which drives the same pad.
//   2. The list of scoring modes is written once, in src/lib/scoreModes.ts.
//   3. The course finds the tool's buttons by their words: each word it clicks must still be in the tool.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const walk = d => readdirSync(d).flatMap(n => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p] })
const files = walk('src').filter(p => /\.(ts|tsx)$/.test(p))
const ALLOWED = new Set(['src/components/matchcard/LiveScoringPanel.tsx', 'src/components/matchcard/ScoreTool.tsx', 'src/components/matchcard/LiveDual.tsx', 'src/app/whizzer-scoring-101/ScoreCourse.tsx'])
const bad = []
for (const f of files) {
  const s = readFileSync(f, 'utf8')
  if (!ALLOWED.has(f) && /<LiveScoringPanel\b/.test(s)) bad.push(`${f}: puts the scoring pad on a page directly. Use ScoreTool (one bout) or LiveScorer (a dual).`)
  if (f !== 'src/lib/scoreModes.ts' && /'clock'\s*,\s*'estimate'|'clock'\s*\|\s*'estimate'|\['estimate',/.test(s)) bad.push(`${f}: writes out the scoring modes again. Read them from src/lib/scoreModes.ts.`)
}
// the words the course clicks
const tool = ['src/components/matchcard/LiveScoringPanel.tsx', 'src/components/matchcard/ScoreTool.tsx', 'src/components/matchcard/LiveDual.tsx', 'src/lib/scoreModes.ts'].map(f => readFileSync(f, 'utf8')).join('\n')
const course = readFileSync('src/app/whizzer-scoring-101/ScoreCourse.tsx', 'utf8')
const DYNAMIC = new Set(['Rivera', 'Carter', '0:00–0:30', '0:30–1:00', '1:01–1:30', '+1', '+2', '+3', '+4', '7', '4', 'Top', 'Bottom', 'neutral'])   // names, time frames, digits and the choices built in a loop
for (const m of course.matchAll(/click: '([^']+)'/g)) {
  const w = m[1]
  if (DYNAMIC.has(w)) { if (['0:00–0:30', '0:30–1:00', '1:01–1:30', 'Top', 'Bottom', 'neutral'].includes(w) && !tool.includes(w)) bad.push(`How to score clicks “${w}”, which the score tool no longer has.`); continue }
  if (!tool.includes(w)) bad.push(`How to score clicks “${w}”, which the score tool no longer has. Update src/app/whizzer-scoring-101/ScoreCourse.tsx.`)
}
if (!tool.includes('data-first-attack') || !tool.includes('data-side=')) bad.push('The scoring pad lost data-first-attack / data-side, which the How to score course points at.')

if (bad.length) { console.error('✖ One score tool:\n' + bad.map(b => '  ' + b).join('\n')); process.exit(1) }
console.log('✓ one score tool')
