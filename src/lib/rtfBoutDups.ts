// One-school duplicates in a by-team results list (Kyle 2026-12-13, Blue Devil Classic).
// A by-team list prints every bout twice: once under each wrestler's school. Table workers sometimes enter a bout a
// second time from one school's side with the weight or the time changed, so the same two wrestlers show a second
// bout that only ONE school lists. The rule: between the same two wrestlers, a bout both schools list is the real one;
// a bout only one school lists, when a both-schools bout exists for that pair, is a junk duplicate and is left out.
// A pair with no both-schools bout is never touched (nothing proves which entry is right), and a real second meeting
// (a rematch for 3rd) is listed by both schools, so it stays.
import type { ParsedBout } from './parseRtf'

const side = (name: string, school: string) => `${name.trim().toLowerCase()}|${school.trim().toLowerCase()}`
const pairOf = (b: ParsedBout) => [side(b.wrestler1_name, b.wrestler1_school), side(b.wrestler2_name, b.wrestler2_school)].sort().join(' :: ')
const boutOf = (b: ParsedBout) => `${b.weight_class}|${b.round.trim().toLowerCase()}|${b.result_type}|${b.result_detail ?? ''}|${b.winner === 1 ? side(b.wrestler1_name, b.wrestler1_school) : ''}`

export type DroppedDup = { weight: number; text: string; kept: string }

export function dropOneSchoolDups(bouts: ParsedBout[]): { bouts: ParsedBout[]; dropped: DroppedDup[] } {
  const pairs = new Map<string, Map<string, ParsedBout[]>>()
  for (const b of bouts) {
    if (!b.wrestler2_name?.trim() || /^bye$/i.test(b.result_type)) continue
    const p = pairs.get(pairOf(b)) ?? new Map<string, ParsedBout[]>()
    p.set(boutOf(b), [...(p.get(boutOf(b)) ?? []), b]); pairs.set(pairOf(b), p)
  }
  const junk = new Set<ParsedBout>(), dropped: DroppedDup[] = []
  const say = (b: ParsedBout) => `${b.weight_class}${b.round.trim() ? ` ${b.round.trim()}` : ''}: ${b.wrestler1_name} (${b.wrestler1_school}) over ${b.wrestler2_name} (${b.wrestler2_school}), ${b.result_type}${b.result_detail ? ` ${b.result_detail}` : ''}`
  for (const p of pairs.values()) {
    const both = [...p.values()].filter(v => v.length >= 2)
    if (!both.length) continue
    for (const v of p.values()) if (v.length === 1) { junk.add(v[0]); dropped.push({ weight: v[0].weight_class, text: say(v[0]), kept: both.map(x => say(x[0])).join(' · ') }) }
  }
  return { bouts: bouts.filter(b => !junk.has(b)), dropped }
}
