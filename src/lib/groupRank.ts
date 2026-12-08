// Preseason county / conference / region rankings (Kyle 2026-12-04: "regions, conferences and counties as a collective
// ranking out the top 7 for each ... take all wrestlers in each county, and take the average wrr for entire county then
// do it by weight. so we can see which counties have the best 106 wrestlers, top 7"). Preseason only.
// Wrestlers: every rated wrestler on a school's roster this season (the confirmed Track roster, or last season's rolled
// over with the transfers — src/lib/rolledRoster.ts) with a WRR this season, at his rating's weight. The school's
// county (schools.county), conference and region for this season ({side}_school_conferences / _regions, the newest row
// up to this season). Overall = the average of all of them; a weight = the average of those at the weight (a
// conference at a weight: its top 6 there, divided by 6). The order
// starts from Kyle's saved order, else the averages; storage preseason_group_rankings (weight 0 = overall).
import type { SupabaseClient } from '@supabase/supabase-js'
import { seasonRosters } from '@/lib/rolledRoster'
import { WHIZ_WEIGHTS, type Side } from '@/lib/whizRank'
import { getWorkingSeason } from '@/lib/season-context'
import type { createSupabaseAdmin } from '@/lib/supabase/service'
import { shortMemo } from '@/lib/shortMemo'

export const GROUP_TOP = 7
export const CONF_WEIGHT_TOP = 6
export const COUNTY_WEIGHT_TOP = 25
export type GroupKind = 'county' | 'conference' | 'region' | 'district'   // district: Kyle 2026-12-05
export const GROUP_KINDS: GroupKind[] = ['county', 'conference', 'region', 'district']
const seasonLabel = (id: number) => `${id - 1}-${String(id).slice(2)}`

// last season's postseason (Kyle 2026-12-05): county and conference lists show district champs, region placers
// (1st–6th), state qualifiers (a State entry) and State podium (1st–8th); region and district lists show State podium
export type Postseason = { district_champs: number; region_placers: number; state_qualifiers: number; state_podium: number }
export type GroupRow = {
  name: string; avg: number; wrestlers: number; schools: number; post: Postseason | null
  top: { wrestler_id: string; name: string; school: string; wrr: number; weight: string | null }[]
  rank: number | null; avg_rank: number
}

/** each school's county, conference and region this season */
export async function schoolGroups(db: SupabaseClient, g: Side, seasonId: number) {
  const side = g === 'F' ? 'girls' : 'boys'
  const out = new Map<number, Record<GroupKind, string | null> & { name: string }>()
  const { data: schools, error } = await db.from('schools').select('id, display_name, county').eq('is_nj', true)
  if (error) throw new Error(`schools: ${error.message}`)
  for (const s of schools ?? []) out.set(s.id as number, { name: s.display_name as string, county: (s.county as string | null) ?? null, conference: null, region: null, district: null })
  // the newest row up to this season
  const newest = async <T extends { school_id: number; season_id: number }>(t: string, col: string) => {
    const rows: T[] = []
    for (let from = 0; ; from += 1000) {
      const { data, error: e } = await db.from(t).select(`school_id, season_id, ${col}`).lte('season_id', seasonId).order('school_id').order('season_id').range(from, from + 999)
      if (e) throw new Error(`${t}: ${e.message}`)
      rows.push(...((data ?? []) as unknown as T[]))
      if (!data || data.length < 1000) break
    }
    const m = new Map<number, T>()
    for (const r of rows) if (!m.has(r.school_id) || m.get(r.school_id)!.season_id < r.season_id) m.set(r.school_id, r)
    return m
  }
  const [conf, reg, dist, { data: regions }, { data: districts }] = await Promise.all([
    newest<{ school_id: number; season_id: number; conference: string | null }>(`${side}_school_conferences`, 'conference'),
    newest<{ school_id: number; season_id: number; region_id: number | null }>(`${side}_school_regions`, 'region_id'),
    newest<{ school_id: number; season_id: number; district_id: number | null }>(`${side}_school_districts`, 'district_id'),
    db.from('regions').select('id, name'),
    db.from('districts').select('id, name'),
  ])
  const districtName = new Map((districts ?? []).map(d => [d.id as number, d.name as string]))
  const regionName = new Map((regions ?? []).map(r => [r.id as number, r.name as string]))
  for (const [id, s] of out) {
    s.conference = conf.get(id)?.conference ?? null
    const r = reg.get(id)?.region_id
    s.region = r != null ? regionName.get(r) ?? null : null
    const d = dist.get(id)?.district_id
    s.district = d != null ? districtName.get(d) ?? null : null
  }
  return out
}

