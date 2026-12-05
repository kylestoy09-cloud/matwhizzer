// Middle School Hub · Freshman year (Kyle 2026-12-05): a past freshman class — how each freshman did that year, next to
// what they did before it in middle school and in the off-season. The point is to learn what a middle school / off-season
// resume says about a freshman year, so the freshman starting points (Rankings Hub) are based in reality.
//   side M|F, season = the freshman year, keyed by its end year (2026 = 2025-26); read by /api/admin/hub/freshman
// A freshman = one of our wrestlers on this side graduating in season + 3 with a WRR row or a postseason entry that year.
// Before freshman year:
//   middle school = Middle School Hub placements (mixed pool) in middle school seasons season-3 .. season-1, matched by
//     name inside the class (a name two freshmen share is left out); a prospect's class year, when on file, must agree
//   off-season = this side's Off-Season Hub placements dated before Nov 15 of the freshman year's fall, matched by the
//     prospect's link to the wrestler, else by name inside the class
// Each result is scored with the offseason score (src/lib/offseasonScore.ts); a kid's best of each is shown with the rest.
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { championRating, placementScore } from '@/lib/offseasonScore'
import { ordinal } from '@/lib/hub'

const norm = (s: string) => s.toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim()
const level = (type: string) => (/state/.test(type) ? 'State' : /region/.test(type) ? 'Region' : 'District')
type Result = { score: number; what: string; season: number }

