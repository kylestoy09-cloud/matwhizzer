// Freshman starting points (Kyle 2026-12-04). This season's Track freshmen linked to the Middle School / Off-Season Hubs
// (their roster line's prospect links) with a scored result get starting postseason points, so a Super 32 placer doesn't
// start at 0. The offseason score (src/lib/offseasonScore.ts) only ranks the results and suggests a band — it has no
// bearing on WRR; Kyle sets each freshman's points weight by weight (freshman_start_points).
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { getWorkingSeason } from '@/lib/season-context'
import { championRating, placementScore } from '@/lib/offseasonScore'
import { WEIGHT_ORDER_BOYS, WEIGHT_ORDER_GIRLS } from '@/lib/hammerScore'

type Db = ReturnType<typeof createSupabaseAdmin>
// Kyle 2026-12-04: "these bands are decent enough for a start"
export const BANDS: { min: number; points: number; label: string }[] = [
  { min: 80, points: 32, label: 'a state qualifier' }, { min: 65, points: 20, label: 'a district champ' },
  { min: 50, points: 16, label: 'a district runner-up' }, { min: 25, points: 10, label: 'a district 3rd' }, { min: 0.01, points: 4, label: 'a district entry' },
]
export const bandOf = (score: number) => BANDS.find(b => score >= b.min) ?? null

export type Freshman = {
  roster_line_id: string; name: string; school_id: number; school: string; weight: number | null; grade: string
  wrestler_id: string | null; best_score: number; best_result: string; band_points: number
  best_weight: string | null                                             // the weight of the best result (Kyle 2026-12-05)
  latest_result: string | null; latest_date: string | null               // the most recent result, scored or not
  best_2026: string | null                                               // the best scored result dated 2026 (Kyle 2026-12-05)
  points: number | null; set_by: string | null; set_at: string | null   // Kyle's, once reviewed
}

