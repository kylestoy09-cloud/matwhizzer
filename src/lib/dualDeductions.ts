// Team point deductions on a saved dual (coach area → Results, Kyle 2026-12-11). Each goes onto the dual's deductions
// (dual_meet_deductions(_girls); the public dual page lists them), the team score drops by its points and the dual is
// marked edited later. Taking one off is only for those added here (added_by); imported ones stay.
// side: 'a' = team1, 'b' = team2 of the dual. docs/migrations/20261211_coach_deductions.sql
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { logAdmin } from '@/lib/adminLog'
import { deductionLabel, type Deduction, type DeductionInput } from '@/lib/deductionTypes'

type Db = ReturnType<typeof createSupabaseAdmin>
const tables = (g: 'M' | 'F') => g === 'F' ? { dm: 'dual_meets_girls', dd: 'dual_meet_deductions_girls' } : { dm: 'dual_meets', dd: 'dual_meet_deductions' }
const missing = (m: string) => /weight|wrestler_id|added_by/.test(m) ? 'Run docs/migrations/20261211_coach_deductions.sql first' : m
const nameOf = async (db: Db, id: string | null) => {
  if (!id) return null
  const { data } = await db.from('wrestlers').select('first_name, last_name').eq('id', id).maybeSingle()
  return data ? `${data.first_name ?? ''} ${data.last_name ?? ''}`.trim() : null
}

export async function dualDeductions(g: 'M' | 'F', dualId: string, db: Db = createSupabaseAdmin()): Promise<Deduction[]> {
  const { data, error } = await db.from(tables(g).dd).select('*').eq('dual_meet_id', dualId).order('id')
  const rows = error ? (await db.from(tables(g).dd).select('id, label, team1_points, team2_points').eq('dual_meet_id', dualId).order('id')).data ?? [] : data ?? []
  return rows.map(r => {
    const t1 = Number(r.team1_points), t2 = Number(r.team2_points)
    return { id: r.id, side: t1 !== 0 ? 'a' : 'b', points: t1 !== 0 ? t1 : t2, reason: r.label, label: r.label, weight: r.weight ?? null, wrestler_id: r.wrestler_id ?? null, removable: !!r.added_by } as Deduction
  })
}

export async function addDualDeduction(g: 'M' | 'F', dualId: string, d: DeductionInput, who: { email: string | null; schoolId: number | null }, db: Db = createSupabaseAdmin()) {
  const T = tables(g)
  const { data: dual } = await db.from(T.dm).select('team1_score, team2_score').eq('id', dualId).maybeSingle()
  if (!dual) return { error: 'No such dual' }
  const label = deductionLabel(d.reason, d.weight, await nameOf(db, d.wrestler_id))
  const row = { dual_meet_id: dualId, label, team1_points: d.side === 'a' ? d.points : 0, team2_points: d.side === 'b' ? d.points : 0, weight: d.weight, wrestler_id: d.wrestler_id, added_by: who.email ?? 'coach' }
  const { data: ins, error } = await db.from(T.dd).insert(row).select('id').single()
  if (error) return { error: missing(error.message) }
  const now = new Date().toISOString()
  const after = { team1_score: Number(dual.team1_score ?? 0) + row.team1_points, team2_score: Number(dual.team2_score ?? 0) + row.team2_points }
  await db.from(T.dm).update({ ...after, edited_at: now, edited_by: who.email }).eq('id', dualId)
  await logAdmin(db, { admin_email: who.email, action: 'dual_deduction_added', entity_type: 'dual_meet', entity_id: dualId, details: { gender: g, school: who.schoolId, deduction: { id: ins.id, ...row }, before: dual, after } })
  return { ok: true }
}

export async function removeDualDeduction(g: 'M' | 'F', dualId: string, id: number, who: { email: string | null; schoolId: number | null }, db: Db = createSupabaseAdmin()) {
  const T = tables(g)
  const { data: r, error } = await db.from(T.dd).select('*').eq('id', id).eq('dual_meet_id', dualId).maybeSingle()
  if (error) return { error: missing(error.message) }
  if (!r) return { error: 'No such deduction' }
  if (!r.added_by) return { error: 'That one came with the result. Ask Mat Whizzer to change it.' }
  const { data: dual } = await db.from(T.dm).select('team1_score, team2_score').eq('id', dualId).single()
  const del = await db.from(T.dd).delete().eq('id', id)
  if (del.error) return { error: del.error.message }
  const now = new Date().toISOString()
  const after = { team1_score: Number(dual?.team1_score ?? 0) - Number(r.team1_points), team2_score: Number(dual?.team2_score ?? 0) - Number(r.team2_points) }
  await db.from(T.dm).update({ ...after, edited_at: now, edited_by: who.email }).eq('id', dualId)
  await logAdmin(db, { admin_email: who.email, action: 'dual_deduction_removed', entity_type: 'dual_meet', entity_id: dualId, details: { gender: g, school: who.schoolId, deduction: r, before: dual, after } })
  return { ok: true }
}
