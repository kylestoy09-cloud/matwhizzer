// Each school's wrestlers this season (Kyle 2026-12-03: "we can go off of transfers i entered and last years roster
// rolled over too"). The season's confirmed Track roster ({side}_season_rosters) when the school has one; a school with
// none yet gets last season's roster rolled over: last season's Track roster lines (roster_grade_import) minus the
// seniors, plus any lines this season already has there, then the logged transfers (boys_transfers / girls_transfers):
// out of the school drops, into the school joins.
import { countedSchoolless, silentNow } from '@/lib/schoolless'
import { createSupabaseAdmin } from '@/lib/supabase/service'

type Db = ReturnType<typeof createSupabaseAdmin>
export type RosterSource = 'roster' | 'rolled over'

async function pages<T>(q: (from: number, to: number) => PromiseLike<{ data: T[] | null }>) {
  const out: T[] = []
  for (let from = 0; ; from += 1000) { const { data } = await q(from, from + 999); out.push(...(data ?? [])); if (!data || data.length < 1000) break }
  return out
}
const chunk = <T,>(a: T[], n = 200) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n))

/** schoolIds null = every school */
export async function seasonRosters(g: 'M' | 'F', seasonId: number, schoolIds: number[] | null, db: Db = createSupabaseAdmin()) {
  const side = g === 'F' ? 'girls' : 'boys'
  const out = new Map<number, { source: RosterSource; wrestlers: Set<string> }>()
  const add = (s: number, w: string, source: RosterSource) => { const r = out.get(s) ?? { source, wrestlers: new Set<string>() }; r.wrestlers.add(w); out.set(s, r) }
  // 1. the season's confirmed rosters
  for (const ids of schoolIds ? chunk(schoolIds) : [null]) {
    const rows = await pages<{ school_id: number; wrestler_id: string }>((f, t) => {
      let q = db.from(`${side}_season_rosters`).select('school_id, wrestler_id').eq('season_id', seasonId).eq('status', 'confirmed').not('wrestler_id', 'is', null)
      if (ids) q = q.in('school_id', ids)
      return q.order('id').range(f, t)
    })
    for (const r of rows) add(r.school_id, r.wrestler_id, 'roster')
  }
  const have = new Set(out.keys())
  // 2. no roster yet: last season's lines (not seniors) and this season's, then the transfers
  const lines: { school_id: number; wrestler_id: string; grade: string | null; season_id: number }[] = []
  for (const ids of schoolIds ? chunk(schoolIds.filter(s => !have.has(s))) : [null]) {
    if (ids && !ids.length) continue
    lines.push(...await pages<{ school_id: number; wrestler_id: string; grade: string | null; season_id: number }>((f, t) => {
      let q = db.from('roster_grade_import').select('school_id, wrestler_id, grade, season_id').eq('gender', g).in('season_id', [seasonId - 1, seasonId]).not('wrestler_id', 'is', null).not('school_id', 'is', null)
      if (ids) q = q.in('school_id', ids)
      return q.order('id').range(f, t)
    }))
  }
  for (const l of lines) if (!have.has(l.school_id) && !(l.season_id === seasonId - 1 && l.grade === 'Sr')) add(l.school_id, l.wrestler_id, 'rolled over')
  const { data: tr } = await db.from(`${side}_transfers`).select('wrestler_id, from_school_id, to_school_id').eq('season_id', seasonId)
  for (const t of tr ?? []) {
    const from = t.from_school_id != null ? out.get(t.from_school_id) : undefined
    if (from && from.source === 'rolled over') from.wrestlers.delete(t.wrestler_id)
    if (t.to_school_id != null && !have.has(t.to_school_id) && (!schoolIds || schoolIds.includes(t.to_school_id))) add(t.to_school_id, t.wrestler_id, 'rolled over')
  }
  // schoolless returners counted on their last school's team for now (src/lib/schoolless.ts, Kyle 2026-12-07)
  for (const [s, list] of await countedSchoolless(db, g, seasonId, schoolIds)) if (out.has(s)) for (const x of list) out.get(s)!.wrestlers.add(x.wrestlerId)
  // held silently (not wrestling yet): on no team until his first bout
  const silent = await silentNow(db, seasonId)
  if (silent.size) for (const r of out.values()) for (const id of silent) r.wrestlers.delete(id)
  return out
}
