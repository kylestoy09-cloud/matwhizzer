// FloWrestling's wrestler list (an event's Wrestlers page, copied and pasted) → who is entered, for which school, at
// which weight, in which division (Kyle 2026-12-12: the bracket PDF only prints school codes, and Flo's codes change,
// repeat and get cut off; the wrestler list has each wrestler's full school name). Two lines per wrestler:
//   Abella, Carter
//   Maysville    132    131.4    HS Senior    Ironman 2026
// (columns split by tabs or runs of spaces; the actual weight and the grade can be blank; a stray line such as
// "UNAT." can sit between the two.) The Seed step matches each bracket line to this list by weight and name.
import { norm } from './fit'

export type ListEntry = { name: string; first: string; last: string; school: string; weight: number; grade: string; division: string; keys: string[] }

const clean = (s: string) => s.replace(/`/g, "'").replace(/\s+/g, ' ').trim()

export function readFloWrestlerList(text: string): ListEntry[] {
  const out: ListEntry[] = []
  let name: string | null = null
  for (const raw of text.split(/\r?\n/)) {
    if (!raw.trim()) continue
    const parts = raw.split(/\t| {2,}/).map(p => p.trim())
    const data = parts.length >= 3 && /^\d{2,3}$/.test(parts[1] ?? '')
    if (!data) { if (raw.includes(',') || name == null) name = raw.trim(); continue }   // the name line (a later stray line is ignored)
    if (name == null) continue
    const rest = parts.slice(2).filter(Boolean)
    const division = rest.length && !/^\d+(\.\d+)?$/.test(rest[rest.length - 1]) ? rest[rest.length - 1] : ''
    const grade = rest.slice(0, -1).find(p => !/^\d+(\.\d+)?$/.test(p)) ?? ''
    const [l, ...f] = name.split(',')
    const last = clean(l ?? ''), firstRaw = (f.join(',') ?? '').trim()
    // a nickname in quotes: "Lewis `Grant`" is on the bracket as Lewis or as Grant
    const nick = /[`'"]([^`'"]+)[`'"]/.exec(firstRaw)?.[1]
    const plain = clean(firstRaw.replace(/[`'"][^`'"]+[`'"]/g, ' '))
    const first = clean(firstRaw)
    const keys = [...new Set([`${first} ${last}`, `${plain} ${last}`, ...(nick ? [`${nick} ${last}`] : [])].map(norm))]
    out.push({ name: clean(`${plain || first} ${last}`), first: plain || first, last, school: clean(parts[0] ?? ''), weight: Number(parts[1]), grade: grade.replace(/^HS\s+/i, ''), division: clean(division), keys })
    name = null
  }
  return out
}

/** the two differ by one letter (changed, added or dropped) */
function oneApart(a: string, b: string): boolean {
  if (a === b) return true
  if (a.length < b.length) [a, b] = [b, a]
  let i = 0; while (i < b.length && a[i] === b[i]) i++
  return a.length === b.length ? a.slice(i + 1) === b.slice(i + 1) : a.slice(i + 1) === b.slice(i)
}

/** a division for girls ("Women`s Ironman 2026", "Girls Varsity") */
export const girlsDivision = (d: string) => /\b(wom[ae]n|girl|female)/i.test(d)

export type ListHit = { entry: ListEntry; how: 'name' | 'close' | 'cut' | 'last' | 'other weight' }

/**
 * A bracket line's wrestler on the list: the same name at the bracket's weight; then the same last name and first
 * initial, when only one fits; a name the PDF cut off, by how it starts; and last, the exact name at another weight
 * (entered at one weight, bracketed at another) when the list has it once. Two that fit = no match.
 */
export function findOnList(list: ListEntry[], weight: number, name: string, cutOff = false, lastOnly = false): ListHit | null {
  const n = norm(name)
  if (!n) return null
  const here = list.filter(e => e.weight === weight)
  // one wrestler listed twice (entered in two divisions, or a doubled line: same name, same school) is one wrestler
  const one = (xs: ListEntry[], how: ListHit['how']): ListHit | null => (xs.length === 1 || (xs.length > 1 && xs.every(e => e.school === xs[0].school && e.keys[0] === xs[0].keys[0])) ? { entry: xs.find(e => e.weight === weight) ?? xs[0], how } : null)
  // a seed the bracket prints by last name only: the one wrestler of that last name at the weight
  if (lastOnly) return one(here.filter(e => norm(e.last) === n || e.keys.some(k => k.endsWith(n) && norm(e.last).length && n.endsWith(norm(e.last)))), 'last')
  const exact = here.filter(e => e.keys.includes(n))
  if (exact.length) return one(exact, 'name')
  const words = name.trim().split(/\s+/), fi = norm(words[0] ?? '').slice(0, 1), rest = norm(words.slice(1).join(' '))
  const close = rest ? here.filter(e => norm(e.last) === rest && norm(e.first).slice(0, 1) === fi) : []
  if (close.length) return one(close, 'close')
  if (cutOff && n.length >= 5) { const cut = here.filter(e => e.keys.some(k => k.startsWith(n))); if (cut.length) return one(cut, 'cut') }
  const other = list.filter(e => e.keys.includes(n))
  if (other.length) return one(other, 'other weight')
  // a suffix on one side only ("Catanon Jr"), or one letter apart ("Castanon"): at this weight, when only one fits
  const bare = (k: string) => k.replace(/(jr|sr|ii|iii|iv)$/, '')
  const sfx = here.filter(e => e.keys.some(k => bare(k) === bare(n)))
  if (sfx.length) return one(sfx, 'close')
  if (n.length >= 8) { const off = here.filter(e => e.keys.some(k => Math.abs(k.length - n.length) <= 1 && oneApart(k, n))); if (off.length) return one(off, 'close') }
  return null
}

/** a school name with the parts that differ from one listing to the next taken off: "(PA)", "High School", "HS" */
export const schoolKey = (s: string) => s.replace(/(\s*\([A-Za-z]{2}\))+\s*$/, '').replace(/\s+(high\s+school|h\.?\s?s\.?)\s*$/i, '').replace(/\bsaint\b/gi, 'st').toLowerCase().replace(/[^a-z0-9]/g, '')
