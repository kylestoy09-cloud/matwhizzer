// The Tournament Report (Kyle 2026-12-16: "a tournament report that can be posted alone on the 7 things report next to
// the daily report and this report will list all podiums for tournaments and we can add to it later"). Browser-safe
// types and rules; the database side is src/lib/tournamentReport.ts.
// One report per side per week (Monday–Sunday): every tournament that started that week and has placements on file.
// Three sections to start, each one he can turn off, as he can any one tournament:
//   champs    Most champions: NJ schools by champions, finalists and top-3 finishes across the week's tournaments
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
export type TournamentReportData = { week: string; tournaments: TRTournament[] }
export type TRSettings = { status: 'draft' | 'published'; published_at: string | null; offTournaments: string[]; offSections: string[] }
export const blankSettings = (): TRSettings => ({ status: 'draft', published_at: null, offTournaments: [], offSections: [] })

export const trKey = (g: TRSide, week: string) => `tournament_report:${g}:${week}`
export const plusDays = (d: string, n: number) => { const t = new Date(`${d}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10) }
export const mondayOf = (d: string) => { const t = new Date(`${d}T12:00:00Z`); return plusDays(d, -((t.getUTCDay() + 6) % 7)) }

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
