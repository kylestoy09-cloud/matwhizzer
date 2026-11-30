// History careers split by a spelling (Kyle 2026-11-29: Jordan Burroughs showed 0 state titles. NJWH prints his 2006
// title as "Jordon", so the 11/17 history profile import made a second profile for it). The import only joined first
// names that were equal or known nicknames. This finds every pair of profiles at one school whose names are a letter
// apart, then reads the two careers to judge them (Kyle: "add logic to careers that cannot make sense"):
//   • two kids: together the finishes run longer than four seasons, or the same year shows two different wrestlers
//     (both placed at one tournament, or a region title and a state place at different weights);
//   • same kid: the same year, same weight, region + states (one kid per weight per school), or the same line twice;
//   • likely same: the careers don't overlap and fit one four-season career (one kid's year right after the other's),
//     with no big weight drop and names that read as one name;
//   • check: fits one career, but two different real names (Dan / Don) or the weight drops.
import type { SupabaseClient } from '@supabase/supabase-js'
import { fetchAllRows } from '@/lib/fetchAllRows'
import { NICKNAMES } from '@/lib/preRecordFinishes'

export type SplitFinish = { id: number; year: number; level: string; region: number | null; weight: string; place: number; name: string }
export type SplitSide = { id: string; name: string; origin: string | null; finishes: SplitFinish[]; years: number[]; other_records: number }
export type SplitVerdict = 'same' | 'likely' | 'check' | 'two'
export type SplitPair = { key: string; school_id: number; school: string; a: SplitSide; b: SplitSide; verdict: SplitVerdict; why: string
  name: { first_name: string; last_name: string }   // the suggested name after a merge: each part as printed most often in the history
  decided: 'two' | null }

const letters = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '')
const nick = new Map<string, number>(NICKNAMES.flatMap((g, i) => g.map(n => [n, i] as [string, number])))
const SUFFIX = /^(jr|sr|ii|iii|iv)\.?$/i
function split(raw: string) {
  const p = raw.replace(/,/g, ' ').trim().split(/\s+/)
  if (p.length > 2 && SUFFIX.test(p[p.length - 1])) p.pop()
  const last = p.pop() ?? ''
  return { first: letters(p.join(' ')), last: letters(last) }
}
function lev(a: string, b: string) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)] as number[])
  for (let j = 1; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
  return d[a.length][b.length]
}
/** One name spelled two ways (Glen / Glenn, Eric / Erik, Cory / Corey, Jon / John, Terrance / Terrence) */
const sound = (s: string) => s.replace(/ph/g, 'f').replace(/ck|k/g, 'c').replace(/(.)\1+/g, '$1').replace(/(ey|ie|i)$/, 'y').replace(/^(.)h/, '$1')
  .replace(/(?<=.{3})[aeiou](?=.)/g, 'a')
const nameFits = (a: string, b: string) => a === b || (nick.has(a) && nick.get(a) === nick.get(b)) || lev(a, b) <= 1 || (Math.min(a.length, b.length) >= 3 && (a.startsWith(b) || b.startsWith(a)))

const weightNum = (w: string) => (/^h/i.test(w) ? 285 : Number(w.replace(/[^0-9]/g, '')) || 0)
const yr = (y: number) => `${y - 1}-${String(y).slice(2)}`
const finishText = (f: SplitFinish) => f.level === 'state' ? `States ${f.place === 1 ? 'champ' : `${f.place}${['', 'st', 'nd', 'rd'][f.place] ?? 'th'}`}` : `Region ${f.region ?? ''} champ`.replace('  ', ' ')

// Region and state weights weren't always the same: 1982–87 States ran 4 lb over the region weights (Pete Gonzalez,
// Region 112 / States 116 in 1983), a few 1977–81 weights 3 lb. Measured from the profiles that hold both in a year.
type Offsets = Map<number, Set<number>>
const sameWeight = (off: Offsets, x: SplitFinish, z: SplitFinish) => {
  if (x.weight === z.weight) return true
  if (x.level === z.level) return false
  const [r, s] = x.level === 'region' ? [x, z] : [z, x]
  return off.get(x.year)?.has(weightNum(s.weight) - weightNum(r.weight)) ?? false
}
const wt = (f: SplitFinish) => `${f.weight}${f.level === 'state' ? ' at States' : ' at Regions'}`