/** every rated wrestler on a roster this season, with his school's groups */
async function ratedWrestlers(db: SupabaseClient, g: Side, seasonId: number) {
  const [rosters, groups] = await Promise.all([seasonRosters(g, seasonId, null, db as ReturnType<typeof createSupabaseAdmin>), schoolGroups(db, g, seasonId)])
  const schoolOf = new Map<string, number>()
  for (const [s, r] of rosters) if (groups.has(s)) for (const w of r.wrestlers) schoolOf.set(w, s)
  const ids = [...schoolOf.keys()]
  const out: { wrestler_id: string; name: string; school_id: number; wrr: number; weight: string | null }[] = []
  const names = new Map<string, string>()
  for (let i = 0; i < ids.length; i += 300) {
    const [{ data, error }, { data: ws }] = await Promise.all([
      db.from('wrestler_hammer_scores').select('wrestler_id, hammer_score, weight_class').eq('season', seasonLabel(seasonId)).eq('gender', g).in('wrestler_id', ids.slice(i, i + 300)),
      db.from('wrestlers').select('id, first_name, last_name, suffix').in('id', ids.slice(i, i + 300)),
    ])
    if (error) throw new Error(`wrestler_hammer_scores: ${error.message}`)
    for (const w of ws ?? []) names.set(w.id as string, [w.first_name, w.last_name, w.suffix].filter(Boolean).join(' '))
    for (const r of data ?? []) out.push({ wrestler_id: r.wrestler_id as string, name: '', school_id: schoolOf.get(r.wrestler_id as string)!, wrr: Number(r.hammer_score) || 0, weight: r.weight_class as string | null })
  }
  for (const r of out) r.name = names.get(r.wrestler_id) ?? '—'
  return { wrestlers: out, groups }
}

/** each wrestler's postseason last season: district champ, region place, State entry, State place */
async function lastPostseason(db: SupabaseClient, g: Side, seasonId: number, ids: string[]) {
  const out = new Map<string, { dc: boolean; rp: boolean; sq: boolean; sp: boolean }>()
  const { data: ts, error } = await db.from('tournaments').select('id, tournament_type').eq('season_id', seasonId - 1).eq('gender', g)
  if (error) throw new Error(`tournaments: ${error.message}`)
  const level = new Map((ts ?? []).map(t => [t.id as number, /state/.test(t.tournament_type) ? 'state' : /region/.test(t.tournament_type) ? 'region' : t.tournament_type === 'districts' ? 'district' : '']))
  const tIds = [...level].filter(([, l]) => l).map(([id]) => id)
  if (!tIds.length) return out
  for (let i = 0; i < ids.length; i += 200) {
    const { data: es, error: e1 } = await db.from('tournament_entries').select('id, wrestler_id, tournament_id').in('wrestler_id', ids.slice(i, i + 200)).in('tournament_id', tIds)
    if (e1) throw new Error(`tournament_entries: ${e1.message}`)
    const byEntry = new Map((es ?? []).map(e => [e.id as number, e]))
    for (const e of es ?? []) if (level.get(e.tournament_id) === 'state') { const f = out.get(e.wrestler_id) ?? { dc: false, rp: false, sq: false, sp: false }; f.sq = true; out.set(e.wrestler_id, f) }
    const eIds = [...byEntry.keys()]
    for (let j = 0; j < eIds.length; j += 200) {
      const { data: pl, error: e2 } = await db.from('placements').select('entry_id, place').in('entry_id', eIds.slice(j, j + 200))
      if (e2) throw new Error(`placements: ${e2.message}`)
      for (const p of pl ?? []) {
        const e = byEntry.get(p.entry_id as number)!, l = level.get(e.tournament_id), f = out.get(e.wrestler_id) ?? { dc: false, rp: false, sq: false, sp: false }
        if (l === 'district' && p.place === 1) f.dc = true
        if (l === 'region' && p.place >= 1 && p.place <= 6) f.rp = true
        if (l === 'state' && p.place >= 1 && p.place <= 8) f.sp = true
        out.set(e.wrestler_id, f)
      }
    }
  }
  return out
}

