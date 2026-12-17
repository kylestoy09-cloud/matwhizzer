// Snap Shot helpers for the 7 Things Hub (Kyle 2026-12-07).
// - profileNames: the report shows each wrestler's profile name, never the name as it was imported (the bout's
//   *_name_raw); a bout side with no linked profile reads 'TBD'. Applied to the day's bouts before anything reads them,
//   so every Snap Shot table (and the Daily Reports built from it) carries profile names.
// - ExtraScope: a report for any set of schools (a girls section, a group, district, region, county, conference),
//   built the same way as a section's, on demand and never saved.
import type { SupabaseClient } from '@supabase/supabase-js'

export type ExtraScope = {
  key: string
  schoolIds: number[]
  /** the published team list to use for its Top 25 (else the State list, only this group's schools) */
  rank?: { scope: string; id: string }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any>

/** id → "First Last" for every id given (150 at a time) */
export async function profileNameMap(db: Db, ids: Iterable<string>): Promise<Map<string, string>> {
  const list = [...new Set([...ids].filter(Boolean))]
  const out = new Map<string, string>()
  // eight requests at a time, not one after another (2026-12-17: 45 lookups in a row were 6 of the Snap Shot's 11 seconds)
  const chunks: string[][] = []
  for (let i = 0; i < list.length; i += 150) chunks.push(list.slice(i, i + 150))
  for (let i = 0; i < chunks.length; i += 8) {
    for (const { data, error } of await Promise.all(chunks.slice(i, i + 8).map(c => db.from('wrestlers').select('id, first_name, last_name').in('id', c)))) {
      if (error) throw new Error(`wrestler names: ${error.message}`)
      for (const w of data ?? []) out.set(w.id as string, `${w.first_name ?? ''} ${w.last_name ?? ''}`.trim())
    }
  }
  return out
}

/** Rewrite each bout's two name fields with the profile names (unlinked = 'TBD') */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function profileNames(db: Db, bouts: any[], f = { aId: 'wrestler_a_id', bId: 'wrestler_b_id', aName: 'wrestler_a_name_raw', bName: 'wrestler_b_name_raw' }): Promise<void> {
  const names = await profileNameMap(db, bouts.flatMap(b => [b[f.aId], b[f.bId]]))
  for (const b of bouts) {
    b[f.aName] = (b[f.aId] && names.get(b[f.aId])) || 'TBD'
    b[f.bName] = (b[f.bId] && names.get(b[f.bId])) || 'TBD'
  }
}