function judge(off: Offsets, a: SplitSide, b: SplitSide, firstA: string, firstB: string): { verdict: SplitVerdict; why: string } {
  const all = [...a.years, ...b.years]
  const span = Math.max(...all) - Math.min(...all) + 1
  if (span > 4) return { verdict: 'two', why: `Together a ${span}-season career (${Math.min(...all)}–${Math.max(...all)}): can't be one wrestler` }
  const overlap = a.years.filter(y => b.years.includes(y))
  for (const y of overlap) {
    const fa = a.finishes.filter(f => f.year === y), fb = b.finishes.filter(f => f.year === y)
    for (const x of fa) for (const z of fb) {
      if (x.level === z.level && x.weight === z.weight && x.place === z.place) return { verdict: 'same', why: `${y}: the same finish listed twice (${finishText(x)}, ${x.weight})` }
      if (x.level === z.level) return { verdict: 'two', why: `${y}: both have ${x.level === 'state' ? 'a state place' : 'a region title'} (${x.weight} and ${z.weight}): two wrestlers` }
      if (!sameWeight(off, x, z)) return { verdict: 'two', why: `${y}: ${finishText(x)} at ${x.weight} and ${finishText(z)} at ${z.weight}: two wrestlers` }
    }
    const x = fa[0], z = fb.find(f => sameWeight(off, x, f))!
    return { verdict: 'same', why: x.weight === z.weight ? `${y}: ${finishText(x)} and ${finishText(z)} at the same weight (${x.weight}): one kid` : `${y}: ${finishText(x)} and ${finishText(z)} at one weight (${wt(x)} = ${wt(z)} that year): one kid` }
  }
  // no shared year: one career in order?
  const [early, late] = Math.max(...a.years) < Math.min(...b.years) ? [a, b] : Math.max(...b.years) < Math.min(...a.years) ? [b, a] : [null, null]
  const notes: string[] = []
  let doubt = false
  if (early && late) {
    const lastW = weightNum([...early.finishes].sort((p, q) => q.year - p.year)[0].weight), firstW = weightNum([...late.finishes].sort((p, q) => p.year - q.year)[0].weight)
    const gap = Math.min(...late.years) - Math.max(...early.years)
    notes.push(`${early === a ? 'first' : 'second'} profile ${Math.min(...early.years)}${early.years.length > 1 || Math.max(...early.years) !== Math.min(...early.years) ? `–${Math.max(...early.years)}` : ''}, then ${gap === 1 ? 'the next season' : `${gap} seasons later`}`)
    if (lastW && firstW && firstW < lastW - 15) { doubt = true; notes.push(`weight drops ${lastW} → ${firstW}`) }
    else if (lastW && firstW) notes.push(`${lastW} → ${firstW}`)
  } else notes.push('careers interleave')
  const sameName = firstA === firstB || sound(firstA) === sound(firstB) || (nick.has(firstA) && nick.get(firstA) === nick.get(firstB)) || firstA.startsWith(firstB) || firstB.startsWith(firstA)
  if (!sameName) { doubt = true; notes.push(`${firstA[0].toUpperCase() + firstA.slice(1)} and ${firstB[0].toUpperCase() + firstB.slice(1)} are different names: brothers?`) }
  return { verdict: doubt ? 'check' : 'likely', why: `Fits one career: ${notes.join('; ')}` }
}

