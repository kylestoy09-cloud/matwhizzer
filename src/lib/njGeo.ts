// Where New Jersey towns are (US Census Gazetteer 2024: every municipality and census place, data/geo/), for "is this
// close enough?" checks (Kyle 2026-11-28: a kid from a High Point club doesn't wrestle for Lower Cape May; "if its within
// 30-45 minutes, that makes sense"). Names are kept with and without "Township" / "Borough" / "City" etc.; a name shared
// by several towns keeps each (a municipality's county tells them apart).
import TOWNS from './njTowns.json'

type Pt = [number, number, string | null]
const T = TOWNS as unknown as Record<string, Pt[]>
export const norm = (s: string) => s.toLowerCase().replace(/&/g, ' and ').replace(/\bsaint\b/g, 'st').replace(/[^a-z0-9]+/g, ' ').trim()
// names that are words on their own ("Upper" is Upper Township; "Washington" is six towns): never found inside other text
const GENERIC = new Set(['upper', 'lower', 'north', 'south', 'east', 'west', 'ocean', 'atlantic', 'union', 'franklin', 'washington', 'lincoln', 'monroe', 'clinton', 'hamilton', 'jackson', 'madison', 'lawrence', 'warren', 'greenwich', 'hope', 'mansfield', 'springfield', 'chester', 'independence', 'liberty', 'harmony', 'lafayette', 'fairfield', 'middle', 'commercial', 'delaware', 'pine', 'high', 'park', 'city', 'lake', 'grove', 'hills', 'valley', 'river', 'beach', 'point', 'mount', 'green', 'white', 'little', 'new', 'old', 'saddle', 'ridge'])

/** a town by its name (whole), the one in `county` when several share it */
export function townAt(name: string | null | undefined, county?: string | null): [number, number] | null {
  if (!name) return null
  // "Gloucester City" is listed as "Gloucester City city": try the name with its kind added
  const n = norm(name)
  const pts = T[n] ?? T[`${n} city`] ?? T[`${n} township`] ?? T[`${n} borough`]
  if (!pts?.length) return null
  if (pts.length === 1) return [pts[0][0], pts[0][1]]
  const inCounty = county ? pts.filter(p => p[2] && norm(p[2]) === norm(county.replace(/\s+county$/i, ''))) : []
  if (inCounty.length === 1) return [inCounty[0][0], inCounty[0][1]]
  // one place listed twice (Blairstown township + Blairstown CDP, Toms River township + CDP): all within 10 miles of
  // each other is one town. Hamilton (Mercer) and Hamilton (Atlantic) stay unplaced without a county.
  const near = pts.every(p => pts.every(q => miles([p[0], p[1]], [q[0], q[1]]) <= 10))
  return near ? [pts[0][0], pts[0][1]] : null
}

/** the longest single-town name inside a piece of text ("Kinnelon Wrestling Club", "Upper Township Youth") */
export function townIn(text: string | null | undefined): { name: string; at: [number, number] } | null {
  if (!text) return null
  const words = norm(text).split(' ')
  let best: { name: string; at: [number, number] } | null = null
  for (let i = 0; i < words.length; i++) for (let j = Math.min(words.length, i + 4); j > i; j--) {
    const k = words.slice(i, j).join(' ')
    if (best && k.length <= best.name.length) continue
    if (j - i === 1 && (GENERIC.has(k) || k.length < 4)) continue
    const pts = T[k]
    if (pts?.length === 1) best = { name: k, at: [pts[0][0], pts[0][1]] }
  }
  return best
}

/** straight-line miles */
export function miles(a: [number, number], b: [number, number]): number {
  const r = (d: number) => (d * Math.PI) / 180
  const h = Math.sin(r(b[0] - a[0]) / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(r(b[1] - a[1]) / 2) ** 2
  return 3958.8 * 2 * Math.asin(Math.sqrt(h))
}
