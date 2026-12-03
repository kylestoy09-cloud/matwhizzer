// Memorial tournaments (Kyle 2026-11-28): the mark and the honoree's story belong to the tournament, not one season,
// so they're kept against its first edition (the in_season_tournaments.prior_id chain back to the start). Admin reads
// and writes go through the server key. docs/migrations/20261128_tournament_memorials.sql
import type { SupabaseClient } from '@supabase/supabase-js'

export type Memorial = { root_id: string; is_memorial: boolean; guessed: boolean; honoree: string | null; story: string | null; photo_url: string | null; sources: string | null; live?: boolean; live_at?: string | null }
export const memorialTable = (g: 'M' | 'F') => (g === 'F' ? 'girls_tournament_memorials' : 'boys_tournament_memorials')
const editionTable = (g: 'M' | 'F') => (g === 'F' ? 'in_season_tournaments_girls' : 'in_season_tournaments')

/** each edition id → the first edition of its tournament */
export async function rootsOf(db: SupabaseClient, g: 'M' | 'F'): Promise<Map<string, string>> {
  const { data, error } = await db.from(editionTable(g)).select('id, prior_id').limit(10000)
  if (error) throw new Error(error.message)
  const prior = new Map((data ?? []).map(r => [r.id as string, (r.prior_id as string | null) ?? null]))
  const out = new Map<string, string>()
  for (const id of prior.keys()) {
    let cur = id, n = 0
    while (prior.get(cur) && prior.has(prior.get(cur)!) && n++ < 50) cur = prior.get(cur)!
    out.set(id, cur)
  }
  return out
}

/** the memorial rows by first edition (empty before the migration) */
export async function memorialsByRoot(db: SupabaseClient, g: 'M' | 'F'): Promise<Map<string, Memorial>> {
  const { data, error } = await db.from(memorialTable(g)).select('*').limit(5000)
  if (error) return new Map()
  return new Map((data ?? []).map(r => [r.root_id as string, r as Memorial]))
}

/** one edition → its tournament's first edition, walking prior_id back (the public page: a few small reads, not the whole table) */
export async function rootOf(db: SupabaseClient, g: 'M' | 'F', id: string): Promise<string> {
  let cur = id
  for (let n = 0; n < 50; n++) {
    const { data } = await db.from(editionTable(g)).select('prior_id').eq('id', cur).maybeSingle()
    const p = (data?.prior_id as string | null) ?? null
    if (!p || p === cur) break
    cur = p
  }
  return cur
}
