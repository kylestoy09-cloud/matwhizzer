// Terminator awards, stored (Kyle 2026-11-30: "do this nightly and have everything link once"): each district /
// region / state's fastest total mat time winner (the *_mat_time functions, champions only), one row per event in
// postseason_terminators (docs/migrations/20261130_postseason_terminators.sql). Filled for every season once
// (scripts/backfill_terminators_20261130.mts), then the season in progress by the nightly leaderboard job
// (src/app/api/admin/refresh-leaderboards/route.ts). Wrestler profiles read their own rows.
import type { SupabaseClient } from '@supabase/supabase-js'

type Event = { level: 'district' | 'region' | 'state'; num: number }

/** The postseason events a season has on file for a gender, from the tournaments' names (as the profile reads them) */
async function eventsOf(db: SupabaseClient, gender: 'M' | 'F', season: number): Promise<Event[]> {
  const types = gender === 'F' ? ['districts', 'girls_regions', 'girls_state'] : ['districts', 'regions', 'boys_state']
  const { data, error } = await db.from('tournaments').select('name, tournament_type').eq('gender', gender).eq('season_id', season).in('tournament_type', types).limit(5000)
  if (error) throw new Error(`tournaments: ${error.message}`)
  const out = new Map<string, Event>()
  for (const t of data ?? []) {
    const e: Event | null = t.tournament_type === 'districts' ? (/District (\d+)$/.exec(t.name) ? { level: 'district', num: Number(/District (\d+)$/.exec(t.name)![1]) } : null)
      : /regions/.test(t.tournament_type) ? (/r(\d+)$/i.exec(t.name) ? { level: 'region', num: Number(/r(\d+)$/i.exec(t.name)![1]) } : null)
      : { level: 'state', num: 0 }
    if (e) out.set(`${e.level}|${e.num}`, e)
  }
  return [...out.values()]
}

/** Recomputes and stores the Terminator of every postseason event in the given seasons; returns rows written */
export async function refreshTerminators(db: SupabaseClient, gender: 'M' | 'F', seasons: number[]): Promise<{ events: number; winners: number }> {
  let events = 0, winners = 0
  for (const season of seasons) {
    const evs = await eventsOf(db, gender, season)
    const rows: { gender: string; season_id: number; level: string; num: number; wrestler_id: string; total_seconds: number | null; refreshed_at: string }[] = []
    for (const e of evs) {
      const { data, error } = e.level === 'district' ? await db.rpc('district_mat_time', { p_district: e.num, p_gender: gender, p_season: season })
        : e.level === 'region' ? (gender === 'F' ? await db.rpc('girls_region_mat_time', { p_region: e.num, p_season: season }) : await db.rpc('region_mat_time', { p_region: e.num, p_gender: gender, p_season: season }))
        : await db.rpc('state_mat_time', { p_gender: gender, p_season: season })
      if (error) throw new Error(`${e.level} ${e.num} ${season}: ${error.message}`)
      const top = ((data ?? []) as { wrestler_id: string | null; total_seconds: number | null }[])[0]
      events++
      if (top?.wrestler_id) rows.push({ gender, season_id: season, level: e.level, num: e.num, wrestler_id: top.wrestler_id, total_seconds: top.total_seconds ?? null, refreshed_at: new Date().toISOString() })
    }
    // the season's rows are replaced: the new winners written first (upsert on the event), then the events that have
    // none any more removed — a failed write leaves the old rows, never an empty season (review 2026-11-30)
    if (rows.length) { const up = await db.from('postseason_terminators').upsert(rows, { onConflict: 'gender,season_id,level,num' }); if (up.error) throw new Error(`postseason_terminators upsert: ${up.error.message}`) }
    const { data: have, error: hErr } = await db.from('postseason_terminators').select('level, num').eq('gender', gender).eq('season_id', season)
    if (hErr) throw new Error(`postseason_terminators read: ${hErr.message}`)
    const keep = new Set(rows.map(r => `${r.level}|${r.num}`))
    for (const h of (have ?? []).filter(h => !keep.has(`${h.level}|${h.num}`))) {
      const del = await db.from('postseason_terminators').delete().eq('gender', gender).eq('season_id', season).eq('level', h.level).eq('num', h.num)
      if (del.error) throw new Error(`postseason_terminators delete: ${del.error.message}`)
    }
    winners += rows.length
  }
  return { events, winners }
}
