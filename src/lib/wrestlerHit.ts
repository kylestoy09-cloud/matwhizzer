// A wrestler search result and the line under its name (client-safe; the search itself is src/lib/wrestlerSearch.ts)
export type WrestlerHit = {
  id: string; name: string; first_name: string; last_name: string; school_id: number | null; school: string | null
  active: boolean; first_season: number | null; last_season: number | null; class_year: number | null
}
export type WrestlerSearch = { total: number; rows: WrestlerHit[] }

export const seasonText = (s: number) => `${s - 1}-${String(s).slice(2)}`
/** The line under a name: "Active · Belvidere · Class of 2028" / "Winslow · Final season 2005-06" */
export function hitLine(h: WrestlerHit): string {
  const bits: string[] = []
  if (h.active) bits.push('Active')
  if (h.school) bits.push(h.school)
  if (!h.active && h.last_season) bits.push(`Final season ${seasonText(h.last_season)}`)
  if (h.class_year) bits.push(`Class of ${h.class_year}`)
  return bits.join(' · ')
}
