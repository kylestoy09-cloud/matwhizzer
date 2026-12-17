// The Tournament Report (Kyle 2026-12-16: "if a day has duals and tournaments - that daily report should have the regular
// report and the tournament report inside that article"). It is a tab inside a 7 Things edition, beside Article and
// Daily Report, for the edition's match day: every tournament that ended that day and has placements on file.
// (First built as its own weekly page next to the Daily Report; he corrected that the same day.)
// Browser-safe types and rules; the database side is src/lib/tournamentReport.ts.
// Three sections to start, each one he can turn off, as he can any one tournament:
//   champs    Most champions: NJ schools by champions, finalists and top-3 finishes across the day's tournaments
//   teams     Team champions: each tournament's team winner and runner-up with their scores (as copied)
//   podiums   Podiums: every tournament, every weight, every place on file
export type TRSide = 'M' | 'F'
export const TR_SECTIONS = [
  { key: 'champs', label: 'Most champions' },
  { key: 'teams', label: 'Team champions' },
  { key: 'podiums', label: 'Podiums' },
] as const
export type TRSectionKey = (typeof TR_SECTIONS)[number]['key']

export type TRPlace = { place: number; name: string; wrestlerId: string | null; school: string; schoolId: number | null; nj: boolean }
export type TRTeam = { place: number; school: string; schoolId: number | null; score: number | null }
export type TRTournament = { id: string; name: string; date: string; teams: TRTeam[]; weights: { weight: number; places: TRPlace[] }[] }
export type TRSchoolCount = { schoolId: number; school: string; champs: number; finals: number; top3: number }
export type TournamentReportData = { day: string; tournaments: TRTournament[] }
// on: true = in the edition, false = left out, null = not chosen yet (the hub shows a From Yesterday draft as on, and
// publishing it saves that; an edition already out stays as it was until he turns it on)
export type TRSettings = { on: boolean | null; offTournaments: string[]; offSections: string[] }
export const blankSettings = (): TRSettings => ({ on: null, offTournaments: [], offSections: [] })
export type DayTournaments = { data: TournamentReportData; settings: TRSettings }

export const trKey = (g: TRSide, day: string) => `tournament_day:${g}:${day}`
export const plusDays = (d: string, n: number) => { const t = new Date(`${d}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10) }

/** the tournaments left on after his switches */
export const shownTournaments = (d: TournamentReportData, s: TRSettings) => d.tournaments.filter(t => !s.offTournaments.includes(t.id))

/** Most champions: NJ schools only (a team from another state has no place in our counts), across the shown tournaments */
export function schoolCounts(list: TRTournament[]): TRSchoolCount[] {
  const by = new Map<number, TRSchoolCount>()
  for (const t of list) for (const w of t.weights) for (const p of w.places) {
    if (!p.schoolId || !p.nj || p.place > 3) continue
    const c = by.get(p.schoolId) ?? { schoolId: p.schoolId, school: p.school, champs: 0, finals: 0, top3: 0 }
    if (p.place === 1) c.champs++
    if (p.place <= 2) c.finals++
    c.top3++
    by.set(p.schoolId, c)
  }
  return [...by.values()].sort((a, b) => b.champs - a.champs || b.finals - a.finals || b.top3 - a.top3 || a.school.localeCompare(b.school))
}
