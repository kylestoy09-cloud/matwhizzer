// Tournament ratings by scale (Kyle 2026-12-03: "in-state will be based on expected attendance ... create a scale based
// on how we ranked last year's tournaments in relation to post season wrestlers expected ... set the new tournaments
// according to the scale, raise any red flags ... out of state ones are locked in").
//   The measure: expected returning state qualifiers — last season's state qualifiers on the teams entered (the
//   tournament's data line: projected from its teams until it's wrestled, src/lib/tournamentProjection.ts).
//   The scale: where each point value starts (tournament_rating_scale; DEFAULT_CUTOFFS below).
//   When: each tournament is rated the moment its teams change (rateTournament, below); the panel's button rates
//   any left over. History: the same tournament last season — the returning state qualifiers who wrestled in it. A big gap between that
//   and this year's projection usually means last year's field was senior-heavy (or the team list isn't complete yet).
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { projectTournaments } from '@/lib/tournamentProjection'
import { getWorkingSeason } from '@/lib/season-context'
import { DEFAULT_PLACE_POINTS, type PlacePoints } from '@/lib/hammerScore'

type Db = ReturnType<typeof createSupabaseAdmin>
export const VALUES = [1, 5, 10, 15, 20] as const
export type Cutoffs = Record<'5' | '10' | '15' | '20', number>
// fit to Kyle's 2025-26 in-state ratings measured the same way (each team's returning state qualifiers that season):
// 40 of 62 exact, one two steps off (scripts/tournament_scale_fit.mts)
export const DEFAULT_CUTOFFS: Cutoffs = { '5': 4, '10': 11, '15': 31, '20': 96 }

// Kyle 2026-12-14 (Hub → Rating scale tab): the scale can be read from region qualifiers (everyone on the teams who was
// entered in a region last season) in place of state qualifiers, each with its own cutoffs, and the points a place earns
// at each point value are his to change. All of it is kept in the row's cutoffs json: { 5, 10, 15, 20 } (state
// qualifiers), rq: { 5, 10, 15, 20 }, measure: 'sq' | 'rq', points: PlacePoints.
export type Measure = 'sq' | 'rq'
// region-qualifier starting cutoffs, fit to the 2026-27 ratings as they stood 2026-12-14 (boys 36 of 51 exact, none two
// steps off; girls 24 of 35, three two steps off); no in-state 20 to fit, so 20 starts well above the largest field
export const DEFAULT_RQ_CUTOFFS: Record<'M' | 'F', Cutoffs> = { M: { '5': 18, '10': 39, '15': 50, '20': 190 }, F: { '5': 14, '10': 23, '15': 46, '20': 300 } }
export type Participant = Record<'1' | '5' | '10' | '15' | '20', number>   // points for wrestling in it, no place needed
export type Scale = { cutoffs: Cutoffs; saved: boolean; measure: Measure; sq: Cutoffs; rq: Cutoffs; points: PlacePoints; participant: Participant }
const four = (c: Partial<Cutoffs> | undefined, d: Cutoffs): Cutoffs => ({ '5': Number(c?.['5'] ?? d['5']), '10': Number(c?.['10'] ?? d['10']), '15': Number(c?.['15'] ?? d['15']), '20': Number(c?.['20'] ?? d['20']) })
export async function getScale(g: 'M' | 'F', db: Db = createSupabaseAdmin()): Promise<Scale> {
  const { data, error } = await db.from('tournament_rating_scale').select('cutoffs').eq('gender', g).maybeSingle()
  const j = (!error && data ? data.cutoffs : {}) as Partial<Cutoffs> & { rq?: Partial<Cutoffs>; measure?: Measure; points?: Partial<PlacePoints>; participant?: Partial<Participant> }
  const measure: Measure = j.measure === 'rq' ? 'rq' : 'sq'
  const sq = four(j, DEFAULT_CUTOFFS), rq = four(j.rq, DEFAULT_RQ_CUTOFFS[g])
  return { cutoffs: measure === 'rq' ? rq : sq, saved: !error && !!data, measure, sq, rq, points: { ...DEFAULT_PLACE_POINTS, ...(j.points ?? {}) } as PlacePoints, participant: { '1': 0, '5': 0, '10': 0, '15': 0, '20': 0, ...(j.participant ?? {}) } }
}
/** save part of the scale, keeping the rest of the row */
export async function saveScale(g: 'M' | 'F', patch: { measure?: Measure; cutoffs?: Cutoffs; points?: PlacePoints; participant?: Participant }, who: string | null, db: Db = createSupabaseAdmin()) {
  const cur = await getScale(g, db)
  const measure = patch.measure ?? cur.measure
  const sq = patch.cutoffs && measure === 'sq' ? patch.cutoffs : cur.sq, rq = patch.cutoffs && measure === 'rq' ? patch.cutoffs : cur.rq
  return db.from('tournament_rating_scale').upsert({ gender: g, cutoffs: { ...sq, rq, measure, points: patch.points ?? cur.points, participant: patch.participant ?? cur.participant }, updated_at: new Date().toISOString(), updated_by: who })
}
/** everyone entered in a region that postseason */
async function regionEntrants(g: 'M' | 'F', postSeasonId: number, db: Db): Promise<Set<string>> {
  const { data: ts } = await db.from('tournaments').select('id').eq('season_id', postSeasonId).eq('gender', g).eq('tournament_type', g === 'F' ? 'girls_regions' : 'regions')
  const ids = (ts ?? []).map(t => t.id as number), out = new Set<string>()
  if (ids.length) for (let from = 0; ; from += 1000) { const { data } = await db.from('tournament_entries').select('id, wrestler_id').in('tournament_id', ids).order('id').range(from, from + 999); for (const e of data ?? []) if (e.wrestler_id) out.add(e.wrestler_id as string); if (!data || data.length < 1000) break }
  return out
}
/** region qualifiers who wrestled in each tournament */
async function wrestledRq(g: 'M' | 'F', tids: string[], entrants: Set<string>, db: Db): Promise<Map<string, number>> {
  const bT = g === 'F' ? 'tournament_bouts_girls' : 'tournament_bouts', sets = new Map<string, Set<string>>()
  if (entrants.size) for (let i = 0; i < tids.length; i += 40) for (let from = 0; ; from += 1000) {
    const { data } = await db.from(bT).select('id, in_season_tournament_id, wrestler1_id, wrestler2_id').in('in_season_tournament_id', tids.slice(i, i + 40)).order('id').range(from, from + 999)
    for (const b of data ?? []) for (const w of [b.wrestler1_id, b.wrestler2_id]) if (w && entrants.has(w)) (sets.get(b.in_season_tournament_id) ?? sets.set(b.in_season_tournament_id, new Set()).get(b.in_season_tournament_id)!).add(w)
    if (!data || data.length < 1000) break
  }
  return new Map([...sets].map(([t, v]) => [t, v.size]))
}
export const rateOf = (sq: number, c: Cutoffs) => (sq >= c['20'] ? 20 : sq >= c['15'] ? 15 : sq >= c['10'] ? 10 : sq >= c['5'] ? 5 : 1)
const step = (v: number) => VALUES.indexOf(v as never)

