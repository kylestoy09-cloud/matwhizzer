// Team point deductions (Kyle 2026-12-11: "add team point deductions - they should be able to designate it for team or
// for a wrestler"). Browser-safe: the reasons and the label the public dual page shows.
export const DEDUCTION_REASONS = [
  'Unsportsmanlike conduct', 'Flagrant misconduct', 'Coach misconduct', 'Bench / team misconduct', 'Fan misconduct',
  'Illegal equipment or uniform', 'Lineup or weigh-in violation', 'Other',
] as const
export type Deduction = { id: number; side: 'a' | 'b'; points: number; reason: string; weight: number | null; wrestler_id: string | null; wrestler_name?: string | null; label?: string; removable?: boolean }
export type DeductionInput = { side: 'a' | 'b'; points: number; reason: string; weight: number | null; wrestler_id: string | null }

/** what the dual page lists: "Unsportsmanlike conduct · 157 John Smith", or the reason alone for the team */
export function deductionLabel(reason: string, weight: number | null, name: string | null) {
  const who = weight != null ? ` · ${weight}${name ? ` ${name}` : ''}` : ''
  return `${reason}${who}`.slice(0, 200)
}

/** the input, checked: a reason (Other needs words), 0.5–10 points (stored as a minus), a weight when for a wrestler */
export function cleanDeduction(b: Record<string, unknown>): DeductionInput | { error: string } {
  const side = b.side === 'a' || b.side === 'b' ? b.side : null
  if (!side) return { error: 'Pick the team' }
  const pts = Math.abs(Number(b.points))
  if (!Number.isFinite(pts) || pts < 0.5 || pts > 10 || (pts * 2) % 1 !== 0) return { error: 'Points: 1, 2, 1.5 …' }
  const reason = String(b.reason ?? '').replace(/\s+/g, ' ').trim().slice(0, 120)
  if (reason.length < 3 || reason === 'Other') return { error: 'Say what it was for' }
  const weight = b.weight == null || b.weight === '' ? null : Number(b.weight)
  if (weight != null && !Number.isInteger(weight)) return { error: 'Pick the weight' }
  const wrestler_id = typeof b.wrestler_id === 'string' && b.wrestler_id ? b.wrestler_id : null
  return { side, points: -pts, reason, weight, wrestler_id }
}