export async function groupBoard(db: SupabaseClient, g: Side, kind: GroupKind, weight: number) {
  if (!GROUP_KINDS.includes(kind)) throw new Error(`Unknown kind ${kind}`)
  const season = await getWorkingSeason(g)
  // shared by every list built in the next 2 minutes (the pre-build, tab clicks): one read, not one per list
  const { wrestlers, groups } = await shortMemo(`group-rated|${g}|${season.id}`, 120_000, () => ratedWrestlers(db, g, season.id))
  const by = new Map<string, typeof wrestlers>()
  for (const w of wrestlers) {
    if (weight && w.weight !== String(weight)) continue
    const k = groups.get(w.school_id)?.[kind]
    if (!k) continue
    by.set(k, [...(by.get(k) ?? []), w])
  }
  // a conference at a weight: its top 6 there (Kyle 2026-12-05: "top 6 at each weight class for each conference"),
  // fewer than 6 counting the empty spots as 0
  const sixes = kind === 'conference' && weight > 0
  // counties overall (Kyle 2026-12-05): every county counts as many of its best as the county with the fewest rated
  // wrestlers has ("cumberland has 49 wrestlers so just take the top 49 wrestlers from every county")
  // conferences overall too (Kyle 2026-12-05: "do an overall min")
  // girls counties (Kyle 2026-12-07: the smallest county "won't work for the girls"): overall and at each weight, every
  // county counts its top N, N = the average county size there, always rounded up (5.3 → 6); fewer than N = 0s
  const girlsAvg = g === 'F' && kind === 'county' && by.size ? Math.ceil([...by.values()].reduce((a, ws) => a + ws.length, 0) / by.size) : null
  const even = !girlsAvg && (kind === 'county' || kind === 'conference') && weight === 0 ? Math.min(...[...by.values()].map(ws => ws.length)) : null
  // counties at a weight (Kyle 2026-12-05): "take the top 25 for each weight and if a county only has 20, give them 5
  // 0's in their average"
  const county25 = !girlsAvg && kind === 'county' && weight > 0
  // last season's postseason for every rated wrestler, read once and shared
  const post = await shortMemo(`group-post|${g}|${season.id}`, 120_000, () => lastPostseason(db, g, season.id, wrestlers.map(w => w.wrestler_id)))
  const tally = (ws: typeof wrestlers): Postseason | null => {
    if (!post) return null
    const f = ws.map(w => post.get(w.wrestler_id)).filter(x => !!x)
    return { district_champs: f.filter(x => x!.dc).length, region_placers: f.filter(x => x!.rp).length, state_qualifiers: f.filter(x => x!.sq).length, state_podium: f.filter(x => x!.sp).length }
  }
  const avgs = [...by].map(([name, all]) => {
    const cap = girlsAvg ?? (sixes ? CONF_WEIGHT_TOP : county25 ? COUNTY_WEIGHT_TOP : even)
    const ws = cap ? [...all].sort((a, b) => b.wrr - a.wrr).slice(0, cap) : all
    return {
    name, avg: Math.round(ws.reduce((a, w) => a + w.wrr, 0) / (girlsAvg ?? (sixes ? CONF_WEIGHT_TOP : county25 ? COUNTY_WEIGHT_TOP : ws.length)) * 100) / 100, wrestlers: all.length, schools: new Set(all.map(w => w.school_id)).size, post: tally(all),
    top: [...all].sort((a, b) => b.wrr - a.wrr).slice(0, 10).map(w => ({ wrestler_id: w.wrestler_id, name: w.name, school: groups.get(w.school_id)?.name ?? '', wrr: w.wrr, weight: w.weight })),
  } }).sort((a, b) => b.avg - a.avg)
  const { data: saved } = await db.from('preseason_group_rankings').select('names').eq('gender', g).eq('season_id', season.id).eq('kind', kind).eq('weight', weight).maybeSingle()
  const pos = new Map(((saved?.names as string[] | undefined) ?? []).map((n, i) => [n, i]))
  const avgRank = new Map(avgs.map((a, i) => [a.name, i + 1]))
  const ordered = [...avgs].sort((a, b) => {
    const pa = pos.get(a.name), pb = pos.get(b.name)
    if (pa != null && pb != null) return pa - pb
    if (pa != null) return -1
    if (pb != null) return 1
    return b.avg - a.avg
  })
  const rows: GroupRow[] = ordered.map((a, i) => ({ ...a, rank: i < GROUP_TOP ? i + 1 : null, avg_rank: avgRank.get(a.name)! }))
  // schools on a roster with no county / conference / region on file (left out of this kind)
  const missing = new Set(wrestlers.filter(w => !groups.get(w.school_id)?.[kind]).map(w => groups.get(w.school_id)?.name ?? '')).size
  return { kind, weight, rows, saved: !!saved, source: saved ? 'saved' : girlsAvg ? `average of the top ${girlsAvg} (the average county size, rounded up; fewer = 0s)` : sixes ? `average of the top ${CONF_WEIGHT_TOP}` : county25 ? `average of the top ${COUNTY_WEIGHT_TOP}` : even ? `average of each one's top ${even} (the smallest ${kind}'s count)` : 'average WRR', missing, counted: girlsAvg ?? (sixes ? CONF_WEIGHT_TOP : county25 ? COUNTY_WEIGHT_TOP : even) }
}

