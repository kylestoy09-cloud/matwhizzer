// Co-ops season by season (Kyle 2026-11-28: "if there are new combos… mark one inactive and make the other one a co-op…
// same with co-ops that split. i need to be able to activate old profiles if they were marked inactive due to a co-op").
// A co-op for a season and side: the primary school carries the co-op's name that season (school_season_names) and is
// marked combined on the side's list ({side}_schools); each partner is inactive that season, merged into the primary
// (inactive_school_seasons.merged_into_school_id). Past seasons are untouched: no season-name row = the school's own name.
// A split reverses it for the season: the partner is active again; the primary loses the co-op name when no partner is
// left. Every change is logged (admin_activity_log) with the rows it replaced.
import { logAdmin } from '@/lib/adminLog'
import type { SupabaseClient } from '@supabase/supabase-js'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, any, any>
export type Side = 'boys' | 'girls'
const g = (side: Side) => (side === 'boys' ? 'M' : 'F')

export async function makeCoop(db: Db, side: Side, seasonId: number, primaryId: number, partnerIds: number[], name: string, by: string | null): Promise<string | null> {
  const G = g(side)
  const before = {
    name: (await db.from('school_season_names').select('*').eq('school_id', primaryId).eq('season_id', seasonId).eq('gender', G)).data,
    list: (await db.from(`${side}_schools`).select('*').eq('school_id', primaryId)).data,
    inactive: (await db.from('inactive_school_seasons').select('*').in('school_id', partnerIds).eq('season_id', seasonId).eq('gender', G)).data,
  }
  const n = name.trim()
  if (!n) return 'Name the co-op'
  // the partners first, the co-op's name last (2026-12-06: a refused partner left Belvidere renamed with no partners)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let r: any
  // a partner that carries a co-op of its own (Kyle 2026-12-06: "combine two schools with a third"): its partners move to
  // the new carrier, so none is left merged into a school that's now inactive itself
  const { data: carried } = await db.from('inactive_school_seasons').select('school_id, merged_into_school_id').in('merged_into_school_id', partnerIds).eq('season_id', seasonId).eq('gender', G)
  for (const c of carried ?? []) {
    if (c.school_id === primaryId) { r = await db.from('inactive_school_seasons').delete().eq('school_id', primaryId).eq('season_id', seasonId).eq('gender', G); if (r.error) return `inactive_school_seasons: ${r.error.message}`; continue }
    r = await db.from('inactive_school_seasons').update({ merged_into_school_id: primaryId }).eq('school_id', c.school_id).eq('season_id', seasonId).eq('gender', G)
    if (r.error) return /duplicate key|pkey/i.test(r.error.message) ? `inactive_school_seasons: ${r.error.message} — run docs/migrations/20261206_inactive_school_seasons_gender_pk.sql (a school inactive on the other side this season)` : `inactive_school_seasons: ${r.error.message}`
  }
  // the carrier itself can't stay inactive (it was a partner before)
  { const own = await db.from('inactive_school_seasons').delete().eq('school_id', primaryId).eq('season_id', seasonId).eq('gender', G).not('merged_into_school_id', 'is', null); if (own.error) return `inactive_school_seasons: ${own.error.message}` }
  for (const p of partnerIds) {
    const have = (before.inactive ?? []).find(x => x.school_id === p)
    r = have
      ? await db.from('inactive_school_seasons').update({ merged_into_school_id: primaryId }).eq('school_id', p).eq('season_id', seasonId).eq('gender', G)
      : await db.from('inactive_school_seasons').insert({ school_id: p, season_id: seasonId, gender: G, merged_into_school_id: primaryId })
    if (r.error) return /duplicate key|pkey/i.test(r.error.message) ? `inactive_school_seasons: ${r.error.message} — run docs/migrations/20261206_inactive_school_seasons_gender_pk.sql (a school inactive on the other side this season)` : `inactive_school_seasons: ${r.error.message}`
  }
  r = await db.from('school_season_names').upsert({ school_id: primaryId, season_id: seasonId, gender: G, display_name: n }, { onConflict: 'school_id,season_id,gender' })
  if (r.error) return `school_season_names: ${r.error.message}`
  r = await db.from(`${side}_schools`).update({ display_name: n, is_combined: true }).eq('school_id', primaryId)
  if (r.error) return `${side}_schools: ${r.error.message}`
  await logAdmin(db, { admin_email: by, action: `coop_make_${side}`, details: { seasonId, primaryId, partnerIds, name: n, before, movedFromPartners: carried ?? [] } })
  return null
}

/** a program active again this season (a co-op split, or an inactive mark undone) */
export async function reactivate(db: Db, side: Side, seasonId: number, schoolId: number, by: string | null): Promise<string | null> {
  const G = g(side)
  const { data: row } = await db.from('inactive_school_seasons').select('*').eq('school_id', schoolId).eq('season_id', seasonId).eq('gender', G).maybeSingle()
  if (!row) return 'Not inactive this season'
  const primary = row.merged_into_school_id as number | null
  const r = await db.from('inactive_school_seasons').delete().eq('school_id', schoolId).eq('season_id', seasonId).eq('gender', G)
  if (r.error) return r.error.message
  let undone: unknown = null
  if (primary != null) {
    // the co-op it was in: when no partner is left merged into it, the primary goes back to its own name
    const { data: others } = await db.from('inactive_school_seasons').select('school_id').eq('merged_into_school_id', primary).eq('season_id', seasonId).eq('gender', G)
    if (!others?.length) {
      const { data: nm } = await db.from('school_season_names').select('*').eq('school_id', primary).eq('season_id', seasonId).eq('gender', G)
      const { data: own } = await db.from('schools').select('display_name').eq('id', primary).single()
      undone = { seasonName: nm }
      await db.from('school_season_names').delete().eq('school_id', primary).eq('season_id', seasonId).eq('gender', G)
      if (own) await db.from(`${side}_schools`).update({ display_name: own.display_name, is_combined: false }).eq('school_id', primary)
    }
  }
  await logAdmin(db, { admin_email: by, action: `coop_reactivate_${side}`, details: { seasonId, schoolId, inactiveRow: row, undone } })
  return null
}
