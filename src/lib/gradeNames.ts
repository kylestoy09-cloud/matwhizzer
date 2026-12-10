// Grades next to names for rows that carry a wrestler id and a ready-made name (Kyle 2026-12-09: "for everyone we
// know's class, put a grade next to their name and have it follow … everywhere we can"): one look-up of the wrestlers'
// class years, then "Name, Sr" for the season shown (src/lib/personName.ts withGrade). Server only.
import type { SupabaseClient } from '@supabase/supabase-js'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { withGrade } from '@/lib/personName'

/** wrestler id → graduation year (those with one) */
export async function classYears(ids: (string | null | undefined)[], db: SupabaseClient = createSupabaseAdmin()): Promise<Map<string, number>> {
  const want = [...new Set(ids.filter((x): x is string => !!x))]
  const out = new Map<string, number>()
  for (let i = 0; i < want.length; i += 300) {
    const { data } = await db.from('wrestlers').select('id, graduation_year').in('id', want.slice(i, i + 300)).not('graduation_year', 'is', null)
    for (const r of data ?? []) out.set(r.id as string, Number(r.graduation_year))
  }
  return out
}

/** the rows with each name carrying its grade in seasonId. idKey / nameKey name the fields (default wrestler_id /
 *  wrestler_name); pairs lets one row hold several (a bout's two sides). */
export async function addGrades<T extends Record<string, unknown>>(rows: T[], seasonId: number | null | undefined, pairs: [string, string][] = [['wrestler_id', 'wrestler_name']], db?: SupabaseClient): Promise<T[]> {
  if (!seasonId || !rows.length) return rows
  const years = await classYears(rows.flatMap(r => pairs.map(([id]) => r[id] as string | null)), db)
  if (!years.size) return rows
  return rows.map(r => {
    let o = r
    for (const [id, name] of pairs) {
      const y = years.get(r[id] as string)
      if (y && typeof r[name] === 'string') o = { ...o, [name]: withGrade(r[name] as string, y, seasonId) }
    }
    return o
  })
}