/** which kind/weight lists are saved */
export async function groupSaved(db: SupabaseClient, g: Side) {
  const season = await getWorkingSeason(g)
  const { data, error } = await db.from('preseason_group_rankings').select('kind, weight').eq('gender', g).eq('season_id', season.id)
  return { saved: (data ?? []).map(r => `${r.kind}|${r.weight}`), tableMissing: !!error && /preseason_group_rankings/.test(error.message), weights: WHIZ_WEIGHTS[g] }
}

export async function saveGroupList(db: SupabaseClient, g: Side, kind: GroupKind, weight: number, names: string[], who: string | null) {
  if (!GROUP_KINDS.includes(kind)) throw new Error(`Unknown kind ${kind}`)
  if (weight !== 0 && !WHIZ_WEIGHTS[g].includes(weight)) throw new Error(`Unknown weight ${weight}`)
  const season = await getWorkingSeason(g)
  const board = await groupBoard(db, g, kind, weight)
  const avg = new Map(board.rows.map(r => [r.name, r.avg]))
  const list = [...new Set(names.map(String))].filter(n => avg.has(n)).slice(0, GROUP_TOP)
  const { error } = await db.from('preseason_group_rankings').upsert({
    gender: g, season_id: season.id, kind, weight, names: list, avg_wrr: Object.fromEntries(list.map(n => [n, avg.get(n)])), saved_by: who, saved_at: new Date().toISOString(),
  }, { onConflict: 'gender,season_id,kind,weight' })
  if (error) throw new Error(/preseason_group_rankings/.test(error.message) ? 'Run docs/migrations/20261205_preseason_group_rankings.sql first' : error.message)
  return { saved: list.length }
}