export type RatingRow = {
  registry_id: string; tid: string; name: string; date: string | null; event_type: string
  oos: boolean; rated: number | null; teams: number; sq: number; dc: number; wrestlers: number; projected: boolean
  rq: number   // region qualifiers (entered in a region last season) on its teams / who wrestled
  scale: number; last: { sq: number; rq: number; scale: number } | null
  auto: boolean   // the rating came from the scale (point_value_auto)
  seeded: boolean // its brackets are in (the Seed step): the point value is reviewed then, not before (Kyle 2026-12-13)
  basis: 'teams' | 'last season' | 'wrestled' | 'none'   // what the scale value is read from
  flags: { tone: 'red' | 'amber' | 'grey'; text: string }[]
}

export async function ratingReport(g: 'M' | 'F', season: string, db: Db = createSupabaseAdmin(), fresh = false): Promise<Scale & { rows: RatingRow[] }> {
  const sc = await getScale(g, db)
  const { cutoffs, saved, measure } = sc
  const { data: s } = await db.from('seasons').select('id').eq('year_label', season).maybeSingle()
  if (!s) return { ...sc, rows: [] }
  const ist = g === 'F' ? 'in_season_tournaments_girls' : 'in_season_tournaments'
  const [{ data: reg }, { data: ts }, { data: st }] = await Promise.all([
    // individual tournaments only: dual tournaments get no rating (Kyle 2026-12-04: "they operate differently")
    db.from('tournament_registry').select('*').eq('season', season).in('gender', [g, 'both']).eq('event_type', 'tournament').not('in_season_tournament_id', 'is', null),
    db.from(ist).select('id, is_oos, tournament_type, prior_id').eq('season', season),
    db.rpc('tournament_strength_report', { p_season: season, p_postseason_season_id: s.id - 1, p_gender: g }),
  ])
  const meta = new Map((ts ?? []).map(t => [t.id as string, t]))
  type St = { tournament_id: string; district_champs: number; state_qualifiers: number; total_nj_wrestlers: number }
  const actual = new Map(((st ?? []) as St[]).map(r => [r.tournament_id, r]))
  const { data: bouted } = await db.rpc('tournament_hub_counts', { p_tournament_ids: (reg ?? []).map(r => r.in_season_tournament_id), p_gender: g })
  const bouts = new Map(((bouted ?? []) as { tournament_id: string; bout_count: number; participant_count: number }[]).map(r => [r.tournament_id, r]))
  // projected only for the working season's tournaments with no bouts and no placements; past seasons and
  // placements-only events keep what was wrestled (code review 2026-12-03)
  const tidsAll = (reg ?? []).map(r => r.in_season_tournament_id as string)
  const placed = new Set<string>()
  for (let i = 0; i < tidsAll.length; i += 200) for (const p of (await db.from('tournament_placements').select('in_season_tournament_id').in('in_season_tournament_id', tidsAll.slice(i, i + 200)).limit(5000)).data ?? []) placed.add(p.in_season_tournament_id)
  const working = season === (await getWorkingSeason(g)).label
  const unwrestled = working ? tidsAll.filter(t => !(bouts.get(t)?.bout_count ?? 0) && !placed.has(t)) : []
  const proj = await projectTournaments(g, s.id, unwrestled, db, fresh).catch(() => new Map())
  // last season's edition of each (prior_id), as wrestled
  const [y1, y2] = season.split('-').map(Number)
  const prevSeason = `${y1 - 1}-${String(y2 - 1).padStart(2, '0')}`
  const { data: pst } = await db.rpc('tournament_strength_report', { p_season: prevSeason, p_postseason_season_id: s.id - 2, p_gender: g })
  const last = new Map(((pst ?? []) as St[]).map(r => [r.tournament_id, r]))
  // region qualifiers who wrestled: this season's wrestled tournaments, and last season's editions
  const priors = (ts ?? []).map(t => t.prior_id as string | null).filter((x): x is string => !!x)
  const [rqNow, rqLast] = await Promise.all([
    regionEntrants(g, s.id - 1, db).then(e => wrestledRq(g, tidsAll.filter(t => !unwrestled.includes(t)), e, db)),
    regionEntrants(g, s.id - 2, db).then(e => wrestledRq(g, priors, e, db)),
  ])
  const mOf = (x: { sq: number; rq: number }) => (measure === 'rq' ? x.rq : x.sq)

  // seeded: a bracket draw is saved for it (its first lines are enough to tell)
  const seededSet = new Set<string>()
  const drawT = g === 'F' ? 'in_season_tournament_draws_girls' : 'in_season_tournament_draws'
  for (let i = 0; i < tidsAll.length; i += 50) for (const d of (await db.from(drawT).select('in_season_tournament_id').in('in_season_tournament_id', tidsAll.slice(i, i + 50)).lte('line', 3).limit(20000)).data ?? []) seededSet.add(d.in_season_tournament_id)

  const rows: RatingRow[] = (reg ?? []).map(r => {
    const tid = r.in_season_tournament_id as string, m = meta.get(tid)
    const oos = r.state !== 'NJ' || m?.tournament_type === 'outside' || !!m?.is_oos
    const p = proj.get(tid), a = actual.get(tid)
    const line = p ? { teams: p.teams, sq: p.state_qualifiers, rq: p.region_qualifiers ?? 0, dc: p.district_champs, wrestlers: p.wrestlers, projected: true }
      : { teams: bouts.get(tid)?.participant_count ?? 0, sq: a?.state_qualifiers ?? 0, rq: rqNow.get(tid) ?? 0, dc: a?.district_champs ?? 0, wrestlers: a?.total_nj_wrestlers ?? 0, projected: false }
    const prev = m?.prior_id ? last.get(m.prior_id as string) : undefined
    const prevRq = m?.prior_id ? rqLast.get(m.prior_id as string) ?? 0 : 0
    const lastLine = prev ? { sq: prev.state_qualifiers, rq: prevRq, scale: rateOf(mOf({ sq: prev.state_qualifiers, rq: prevRq }), cutoffs) } : null
    const what = measure === 'rq' ? 'region qualifiers' : 'state qualifiers'
    // a team list that isn't in yet (county / conference tournaments fill late): three teams or fewer while last
    // season's edition drew more → rate from last season's field, not from the few teams listed
    const thin = line.projected && line.teams <= 3 && !!lastLine && mOf(lastLine) > mOf(line)
    const basis: RatingRow['basis'] = !line.projected ? 'wrestled' : thin ? 'last season' : line.teams ? 'teams' : lastLine ? 'last season' : 'none'
    const scale = basis === 'last season' ? lastLine!.scale : rateOf(mOf(line), cutoffs)
    const rated = (r.point_value as number | null) ?? null
    const flags: RatingRow['flags'] = []
    if (oos) { if (rated == null) flags.push({ tone: 'amber', text: 'Out of state: rate it by hand.' }) }
    else if (basis === 'none') flags.push({ tone: 'grey', text: 'No teams yet and no edition last season: nothing to rate from.' })
    else {
      if (basis === 'last season') flags.push({ tone: 'grey', text: `${line.teams ? `Only ${line.teams} team${line.teams === 1 ? '' : 's'} listed so far` : 'No teams listed yet'}: rated from last season's field (${mOf(lastLine!)} returning ${what}) until its teams are in.` })
      if (rated == null) flags.push({ tone: 'amber', text: `Not rated. The scale says ${scale}.` })
      else if (Math.abs(step(rated) - step(scale)) >= 2) flags.push({ tone: 'red', text: `Rated ${rated}, the scale says ${scale} (${mOf(line)} ${what} expected) — two steps or more apart.` })
      else if (rated !== scale) flags.push({ tone: 'amber', text: `Rated ${rated}, the scale says ${scale} (${mOf(line)} ${what} expected).` })
      if (basis === 'teams' && lastLine && lastLine.scale !== scale) flags.push({ tone: 'grey', text: `Last season it drew ${mOf(lastLine)} returning ${what} (scale ${lastLine.scale}); this year's teams bring ${mOf(line)}. ${mOf(lastLine) > mOf(line) ? 'A senior-heavy field last year, or teams still missing?' : 'A stronger field this year.'}` })
    }
    return { registry_id: r.id, tid, name: r.name, date: r.date_start, event_type: r.event_type, oos, rated, ...line, scale, last: lastLine, basis, auto: !!(r as { point_value_auto?: boolean }).point_value_auto, seeded: seededSet.has(tid), flags }
  })
  rows.sort((a, b) => (a.date ?? '').localeCompare(b.date ?? '') || a.name.localeCompare(b.name))
  return { ...sc, rows }
}