export async function freshmanClass(side: 'M' | 'F', picked: number | null, db = createSupabaseAdmin()) {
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

    // the freshman years to pick from: a finished season with a state tournament on file, and a middle school season before it
    const { data: states } = await db.from('tournaments').select('season_id, tournament_type').eq('gender', side).in('tournament_type', side === 'F' ? ['girls_state'] : ['boys_state'])
    const { data: msEv } = await db.from('mixed_hub_events').select('season')
    const firstMs = Math.min(...(msEv ?? []).map(e => e.season as number))
    const seasons = [...new Set((states ?? []).map(s => s.season_id as number))].filter(s => s - 1 >= firstMs).sort((x, y) => y - x)
    const season = (picked && seasons.includes(picked) ? picked : 0) || seasons[0]
    if (!season) return { seasons, season: null, has_wrr: false, rows: [] }
    const label = `${season - 1}-${String(season).slice(2)}`
    const grad = season + 3

    // the class: graduating in season + 3, with a WRR row or a postseason entry that year
    const ws = await page<{ id: string; first_name: string; last_name: string }>((f, t) => db.from('wrestlers').select('id, first_name, last_name').eq('gender', side).eq('graduation_year', grad).order('id').range(f, t))
    const wIds = ws.map(w => w.id)
    const wrr = new Map<string, { score: number; weight: string | null; school_id: number | null }>()
    for (const c of chunks(wIds, 300)) {
      const { data } = await db.from('wrestler_hammer_scores').select('wrestler_id, hammer_score, weight_class, school_id').eq('season', label).in('wrestler_id', c)
      for (const r of data ?? []) wrr.set(r.wrestler_id, { score: Number(r.hammer_score), weight: r.weight_class, school_id: r.school_id })
    }
    const pts = await page<{ id: number; tournament_type: string }>((f, t) => db.from('tournaments').select('id, tournament_type').eq('gender', side).eq('season_id', season).order('id').range(f, t))
    const tType = new Map(pts.map(t => [t.id, t.tournament_type]))
    const entries: { id: number; wrestler_id: string; tournament_id: number; school_id: number | null; weight_class_id: number | null }[] = []
    for (const c of chunks(wIds, 200)) entries.push(...await page<typeof entries[number]>((f, t) => db.from('tournament_entries').select('id, wrestler_id, tournament_id, school_id, weight_class_id').in('wrestler_id', c).in('tournament_id', [...tType.keys()]).order('id').range(f, t)))
    const placeOf = new Map<number, number>()
    for (const c of chunks(entries.map(e => e.id), 300)) {
      const { data } = await db.from('placements').select('entry_id, place').in('entry_id', c)
      for (const p of data ?? []) placeOf.set(p.entry_id, p.place)
    }
    const { data: wcs } = await db.from('weight_classes').select('id, weight')
    const wcWeight = new Map((wcs ?? []).map(w => [w.id as number, String(w.weight)]))
    const freshmen = ws.filter(w => wrr.has(w.id) || entries.some(e => e.wrestler_id === w.id))
    const inClass = new Set(freshmen.map(w => w.id))

    // names inside the class: a name two freshmen share matches no one
    const byName = new Map<string, string[]>()
    for (const w of freshmen) { const k = norm(`${w.first_name} ${w.last_name}`); byName.set(k, [...(byName.get(k) ?? []), w.id]) }
    const one = (name: string) => { const m = byName.get(norm(name)); return m?.length === 1 ? m[0] : null }

    const ms = new Map<string, Result[]>(), off = new Map<string, Result[]>()
    const add = (m: Map<string, Result[]>, id: string, r: Result) => m.set(id, [...(m.get(id) ?? []), r])
    const scoreAll = async (pool: 'mixed' | 'boys' | 'girls', evFilter: (e: { season: number; start_date: string | null }) => boolean, hub: 'ms' | 'offseason', into: Map<string, Result[]>, classOk: (classYear: number | null) => boolean) => {
      const { data: ts } = await db.from(`${pool}_hub_tournaments`).select('id, name, hub, champion_rating, division_ratings').eq('hub', hub)
      const tm = new Map((ts ?? []).map(t => [t.id as number, t]))
      const { data: evs } = tm.size ? await db.from(`${pool}_hub_events`).select('id, tournament_id, season, start_date').in('tournament_id', [...tm.keys()]) : { data: [] }
      const ev = new Map((evs ?? []).filter(e => evFilter(e as { season: number; start_date: string | null })).map(e => [e.id as number, e]))
      if (!ev.size) return
      const pl = await page<{ event_id: number; division: string | null; weight: string; place: number; name_listed: string; prospect_id: number | null }>((f, t) => db.from(`${pool}_hub_placements`).select('event_id, division, weight, place, name_listed, prospect_id').in('event_id', [...ev.keys()]).order('id').range(f, t))
      const pIds = [...new Set(pl.map(p => p.prospect_id).filter((x): x is number => x != null))]
      const pros = new Map<number, { wrestler_id: string | null; class_year: number | null }>()
      for (const c of chunks(pIds, 300)) {
        const { data } = await db.from(`${pool}_prospects`).select(pool === 'mixed' ? 'id, class_year' : 'id, class_year, wrestler_id').in('id', c)
        for (const p of (data ?? []) as unknown as { id: number; class_year: number | null; wrestler_id?: string | null }[]) pros.set(p.id, { wrestler_id: p.wrestler_id ?? null, class_year: p.class_year })
      }
      for (const p of pl) {
        const pr = p.prospect_id != null ? pros.get(p.prospect_id) : undefined
        if (pr && !classOk(pr.class_year)) continue
        const id = pr?.wrestler_id && inClass.has(pr.wrestler_id) ? pr.wrestler_id : pr?.wrestler_id ? null : one(p.name_listed)
        if (!id) continue
        const e = ev.get(p.event_id)!, t = tm.get(e.tournament_id as number)!
        const score = placementScore(championRating(t, p.division), p.place)
        add(into, id, { score, season: e.season as number, what: `${ordinal(p.place)} ${t.name}${p.division ? ` (${p.division})` : ''}, ${e.start_date?.slice(0, 4) ?? e.season} · ${p.weight}` })
      }
    }
    // middle school: the three middle school seasons before freshman year
    await scoreAll('mixed', e => e.season >= season - 3 && e.season <= season - 1, 'ms', ms, cy => cy == null || cy === grad)
    // off-season: this side's events before Nov 15 of the freshman year's fall
    await scoreAll(side === 'F' ? 'girls' : 'boys', e => !!e.start_date && e.start_date < `${season - 1}-11-15` && e.season >= season - 3, 'offseason', off, cy => cy == null || cy === grad)

    const sIds = [...new Set([...entries.map(e => e.school_id), ...[...wrr.values()].map(r => r.school_id)].filter((x): x is number => x != null))]
    const school = new Map<number, string>()
    for (const c of chunks(sIds, 300)) {
      const { data } = await db.from('schools').select('id, display_name').in('id', c)
      for (const s of data ?? []) school.set(s.id, s.display_name)
    }
    const best = (rs: Result[] | undefined) => (rs ?? []).slice().sort((x, y) => y.score - x.score)

    const rows = freshmen.map(w => {
      const mine = entries.filter(e => e.wrestler_id === w.id)
      const at = (lv: string) => mine.filter(e => level(tType.get(e.tournament_id) ?? '') === lv)
      const finish = (lv: string) => { const es = at(lv); if (!es.length) return null; const pl = es.map(e => placeOf.get(e.id)).filter((x): x is number => !!x); return pl.length ? Math.min(...pl) : 0 }   // 0 = entered, no place
      const furthest = (['State', 'Region', 'District'] as const).find(lv => at(lv).length) ?? null
      const h = wrr.get(w.id)
      const m = best(ms.get(w.id)), o = best(off.get(w.id))
      return {
        wrestler_id: w.id, name: `${w.first_name} ${w.last_name}`,
        school: school.get(h?.school_id ?? mine[0]?.school_id ?? 0) ?? null,
        weight: h?.weight ?? (mine[0]?.weight_class_id ? wcWeight.get(mine[0].weight_class_id) ?? null : null),
        wrr: h?.score ?? null, furthest, district: finish('District'), region: finish('Region'), state: finish('State'),
        ms_best: m[0]?.score ?? null, ms_results: m.map(r => r.what),
        off_best: o[0]?.score ?? null, off_results: o.map(r => r.what),
      }
    })
    return { seasons, season, has_wrr: wrr.size > 0, rows }
}
