// The school directory for a season (2026-12-04). The school_directory RPC lists a season's schools from its POSTSEASON
// entries — a season under way has none until February, so the new season's directory would have been empty from the
// day competition begins (found when Kyle couldn't find Bishop Eustace, a new program). Now: the RPC's schools, plus —
// for the season being wrestled — every NJ program on this season's confirmed rosters or pushed schedule (a co-op's
// combined program, never its member schools). Rows as the RPC gives them.
import { unstable_cache } from 'next/cache'
import { supabase as publicDb } from '@/lib/supabase/public-cached'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { getSeasons } from '@/lib/seasons-server'

export type DirRow = { school: string; school_name: string; school_id: number | null; total_points: number; wrestler_count: number }

async function seasonPrograms(g: 'M' | 'F', season: number): Promise<{ id: number; wrestlers: number }[]> {
  const db = createSupabaseAdmin()
  const side = g === 'F' ? 'girls' : 'boys'
  const counts = new Map<number, number>()
  for (let from = 0; ; from += 1000) {
    const { data } = await db.from(`${side}_season_rosters`).select('school_id').eq('season_id', season).eq('status', 'confirmed').order('id').range(from, from + 999)
    for (const r of data ?? []) counts.set(r.school_id, (counts.get(r.school_id) ?? 0) + 1)
    if (!data || data.length < 1000) break
  }
  const { data: evs } = await db.from(`${side}_schedule_events`).select('teams').eq('season_id', season).eq('status', 'pushed').limit(5000)
  for (const e of evs ?? []) for (const t of (e.teams ?? []) as number[]) if (!counts.has(t)) counts.set(t, 0)
  return [...counts].map(([id, wrestlers]) => ({ id, wrestlers }))
}
const programsCached = (g: 'M' | 'F', season: number) => unstable_cache(() => seasonPrograms(g, season), ['season-directory-programs', g, String(season)], { revalidate: 600 })()

export async function schoolDirectory(g: 'M' | 'F', season: number): Promise<DirRow[]> {
  const { data } = await publicDb.rpc('school_directory', { p_gender: g, p_season: season })
  const rows = (data ?? []) as DirRow[]
  const seasons = await getSeasons()
  const newest = Math.max(...seasons.map(s => s.id))
  if (season < newest) return rows   // a finished season: its postseason is the directory
  const have = new Set(rows.map(r => r.school_id))
  const progs = (await programsCached(g, season).catch(() => seasonPrograms(g, season))).filter(p => !have.has(p.id))
  if (!progs.length) return rows
  const { data: sch } = await createSupabaseAdmin().from('schools').select('id, display_name, is_nj, is_combined').in('id', progs.map(p => p.id))
  const ok = new Map((sch ?? []).filter(s => s.is_nj && !s.is_combined).map(s => [s.id as number, s.display_name as string]))
  const add = progs.filter(p => ok.has(p.id)).map(p => ({ school: ok.get(p.id)!, school_name: ok.get(p.id)!, school_id: p.id, total_points: 0, wrestler_count: p.wrestlers }))
  return [...rows, ...add].sort((a, b) => a.school_name.localeCompare(b.school_name))
}