/** rate tournaments by the scale (in-state only; out of state stays by hand) — the registry and the tournament both */
export async function applyScale(g: 'M' | 'F', season: string, registryIds: string[], db: Db = createSupabaseAdmin(), fresh = false) {
  const { rows } = await ratingReport(g, season, db, fresh)
  const ist = g === 'F' ? 'in_season_tournaments_girls' : 'in_season_tournaments'
  let n = 0
  for (const r of rows.filter(x => registryIds.includes(x.registry_id) && !x.oos && x.basis !== 'none' && x.event_type === 'tournament')) {
    let e1 = (await db.from('tournament_registry').update({ point_value: r.scale, point_value_auto: true }).eq('id', r.registry_id)).error
    if (e1 && /point_value_auto/.test(e1.message)) e1 = (await db.from('tournament_registry').update({ point_value: r.scale }).eq('id', r.registry_id)).error
    const e2 = (await db.from(ist).update({ point_value: r.scale }).eq('id', r.tid)).error
    if (e1 || e2) return { error: (e1 ?? e2)!.message, set: n }
    n++
  }
  return { set: n }
}

/** one tournament rated by the scale, right when its teams change (Kyle 2026-12-04: "can't it just be based on imports.
 *  if anything is imported or added to that tournament, it also triggers a rating") — called from
 *  mirrorTournamentTeams (every team change: the schedule import, the Hub's Schools tab, set-up, merges) and the bracket
 *  seeding. Only this season's in-state individual tournaments not wrestled yet; a rating Kyle set (no auto mark) is
 *  never changed; out of state and dual tournaments are left alone. Never throws. */
