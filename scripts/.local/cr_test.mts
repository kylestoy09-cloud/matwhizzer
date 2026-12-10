import { weekReport } from '../../src/lib/sevenThingsShared'
const P = (cells: string[], headers: string[], panel = 'Totals', weekly = true) => ({ id: panel + cells[0], panel, order: 1, headers, cells, weekly })
const r = weekReport([
  { covers_date: '2026-12-07', tabs: [{ key: 's', label: 'S', on: true, things: [], report_on: true, report: null, picks: [
    P(['Yesterday', '8', '112', '24'], ['', 'Duals', 'Matches', 'Forfeits']),
    P(['190', 'Maiden', 'Nutley', 'Silva', 'LNA'], ['Wt', 'Winner', 'School', 'Loser', 'School'], 'Matches') ] }] },
  { covers_date: '2026-12-08', tabs: [{ key: 's', label: 'S', on: true, things: [], report_on: true, report: null, picks: [
    P(['Yesterday', '10', '140', '10', '27'], ['', 'Duals', 'Matches', 'Dbl For.', 'Forfeits']) ] }] },
] as never)
for (const t of r.tables) { console.log(t.panel, JSON.stringify(t.headers)); for (const row of t.rows) console.log('   ', JSON.stringify(row)) }
