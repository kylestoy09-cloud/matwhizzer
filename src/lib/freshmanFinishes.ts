// Middle School Hub · Freshman year · Finishes by weight (Kyle 2026-12-05): for each weight, how many freshmen were top 3
// at districts, top 4 at regions, state qualifiers and state placers — one season, or the average a season over every
// season on hand. A freshman = the entry's grade (9) when on file, else the wrestler's graduation year = season + 3. A season
// counts only when nearly every postseason entrant has a known grade or class year (before 2024-25 most don't).
import { createSupabaseAdmin } from '@/lib/supabase/service'

const level = (type: string) => (/state/.test(type) ? 'state' : /region/.test(type) ? 'region' : 'district')
export type FinishCounts = { district3: number; region4: number; stateQ: number; statePodium: number }
export type FinishSeason = { season: number; levels: string[]; freshmen: number; byWeight: Record<string, FinishCounts> }

export async function freshmanFinishes(side: 'M' | 'F', db = createSupabaseAdmin()) {
  const page = async <R,>(q: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>) => {
    const out: R[] = []
    for (let from = 0; ; from += 1000) {
      const { data, error } = await q(from, from + 999)
      if (error) throw new Error(error.message)
      out.push(...((data ?? []) as R[]))
      if (((data ?? []) as R[]).length < 1000) return out
    }
  }
  const chunks = <T,>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n))
  const ts = await page<{ id: number; season_id: number; tournament_type: string }>((f, t) => db.from('tournaments').select('id, season_id, tournament_type').eq('gender', side).order('id').range(f, t))
  const { data: wcs } = await db.from('weight_classes').select('id, weight')
  const wcWeight = new Map((wcs ?? []).map(w => [w.id as number, String(w.weight)]))
  const out: FinishSeason[] = [], skipped: number[] = []
  for (const season of [...new Set(ts.map(t => t.season_id))].sort((a, b) => b - a)) {
    const mine = ts.filter(t => t.season_id === season)
    const lv = new Map(mine.map(t => [t.id, level(t.tournament_type)]))
    // a quick look at the first 1,000 entrants: a season without grades or class years is passed over without reading it all
    const { data: sample } = await db.from('tournament_entries').select('wrestler_id, grade').in('tournament_id', [...lv.keys()]).order('id').limit(1000)
    const sIds = [...new Set((sample ?? []).map(e => e.wrestler_id).filter((x): x is string => !!x))]
    const sGy = new Set<string>()
    for (const c of chunks(sIds, 300)) { const { data } = await db.from('wrestlers').select('id').in('id', c).not('graduation_year', 'is', null); for (const w of data ?? []) sGy.add(w.id) }
    if (!sample?.length || (sample ?? []).filter(e => e.grade != null || (e.wrestler_id && sGy.has(e.wrestler_id))).length / sample.length < 0.9) { skipped.push(season); continue }
    const entries = await page<{ id: number; wrestler_id: string | null; tournament_id: number; weight_class_id: number | null; grade: number | null }>((f, t) => db.from('tournament_entries').select('id, wrestler_id, tournament_id, weight_class_id, grade').in('tournament_id', [...lv.keys()]).order('id').range(f, t))
    const wIds = [...new Set(entries.map(e => e.wrestler_id).filter((x): x is string => !!x))]
    const gy = new Map<string, number | null>()
    for (const c of chunks(wIds, 300)) { const { data } = await db.from('wrestlers').select('id, graduation_year').in('id', c); for (const w of data ?? []) gy.set(w.id, w.graduation_year) }
    const known = entries.filter(e => e.grade != null || (e.wrestler_id && gy.get(e.wrestler_id) != null)).length
    if (!entries.length || known / entries.length < 0.9) { skipped.push(season); continue }
    const fr = entries.filter(e => e.grade != null ? e.grade === 9 : !!e.wrestler_id && gy.get(e.wrestler_id) === season + 3)
    const placeOf = new Map<number, number>()
    for (const c of chunks(fr.map(e => e.id), 300)) { const { data } = await db.from('placements').select('entry_id, place').in('entry_id', c); for (const p of data ?? []) placeOf.set(p.entry_id, p.place) }
    // one wrestler counts once in each column, at the weight of that entry
    const sets: Record<string, Record<keyof FinishCounts, Set<string>>> = {}
    const at = (w: string) => (sets[w] ??= { district3: new Set(), region4: new Set(), stateQ: new Set(), statePodium: new Set() })
    for (const e of fr) {
      const w = e.weight_class_id ? wcWeight.get(e.weight_class_id) : undefined
      if (!w) continue
      const who = e.wrestler_id ?? `e${e.id}`, p = placeOf.get(e.id), l = lv.get(e.tournament_id)
      if (l === 'district' && p && p <= 3) at(w).district3.add(who)
      if (l === 'region' && p && p <= 4) at(w).region4.add(who)
      if (l === 'state') { at(w).stateQ.add(who); if (p) at(w).statePodium.add(who) }
    }
    const byWeight: Record<string, FinishCounts> = {}
    for (const [w, s] of Object.entries(sets)) byWeight[w] = { district3: s.district3.size, region4: s.region4.size, stateQ: s.stateQ.size, statePodium: s.statePodium.size }
    out.push({ season, levels: [...new Set(lv.values())], freshmen: new Set(fr.map(e => e.wrestler_id ?? `e${e.id}`)).size, byWeight })
  }
  return { seasons: out, skipped }
}
