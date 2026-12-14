// The NJ weight a bout's weight counts as (Kyle 2026-12-14: "all oos tournaments need to map to nj weights but they
// can display the pa weights, but they should always be linked to nj weights in practice").
//
// A tournament keeps the weight its own brackets used (Powerade's 114, Doc Buchanan's 147): that is what its page and
// brackets show. Everything that USES a weight (ratings, a wrestler's weight, lineups, rankings, weight moves, the
// "one wrestler at two weights" checks across events) reads it through njWeight.
//
// The rule, one for the whole site: the nearest NJ class; a tie goes DOWN, because a weight above a class by 1 to 3 is
// that class with the growth allowance (147 is 144 + 3, not 150). Pennsylvania's boys ladder lands 107→106, 114→113,
// 121→120, 127→126, 133→132, 139→138, 145→144, 152→150, 160→157, 172→175, 189→190. It replaced three different rules
// (the rating job's cut-offs put 147 at 150 and 218 at 285; the district preseed's put 124 at 120; weight groups used
// the nearest).
import { WEIGHT_ORDER_BOYS, WEIGHT_ORDER_GIRLS } from '@/lib/hammerScore'

export function njWeight(raw: string | number | null | undefined, gender: 'M' | 'F'): number | null {
  if (raw == null) return null
  const n = typeof raw === 'number' ? raw : Number.parseFloat(String(raw).replace(/[^0-9.]/g, ''))
  if (!Number.isFinite(n) || n <= 0) return null
  const ladder = gender === 'F' ? WEIGHT_ORDER_GIRLS : WEIGHT_ORDER_BOYS   // ascending: the first of two equally near is the lower
  let best = ladder[0]
  for (const c of ladder) if (Math.abs(c - n) < Math.abs(best - n)) best = c
  return best
}

/** the same, as the text the rating tables hold */
export const njWeightText = (raw: string | number | null | undefined, gender: 'M' | 'F'): string | null => { const w = njWeight(raw, gender); return w == null ? null : String(w) }

/** true when the weight is not itself an NJ class (shown as the event's own weight) */
export const isEventWeight = (raw: string | number | null | undefined, gender: 'M' | 'F'): boolean => { const n = Number(raw); return Number.isFinite(n) && n > 0 && njWeight(n, gender) !== n }
