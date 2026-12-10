// What the site shows for one side of a bout: the wrestler's profile name. A side with no
// profile is never shown as the imported text: it is a forfeit slot ("Forfeit"), an opponent
// the source didn't name ("Unknown"), or empty.
export type PersonRef = { first_name: string; last_name: string; graduation_year?: number | null } | null | undefined

// A wrestler's grade next to their name, as last year's postseason pages show it ("Charles Burnett, Sr"; Kyle
// 2026-12-09: "for everyone we know's class, put a grade next to their name and have it follow … we need it everywhere
// we can"). The grade is for the season being shown — seasons are keyed by end year, so the class of 2027 is a Senior
// in season 2027 (2026-27) and a Junior in 2026 — and it follows the wrestler from year to year. High school years
// only (9th–12th); no class year known → just the name.
const GRADE_ABBR: Record<number, string> = { 9: 'Fr', 10: 'So', 11: 'Jr', 12: 'Sr' }
export function gradeAbbr(graduationYear: number | null | undefined, seasonId: number | null | undefined): string | null {
  if (!graduationYear || !seasonId) return null
  return GRADE_ABBR[12 - (Number(graduationYear) - Number(seasonId))] ?? null
}
/** a season label ("2026-27") → its id (the end year, 2027) */
export const seasonIdFromLabel = (label: string | null | undefined): number | null => { const m = /^(\d{4})-(\d{2})/.exec(label ?? ''); return m ? Number(m[1]) + 1 : null }
/** "Name, Sr" — the name alone when the grade isn't known (or the name is empty / already carries one) */
export function withGrade(name: string | null | undefined, graduationYear: number | null | undefined, seasonId: number | null | undefined): string {
  const n = (name ?? '').trim()
  const g = gradeAbbr(graduationYear, seasonId)
  return n && g && !/, (Fr|So|Jr|Sr)$/.test(n) ? `${n}, ${g}` : n
}

// A name in the source that stands for an empty or scratched slot, not a wrestler:
// "Scratch", "Scratch Scratch", "Forfeit", "Bye", "TBD", "Vacant", "Open"...
// Imports never make a profile for one (a forfeit over it keeps the winner's win).
const PLACEHOLDER = /^(scratch(ed)?|forfeit|forefit|forf|bye|tbd|tba|vacant|open|none|no ?show)$/i
export function isPlaceholderName(raw: string | null | undefined): boolean {
  const words = (raw ?? '').trim().split(/\s+/).filter(Boolean)
  return words.length > 0 && words.every(w => PLACEHOLDER.test(w))
}

// A nickname in parentheses is not part of the name: "Charles (CJ) Palmisano" is Charles
// Palmisano. The 2026-03-20 postseason load split such names at the "(" and made profiles with
// no last name (Charles, Terrance, Arjun); every importer that builds a profile name from raw
// text runs it through this first. The raw text itself stays as the name link.
export function stripNickname(raw: string | null | undefined): string {
  return (raw ?? '').replace(/\([^)]*\)/g, ' ').replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim()
}

/** seasonId: the season being shown — with it, a profile's name carries its grade that season ("Name, Sr") */
export function personLabel(p: PersonRef, raw: string | null | undefined, seasonId?: number | null): string {
  if (p) return withGrade(`${p.first_name} ${p.last_name}`.trim(), p.graduation_year, seasonId)
  if (!raw?.trim()) return ''
  return /forf|forefit/i.test(raw) || isPlaceholderName(raw) ? 'Forfeit' : 'Unknown'
}
