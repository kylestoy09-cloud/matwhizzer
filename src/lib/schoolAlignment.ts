// A school's district, region and conference for a season (2026-12-04). The admin saves them per side
// ({boys,girls}_school_districts / _regions / _conferences, since the 2026-09-15 split); the profiles still read the old
// shared tables, which have nothing for 2026-27 — every boys profile lost its district / region / conference at the
// 12-02 flip, and Bishop Eustace's never showed (Kyle). Read the side's tables; the old ones only when the side has
// nothing (girls before their rows are in). Two steps: the side tables have no link to districts / regions to embed.
import { supabase } from '@/lib/supabase/public-cached'

export type Alignment = { district: string | null; region: string | null; conference: string | null }

/** season: that season's row; null = the newest on file */
export async function schoolAlignment(g: 'M' | 'F', schoolId: number, season: number | null): Promise<Alignment> {
  const side = g === 'F' ? 'girls' : 'boys'
  const pick = async (side_t: string, old_t: string, col: string) => {
    for (const t of [side_t, old_t]) {
      let q = supabase.from(t).select(`${col}, season_id`).eq('school_id', schoolId)
      if (season != null) q = q.eq('season_id', season)
      const { data } = await q.order('season_id', { ascending: false }).limit(1)
      const v = (data?.[0] as Record<string, unknown> | undefined)?.[col]
      if (v != null) return v
    }
    return null
  }
  const [dId, rId, conf] = await Promise.all([
    pick(`${side}_school_districts`, 'school_districts', 'district_id'),
    pick(`${side}_school_regions`, 'school_regions', 'region_id'),
    pick(`${side}_school_conferences`, 'school_conferences', 'conference'),
  ])
  const [{ data: d }, { data: r }] = await Promise.all([
    dId != null ? supabase.from('districts').select('name').eq('id', dId as number).maybeSingle() : Promise.resolve({ data: null }),
    rId != null ? supabase.from('regions').select('name').eq('id', rId as number).maybeSingle() : Promise.resolve({ data: null }),
  ])
  return { district: (d as { name: string } | null)?.name ?? null, region: (r as { name: string } | null)?.name ?? null, conference: (conf as string | null) ?? null }
}