export async function historySplits(db: SupabaseClient, gender: 'M' | 'F'): Promise<SplitPair[]> {
  const fin = (await fetchAllRows<SplitFinish & { wrestler_id: string; school_id: number | null }>((f, t) => db.from('history_finishes')
    .select('id, year, level, region, weight, place, name, wrestler_id, school_id').eq('gender', gender).not('wrestler_id', 'is', null).not('school_id', 'is', null).order('id').range(f, t))).data
  const off: Offsets = new Map()
  {
    const byY = new Map<string, { r?: string; s?: string }>(), cnt = new Map<string, number>()
    for (const r of fin) { const k = `${r.wrestler_id}|${r.year}`, e = byY.get(k) ?? {}; if (r.level === 'region') e.r = r.weight; else if (r.level === 'state') e.s = r.weight; byY.set(k, e) }
    for (const [k, e] of byY) if (e.r && e.s && !/^h/i.test(e.r) && !/^h/i.test(e.s)) { const c = `${k.split('|')[1]}|${weightNum(e.s) - weightNum(e.r)}`; cnt.set(c, (cnt.get(c) ?? 0) + 1) }
    for (const [c, n] of cnt) if (n >= 2) { const [y, d] = c.split('|').map(Number); (off.get(y) ?? off.set(y, new Set()).get(y)!).add(d) }
  }
  const prof = new Map<string, SplitSide & { school_id: number; first: string; last: string }>()
  for (const r of fin) {
    const p = prof.get(r.wrestler_id) ?? { id: r.wrestler_id, name: '', origin: null, finishes: [], years: [], other_records: 0, school_id: r.school_id!, ...split(r.name) }
    p.finishes.push({ id: r.id, year: r.year, level: r.level, region: r.region, weight: r.weight, place: r.place, name: r.name })
    if (!p.years.includes(r.year)) p.years.push(r.year)
    prof.set(r.wrestler_id, p)
  }
  const bySchool = new Map<number, (typeof prof extends Map<string, infer V> ? V : never)[]>()
  for (const p of prof.values()) (bySchool.get(p.school_id) ?? bySchool.set(p.school_id, []).get(p.school_id)!).push(p)
  const pairs: { a: typeof prof extends Map<string, infer V> ? V : never; b: typeof prof extends Map<string, infer V> ? V : never }[] = []
  for (const list of bySchool.values()) for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j]
    if (!a.first || !b.first) continue
    const near = Math.min(...a.years.flatMap(x => b.years.map(y => Math.abs(x - y))))
    if (near > 3) continue
    const lastOk = a.last === b.last || (lev(a.last, b.last) <= 1 && Math.min(a.last.length, b.last.length) >= 4)
    const firstOk = nameFits(a.first, b.first)
    if (!lastOk || !firstOk || (a.first === b.first && a.last === b.last)) continue
    // a one-letter first name difference and a one-letter last name difference at once: too loose
    if (a.first !== b.first && a.last !== b.last && lev(a.first, b.first) > 0 && !(nick.has(a.first) && nick.get(a.first) === nick.get(b.first))) continue
    pairs.push({ a, b })
  }
  const ids = [...new Set(pairs.flatMap(p => [p.a.id, p.b.id]))]
  const W = new Map<string, { first_name: string; last_name: string; origin: string | null }>()
  const other = new Map<string, number>()
  for (let i = 0; i < ids.length; i += 200) {
    const c = ids.slice(i, i + 200)
    for (const w of (await db.from('wrestlers').select('id, first_name, last_name, origin').in('id', c)).data ?? []) W.set(w.id, w)
    for (const e of (await db.from('tournament_entries').select('wrestler_id').in('wrestler_id', c).limit(10000)).data ?? []) other.set(e.wrestler_id, (other.get(e.wrestler_id) ?? 0) + 1)
  }
  const schools = new Map(((await db.from('schools').select('id, display_name').limit(5000)).data ?? []).map((s: { id: number; display_name: string }) => [s.id, s.display_name]))
  // how often each first / last name is printed across the history: the common spelling is the real one (Pat, not Pay)
  const freqF = new Map<string, number>(), freqL = new Map<string, number>()
  for (const r of fin) { const n = split(r.name); freqF.set(n.first, (freqF.get(n.first) ?? 0) + 1); freqL.set(n.last, (freqL.get(n.last) ?? 0) + 1) }
  const pickName = (x: SplitSide, y: SplitSide) => {
    const nx = (W.get(x.id) ?? { first_name: x.name.split(' ')[0], last_name: x.name.split(' ').slice(1).join(' ') }), ny = (W.get(y.id) ?? { first_name: y.name.split(' ')[0], last_name: y.name.split(' ').slice(1).join(' ') })
    const fx = freqF.get(letters(nx.first_name)) ?? 0, fy = freqF.get(letters(ny.first_name)) ?? 0, lx = freqL.get(letters(nx.last_name)) ?? 0, ly = freqL.get(letters(ny.last_name)) ?? 0
    // a lone initial never wins over a full first name
    const first = letters(nx.first_name).length <= 1 && letters(ny.first_name).length > 1 ? ny.first_name : letters(ny.first_name).length <= 1 ? nx.first_name : fy > fx ? ny.first_name : nx.first_name
    const cap = (t: string) => (t && t[0] === t[0].toLowerCase() ? t[0].toUpperCase() + t.slice(1) : t)   // "Brian bauer"
    return { first_name: cap(first), last_name: cap(ly > lx ? ny.last_name : nx.last_name) }
  }
  const decided = new Map<string, string>()
  { const r = await db.from('history_split_review').select('key, decision').eq('gender', gender); for (const d of r.data ?? []) decided.set(d.key, d.decision) }   // table missing (migration pending): nothing decided
  const order: Record<SplitVerdict, number> = { same: 0, likely: 1, check: 2, two: 3 }
  return pairs.map(({ a, b }) => {
    const side = (p: typeof a): SplitSide => ({ id: p.id, name: W.has(p.id) ? `${W.get(p.id)!.first_name} ${W.get(p.id)!.last_name}` : p.finishes[0].name, origin: W.get(p.id)?.origin ?? null,
      finishes: [...p.finishes].sort((x, y) => x.year - y.year || (x.level === 'region' ? -1 : 1)), years: [...p.years].sort(), other_records: other.get(p.id) ?? 0 })
    // the profile with more finishes (then the earlier one) is listed first: the one kept on a merge
    const [x, y] = b.finishes.length > a.finishes.length || (b.finishes.length === a.finishes.length && Math.min(...b.years) < Math.min(...a.years)) ? [b, a] : [a, b]
    const j = judge(off, side(x), side(y), x.first, y.first)
    const key = `${x.id}|${y.id}`
    return { key, school_id: x.school_id, school: schools.get(x.school_id) ?? '', a: side(x), b: side(y), ...j, name: pickName(side(x), side(y)), decided: decided.get(key) === 'two' ? 'two' as const : null }
  }).sort((p, q) => order[p.verdict] - order[q.verdict] || Math.min(...p.a.years) - Math.min(...q.a.years))
}

export const yearLabel = yr
