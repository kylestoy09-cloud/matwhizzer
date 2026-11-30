// Middle School Hub age bands (Kyle 2026-11-29: overhaul — "Middle School = 6th–8th grade"). Every division label a
// results file uses is read as the grades it covers, so the hub can tell an 8th grader's title from a 7-year-old's.
//
// NJUSA groups by birth year (2023-24 flyer: Tot 2017–18, Bantam 2015–16, Novice 2013–14, Junior 2011–12,
// Intermediate 2009–10; high schoolers wrestle Cadets only), so each division spans about three grades. The grades
// below are measured, not assumed: the 2,000+ hub kids with a known class year (2026-11-29) put Junior at 5th–7th
// (mostly 6th: 225 of 458), Intermediate 7th–8th (mostly 8th), Novice and War at the Shore's Midget 3rd–5th (mostly
// 4th), Bantam 1st–3rd, Tot K–1st. Age groups the same way: "13U" 6th–8th (mostly 7th), "11U" 4th–6th: N-U = grades
// N-7 to N-5. (First version, same day, set every NJUSA division a grade too young: Caleb Stanley, NJUSA Junior 3rd
// in 2024-25 as a 7th grader.)
//
// Band 'ms' = the division's middle grade is 6th–8th (Middle School, 6–8, Intermediate, Junior, 12U–15U). 'youth' =
// younger. 'hs' = Cadets. 'unknown' = a label not read here.

export type AgeBand = 'ms' | 'youth' | 'hs' | 'unknown'
export type DivisionGrades = { band: AgeBand; lo: number | null; hi: number | null; main: number | null }   // main = the grade most of its kids are in

const BAND = (lo: number, hi: number, main = (lo + hi) / 2): DivisionGrades => ({ band: lo >= 9 ? 'hs' : (lo + hi) / 2 >= 6 ? 'ms' : 'youth', lo, hi, main })

export function divisionGrades(division: string | null | undefined): DivisionGrades {
  // no division: the event has one division, and every tournament on the Middle School Hub is a middle school event
  if (!division || !division.trim()) return BAND(6, 8, 8)
  const d = division.toLowerCase().replace(/\b(boys?|girls?|women|freestyle|folkstyle|greco|division|div)\b/g, ' ').replace(/\s+/g, ' ').trim()
  if (/cadet/.test(d)) return BAND(9, 10)
  if (/middle school|\bms\b|\b6(th)?\s*(-|–|to)\s*8(th)?\b/.test(d)) return BAND(6, 8, 8)   // measured: 8th 394, 7th 176, 6th 70 of 648
  if (/intermediate/.test(d)) return BAND(7, 8, 8)
  const u = d.match(/\b(\d{1,2})\s*u\b/)
  if (u) { const n = Number(u[1]); return BAND(Math.max(n - 7, -1), n - 5, n - 6) }
  if (/junior/.test(d)) return BAND(5, 7, 6)
  if (/novice|midget/.test(d)) return BAND(3, 5, 4)
  if (/bantam/.test(d)) return BAND(1, 3, 2.5)
  if (/\btots?\b|kindergarten/.test(d)) return BAND(0, 1, 1)
  if (/\bk\s*(-|–|to)\s*6\b/.test(d)) return BAND(0, 6)
  if (/\bk\s*(-|–|to)\s*5\b|elementary/.test(d)) return BAND(0, 5)
  return { band: 'unknown', lo: null, hi: null, main: null }
}

/** A Middle School Hub division that counts (ratings, the freshman match, the freshman list): 6th–8th grade.
 *  A label not read here counts, so nothing is dropped until it's mapped. */
export const countsAsMiddleSchool = (division: string | null | undefined) => {
  const b = divisionGrades(division).band
  return b === 'ms' || b === 'unknown'
}

/** High school class years a result points to: hub season (ending year: 2025-26 = 2026) + 12 − grade. */
export function classRange(division: string | null | undefined, season: number): [number, number] | null {
  const g = divisionGrades(division)
  if (g.lo == null || g.hi == null || g.band === 'hs') return null
  return [season + 12 - g.hi, season + 12 - g.lo]
}

/** A kid's estimated class year from all their results (season + division each): the average of what each result
 *  points to (its division's main grade), kept inside the classes every result allows (else the newest result's).
 *  None when nothing narrows it to 3 classes or fewer (K–5 groups only). */
export function estimateClassYear(results: { division: string | null; season: number }[]): number | null {
  const rs = results.map(r => ({ season: r.season, g: divisionGrades(r.division), range: classRange(r.division, r.season) }))
    .filter((r): r is { season: number; g: DivisionGrades; range: [number, number] } => !!r.range && r.g.main != null)
  if (!rs.length) return null
  let lo = -Infinity, hi = Infinity
  for (const r of rs) { lo = Math.max(lo, r.range[0]); hi = Math.min(hi, r.range[1]) }
  if (lo > hi) [lo, hi] = [...rs].sort((a, b) => b.season - a.season)[0].range
  if (hi - lo > 2) return null
  const point = rs.reduce((a, r) => a + r.season + 12 - r.g.main!, 0) / rs.length
  return Math.min(hi, Math.max(lo, Math.round(point)))
}