export async function rateTournament(g: 'M' | 'F', tid: string, db: Db = createSupabaseAdmin()): Promise<{ set?: number; skipped?: string }> {
  try {
    const ist = g === 'F' ? 'in_season_tournaments_girls' : 'in_season_tournaments'
    const [{ data: reg }, { data: t }] = await Promise.all([
      db.from('tournament_registry').select('*').eq('in_season_tournament_id', tid).maybeSingle(),
      db.from(ist).select('season, is_oos, tournament_type, prior_id').eq('id', tid).maybeSingle(),
    ])
    if (!reg || !t) return { skipped: 'not in the Hub' }
    const r = reg as { id: string; event_type: string; state: string | null; point_value: number | null; point_value_auto?: boolean }
    if (r.event_type !== 'tournament') return { skipped: 'dual tournament' }
    if (r.state !== 'NJ' || t.tournament_type === 'outside' || t.is_oos) return { skipped: 'out of state' }
    if (r.point_value != null && !r.point_value_auto) return { skipped: "Kyle's rating" }
    if (t.season !== (await getWorkingSeason(g)).label) return { skipped: 'not this season' }
    const bouts = g === 'F' ? 'tournament_bouts_girls' : 'tournament_bouts'
    const [{ count: nb }, { count: np }] = await Promise.all([
      db.from(bouts).select('*', { count: 'exact', head: true }).eq('in_season_tournament_id', tid),
      db.from('tournament_placements').select('*', { count: 'exact', head: true }).eq('in_season_tournament_id', tid),
    ])
    if (nb || np) return { skipped: 'wrestled' }
    const { data: s } = await db.from('seasons').select('id').eq('year_label', t.season).maybeSingle()
    if (!s) return { skipped: 'no season' }
    const { cutoffs, measure } = await getScale(g, db)
    const mv = (l: { state_qualifiers: number; region_qualifiers?: number }) => (measure === 'rq' ? l.region_qualifiers ?? 0 : l.state_qualifiers)
    const line = (await projectTournaments(g, s.id, [tid], db)).get(tid)
    let scale: number | null = null
    // a thin team list (3 or fewer) with an edition last season: last season's field, as the scale panel does
    if (line && line.teams > 3) scale = rateOf(mv(line), cutoffs)
    else if (t.prior_id) {
      const [y1, y2] = t.season.split('-').map(Number)
      const { data: pst } = await db.rpc('tournament_strength_report', { p_season: `${y1 - 1}-${String(y2 - 1).padStart(2, '0')}`, p_postseason_season_id: s.id - 2, p_gender: g })
      const prev0 = ((pst ?? []) as { tournament_id: string; state_qualifiers: number }[]).find(x => x.tournament_id === t.prior_id)
      const prev = prev0 ? { state_qualifiers: prev0.state_qualifiers, region_qualifiers: measure === 'rq' ? (await wrestledRq(g, [t.prior_id as string], await regionEntrants(g, s.id - 2, db), db)).get(t.prior_id as string) ?? 0 : 0 } : null
      scale = prev && (!line || mv(prev) > mv(line)) ? rateOf(mv(prev), cutoffs) : line?.teams ? rateOf(mv(line), cutoffs) : null
    } else if (line?.teams) scale = rateOf(mv(line), cutoffs)
    if (scale == null) return { skipped: 'nothing to rate from' }
    if (scale === r.point_value) return { set: 0 }
    let e = (await db.from('tournament_registry').update({ point_value: scale, point_value_auto: true }).eq('id', r.id)).error
    if (e && /point_value_auto/.test(e.message)) e = (await db.from('tournament_registry').update({ point_value: scale }).eq('id', r.id)).error
    if (!e) e = (await db.from(ist).update({ point_value: scale }).eq('id', tid)).error
    return e ? { skipped: e.message } : { set: 1 }
  } catch (err) { return { skipped: String(err) } }
}

/** the Hub's "Update ratings" (Kyle 2026-12-04: "a button on the tournament hub to update ratings according to most
 *  current data"): every in-state individual tournament this season from the newest rosters (no cache) — the
 *  unrated get the scale's rating, the scale's own follow it; a rating Kyle set (no auto mark) is never changed (listed
 *  as differing instead); out of state and dual tournaments are left alone */
export async function autoRate(g: 'M' | 'F', db: Db = createSupabaseAdmin()) {
  const season = (await getWorkingSeason(g)).label
  const { rows } = await ratingReport(g, season, db, true)
  const due = rows.filter(r => !r.oos && r.basis !== 'none' && (r.rated == null || (r.auto && r.rated !== r.scale)))
  const yours = rows.filter(r => !r.oos && r.basis !== 'none' && r.rated != null && !r.auto && r.rated !== r.scale).map(r => `${r.name}: yours ${r.rated}, scale ${r.scale}`)
  if (!due.length) return { set: 0, changed: [] as string[], yours }
  const out = await applyScale(g, season, due.map(r => r.registry_id), db, true)
  return { ...out, changed: due.map(r => `${r.name}: ${r.rated ?? '—'} → ${r.scale}`), yours }
}
