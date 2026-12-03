// The Seed → Results path as the tournament page runs it, minus the database: bracket PDF → draws; results CSV →
// review → placed bouts → the rows saveResults writes (round codes, results) + placements + our team score.
// npx tsx --tsconfig tsconfig.json scripts/bracket_intake/rehearse_save.mts
import fs from 'fs'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { pdfPages } from '@/lib/bracketIntake/pdfText'
import { readFloDraws } from '@/lib/bracketIntake/flo'
import { readFloResults } from '@/lib/bracketIntake/results'
import { reviewIntake } from '@/lib/bracketIntake/review'
import { roundCode, resultOf, PLACE_POINTS, type PlacedBout } from '@/lib/tournamentIntake'
const H = '/Users/thebrain/Desktop/wrestling_brackets/History/2024-25'
const jobs = [
  ['Burlington County Wrestling Tournament - Brackets.pdf', 'BurlingtonCountyWrestlingTournament.csv'],
  ['2025 Union County Conference - Brackets - FloWrestling.pdf', '2025UnionCountyConference.csv'],
  ['SCIAA Somerset County Tournament - Brackets - FloWrestling.pdf', 'SCIAASomersetCountyTournament.csv'],
  ['Shore Conference Individual Championship - Brackets.pdf', 'ShoreConferenceIndividualChampionship.csv'],
]
const BONUS: Record<string, number> = { Fall: 2, Forfeit: 2, 'M. For.': 2, 'Inj.': 2, DQ: 2, TF: 1.5, MD: 1 }
for (const [pdf, csv] of jobs) {
  const draws = readFloDraws(await pdfPages(pdfjs as never, new Uint8Array(fs.readFileSync(`${H}/${pdf}`))))
  const { rows } = readFloResults(fs.readFileSync(`${H}/${csv}`, 'utf8'))
  const rep = reviewIntake(draws, rows)
  const placed: (PlacedBout & { size: number })[] = rep.fits.flatMap(f => { const size = draws.find(d => d.weight === f.weight)!.lines.length; return f.placed.map(p => ({ weight: f.weight, side: p.side, lines: p.lines, round: p.row.round, winType: p.row.winType, result: p.row.result, size })) })
  const codes: Record<string, number> = {}, types: Record<string, number> = {}
  const pts = new Map<string, number>(), place: Record<string, number> = { F: 1, '3rd_Place': 3, '5th_Place': 5, '7th_Place': 7 }
  let places = 0, unknownCons = 0
  for (const b of placed) {
    const rc = roundCode(b, b.size), r = resultOf(b.winType, b.result)
    codes[rc] = (codes[rc] ?? 0) + 1; types[r.result_type] = (types[r.result_type] ?? 0) + 1
    if (rc === 'C') unknownCons++
    const d = draws.find(x => x.weight === b.weight)!, w = d.lines[b.lines[0]]!.code, l = d.lines[b.lines[1]]!.code
    const add = (s: string, n: number) => pts.set(s, (pts.get(s) ?? 0) + n)
    if (/^(R\d+|QF|SF)$/.test(rc)) add(w, 2); else if (/^(C\d*|CQF|CSF)$/.test(rc)) add(w, 1)
    add(w, BONUS[r.result_type] ?? 0)
    if (place[rc]) { places += 2; add(w, PLACE_POINTS[place[rc] - 1]); add(l, PLACE_POINTS[place[rc]]) }
  }
  const top = [...pts].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([c, s]) => `${c} ${s}`).join(', ')
  console.log(`${csv}: ${draws.length} brackets · ${placed.length} bouts placed · ${rep.items.length} to settle · ${places} placements`)
  console.log(`   rounds ${JSON.stringify(codes)}${unknownCons ? `  UNKNOWN CONS ${unknownCons}` : ''}`)
  console.log(`   results ${JSON.stringify(types)}   top teams (calc): ${top}`)
}