const ord = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`
const closest = (g: 'M' | 'F', w: number) => (g === 'F' ? WEIGHT_ORDER_GIRLS : WEIGHT_ORDER_BOYS).reduce((a, b) => Math.abs(b - w) < Math.abs(a - w) ? b : a)
const POOL: Record<string, string> = { M: 'boys', F: 'girls', X: 'mixed' }

async function pages<T>(q: (from: number, to: number) => PromiseLike<{ data: T[] | null }>) {
  const out: T[] = []
  for (let from = 0; ; from += 1000) { const { data } = await q(from, from + 999); out.push(...(data ?? [])); if (!data || data.length < 1000) break }
  return out
}

export async function qualifiedFreshmen(g: 'M' | 'F', db: Db = createSupabaseAdmin()): Promise<{ season: string; seasonId: number; rows: Freshman[]; saved: boolean }> {
  const season = await getWorkingSeason(g)
  const { data: s } = await db.from('seasons').select('id').eq('year_label', season.label).maybeSingle()
  if (!s) return { season: season.label, seasonId: 0, rows: [], saved: false }
  const side = g === 'F' ? 'girls' : 'boys'
  const lines = await pages<{ id: string; name: string; school_id: number; weight: number | null; last_weight: number | null; grade: string; wrestler_id: string | null; prospect_id: number | null; prospect_pool: string | null; prospect_links: { id: number; pool: string }[] | null }>((f, t) =>
    db.from(`${side}_season_rosters`).select('id, name, school_id, weight, last_weight, grade, wrestler_id, prospect_id, prospect_pool, prospect_links').eq('season_id', s.id).eq('status', 'confirmed').eq('grade', 'Fr').not('prospect_id', 'is', null).order('id').range(f, t))
  const links = lines.flatMap(l => (l.prospect_links?.length ? l.prospect_links : [{ id: l.prospect_id!, pool: l.prospect_pool ?? 'X' }]).map(k => ({ line: l.id, pool: POOL[k.pool], id: k.id }))).filter(k => k.pool)
  // each prospect's best scored result
  const best = new Map<string, { score: number; what: string; weight: string | null }>()
  const latest = new Map<string, { date: string; what: string }>()
  const latest26 = new Map<string, { date: string; weight: number }>()   // newest 2026 result with a weight
  const latestW = new Map<string, { date: string; weight: number }>()    // newest result with a weight, any year (girls)
  const best26 = new Map<string, { score: number; what: string }>()       // best scored 2026 result
  for (const pool of [...new Set(links.map(k => k.pool))]) {
    const ids = [...new Set(links.filter(k => k.pool === pool).map(k => k.id))]
    const pl: { prospect_id: number; event_id: number; division: string | null; place: number; weight: string | null }[] = []
    for (let i = 0; i < ids.length; i += 200) pl.push(...await pages<{ prospect_id: number; event_id: number; division: string | null; place: number; weight: string | null }>((f, t) => db.from(`${pool}_hub_placements`).select('prospect_id, event_id, division, place, weight').in('prospect_id', ids.slice(i, i + 200)).order('id').range(f, t)))
    const evIds = [...new Set(pl.map(p => p.event_id))]
    const { data: evs } = evIds.length ? await db.from(`${pool}_hub_events`).select('id, tournament_id, season, start_date').in('id', evIds) : { data: [] }
    const tIds = [...new Set((evs ?? []).map(e => e.tournament_id))]
    const { data: ts } = tIds.length ? await db.from(`${pool}_hub_tournaments`).select('id, name, champion_rating, division_ratings').in('id', tIds) : { data: [] }
    const ev = new Map((evs ?? []).map(e => [e.id, e])), tm = new Map((ts ?? []).map(t => [t.id, t]))
    for (const p of pl) {
      const e = ev.get(p.event_id), t = e ? tm.get(e.tournament_id) : undefined
      if (!t) continue
      const score = placementScore(championRating(t, p.division), p.place)
      const k = `${pool}:${p.prospect_id}`
      const wt = p.weight ? ` · ${p.weight}` : ''
      // the bracket (Kyle 2026-12-05): the division the placement is in (Journeymen: Main, Over, 14U; a Main "B" bracket
      // carries the B in its weight, e.g. 125B)
      const br = p.division ? ` (${p.division}${/^\d+B$/i.test(p.weight ?? '') ? ' B' : ''})` : ''
      if (score > (best.get(k)?.score ?? 0)) best.set(k, { score, what: `${ord(p.place)} at ${t.name}${br} ${e!.season}${wt}`, weight: p.weight })
      const date = (e!.start_date as string | null) ?? `${e!.season}-01-01`
      if (date > (latest.get(k)?.date ?? '')) latest.set(k, { date, what: `${ord(p.place)} at ${t.name}${br}, ${date}${wt}${score ? ` (score ${score})` : ''}` })
      const w = Number.parseInt(p.weight ?? '')
      if (date.startsWith('2026') && w > 0 && date > (latest26.get(k)?.date ?? '')) latest26.set(k, { date, weight: w })
      if (w > 0 && date > (latestW.get(k)?.date ?? '')) latestW.set(k, { date, weight: w })
      if (date.startsWith('2026') && score > (best26.get(k)?.score ?? 0)) best26.set(k, { score, what: `${ord(p.place)} at ${t.name}${br}, ${date}${wt}` })
    }
  }
  const { data: saved, error } = await db.from('freshman_start_points').select('roster_line_id, points, set_by, set_at').eq('gender', g).eq('season_id', s.id)
  const mine = new Map((saved ?? []).map(r => [r.roster_line_id as string, r]))
  const schoolIds = [...new Set(lines.map(l => l.school_id))]
  const { data: sch } = schoolIds.length ? await db.from('schools').select('id, display_name').in('id', schoolIds) : { data: [] }
  const nm = new Map((sch ?? []).map(x => [x.id as number, x.display_name as string]))
  const rows: Freshman[] = []
  for (const l of lines) {
    const b = links.filter(k => k.line === l.id).map(k => best.get(`${k.pool}:${k.id}`)).filter((x): x is { score: number; what: string; weight: string | null } => !!x).sort((a, b) => b.score - a.score)[0]
    const last = links.filter(k => k.line === l.id).map(k => latest.get(`${k.pool}:${k.id}`)).filter((x): x is { date: string; what: string } => !!x).sort((a, b) => b.date.localeCompare(a.date))[0]
    if (!b) continue
    const b26 = links.filter(k => k.line === l.id).map(k => best26.get(`${k.pool}:${k.id}`)).filter((x): x is { score: number; what: string } => !!x).sort((a, c) => c.score - a.score)[0]
    // Kyle 2026-12-05: a freshman with no roster weight is placed at the weight of his newest 2026 result ("only the 27
    // without weights"); a roster weight is never replaced. Off weights go to the closest high school weight (Kyle
    // 2026-11-13: "use closest weight")
    // girls with no 2026 result (Kyle 2026-12-07: "3 girls still have no weights ... put them at the closest weight"): the
    // newest result with a weight, any year, to the closest weight
    const newestOf = (m: Map<string, { date: string; weight: number }>) => links.filter(k => k.line === l.id).map(k => m.get(`${k.pool}:${k.id}`)).filter((x): x is { date: string; weight: number } => !!x).sort((a, b) => b.date.localeCompare(a.date))[0]
    const w26 = newestOf(latest26) ?? (g === 'F' ? newestOf(latestW) : undefined)
    const band = bandOf(b.score)
    const k = mine.get(l.id)
    rows.push({ roster_line_id: l.id, name: l.name, school_id: l.school_id, school: nm.get(l.school_id) ?? '', weight: l.weight ?? l.last_weight ?? (w26 ? closest(g, w26.weight) : null), grade: l.grade, wrestler_id: l.wrestler_id,
      best_score: b.score, best_result: b.what, band_points: band?.points ?? 0, best_weight: b.weight, latest_result: last?.what ?? null, latest_date: last?.date ?? null, best_2026: b26?.what ?? null, points: k ? Number(k.points) : null, set_by: k?.set_by ?? null, set_at: k?.set_at ?? null })
  }
  rows.sort((a, b) => (a.weight ?? 999) - (b.weight ?? 999) || b.best_score - a.best_score)
  return { season: season.label, seasonId: s.id, rows, saved: !error }
}

/** Kyle's points for freshmen (one weight at a time, or one) */
export async function savePoints(g: 'M' | 'F', items: { roster_line_id: string; points: number }[], who: string | null, db: Db = createSupabaseAdmin()) {
  const { seasonId, rows } = await qualifiedFreshmen(g, db)
  const by = new Map(rows.map(r => [r.roster_line_id, r]))
  const up = items.filter(i => by.has(i.roster_line_id) && Number.isFinite(i.points) && i.points >= 0 && i.points <= 50).map(i => {
    const r = by.get(i.roster_line_id)!
    return { roster_line_id: r.roster_line_id, gender: g, season_id: seasonId, school_id: r.school_id, weight: r.weight, best_score: r.best_score, best_result: r.best_result, band_points: r.band_points, points: i.points, set_by: who, set_at: new Date().toISOString() }
  })
  if (!up.length) return { error: 'Nothing to save (points run 0–50).' }
  const { error } = await db.from('freshman_start_points').upsert(up, { onConflict: 'roster_line_id' })
  return error ? { error: /freshman_start_points/.test(error.message) ? 'Run docs/migrations/20261204_freshman_start_points.sql first' : error.message } : { saved: up.length }
}
