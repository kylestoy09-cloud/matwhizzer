// H2H All Time (Kyle 2026-12-10: "all time can pull any wrestlers resume we have on file, so medal bin, career records,
// NJSIAA Tournament records, college stuff, world stuff … just pull everything you have and put it in a side by side
// comparison"). One wrestler's whole file, from the same tables the profile reads:
//   high school bouts — duals (dual_meet_matches), in-season tournaments (tournament_bouts) and the NJSIAA postseason
//     (matches, through tournament_entries) — season by season and career, with how each win came;
//   NJSIAA tournament records — district / region / state W-L, pins and finishes;
//   medals — postseason finishes (brackets, history_podiums, and the pre-record finishes tied to the profile from
//     history_finishes), counted as the Medal Bin counts them (src/lib/medals.ts: a district 4th is not a medal);
//   in-season tournaments — each one's W-L and pins (the drop-down under Career);
//   offseason podiums (Super 32, Fargo …), college (NCAA) and world / Olympic spots.
// Seasons not yet public in the history work are left out, as on the profile.
import type { SupabaseClient } from '@supabase/supabase-js'
import { isMedal, medalLevelOf, type MedalLevel } from '@/lib/medals'
import { collegeCareer, careerTotals, type CareerTotals } from '@/lib/ncaa/stats'
import { worldCareer, worldTotals, type WorldTotals } from '@/lib/world/career'
import { offseasonBadges } from '@/lib/offseasonBadges'
import { getHistorySeasons } from '@/lib/seasons-server'
import { njWeight } from '@/lib/njWeight'

export type Tally = { w: number; l: number; pins: number; tfs: number; mds: number; decs: number; ffw: number; fastestPin: number | null; pinSecs: number; timedPins: number; fastestTf: number | null; tfSecs: number; timedTfs: number }
export type SchoolBit = { id: number; name: string; logo: string | null; color: string | null; dir: string | null; is_nj: boolean }
export type ResumeSeason = { season: number; school: string | null; weights: number[]; postWeights: number[]; all: Tally; duals: Tally; tournaments: Tally; postseason: Tally }
export type Finish = { season: number; level: MedalLevel | 'other'; tournament: string; place: number; medal: boolean; weight: string | null }   // weight as wrestled there (2026-12-10)
export type EventLine = { season: number; name: string; date: string | null; tally: Tally }
export type Resume = {
  id: string; name: string; gender: 'M' | 'F'; gradYear: number | null; oos: boolean
  school: SchoolBit | null            // the newest high school we have them at
  firstSeason: number | null; lastSeason: number | null
  career: Tally; seasons: ResumeSeason[]
  njsiaa: Record<MedalLevel, Tally & { trips: number }>   // NJSIAA tournament records
  medals: Record<MedalLevel, { n: number; titles: number }>
  finishes: Finish[]                  // every postseason finish, medals and not
  tournaments: EventLine[]            // in-season tournaments
  offseason: { year: number; label: string; place: number }[]
  college: { totals: CareerTotals; years: { year: number; college: string; level: string; weight: number; place: number | null; w: number; l: number }[] } | null
  world: { totals: WorldTotals; spots: { year: number; event: string; weight: string; place: number | null; finish: string | null }[] } | null
}

const blank = (): Tally => ({ w: 0, l: 0, pins: 0, tfs: 0, mds: 0, decs: 0, ffw: 0, fastestPin: null, pinSecs: 0, timedPins: 0, fastestTf: null, tfSecs: 0, timedTfs: 0 })
/** add one bout: rt = the result type as stored (FALL, TF, MD, DEC, FORFEIT …) */
function add(t: Tally, won: boolean, rt: string | null, secs: number | null) {
  const r = (rt ?? '').toUpperCase()
  if (!won) { t.l++; return }
  t.w++
  if (r === 'FORFEIT' || r === 'FOR' || r === 'FF') t.ffw++
  else if (r === 'FALL') { t.pins++; if (secs != null && secs > 0) { t.pinSecs += secs; t.timedPins++; t.fastestPin = t.fastestPin == null ? secs : Math.min(t.fastestPin, secs) } }
  // a tech fall's time; 6:00 is left out: ~600 bracket TFs carry exactly 6:00 with no time in the score as copied (a fill-in)
  else if (r.startsWith('TF')) { t.tfs++; if (secs != null && secs > 0 && secs < 360) { t.tfSecs += secs; t.timedTfs++; t.fastestTf = t.fastestTf == null ? secs : Math.min(t.fastestTf, secs) } }
  else if (r === 'MD') t.mds++
  else t.decs++
}
/** "Boy_s Districts District 18" → "District 18", "Boy_s Regions r5" → "Region 5", "Boy_s States" → "State" (as the profile) */
export function cleanEventName(raw: string): string {
  let n = raw.replace('Boy_s ', '').replace('Girl_s ', '').replace(/^Districts /, '').replace(/^Regions r(\d+)$/i, 'Region $1').replace(/^Regions /, '')
  n = n.replace(/^States$/, 'State')
  return n
}
const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null)

export async function buildResume(db: SupabaseClient, id: string): Promise<Resume | null> {
  const { data: w } = await db.from('wrestlers').select('id, first_name, last_name, gender, graduation_year, is_oos').eq('id', id).maybeSingle()
  if (!w) return null
  const g: 'M' | 'F' = w.gender === 'F' ? 'F' : 'M'
  const girls = g === 'F'
  const hidden = new Set((await getHistorySeasons(g)).filter(h => !h.public).map(h => h.id))
  const ok = (s: number | null | undefined) => s != null && !hidden.has(s)

  const [entriesR, boutsR, dualsR, podsR, histR, college, world, badges] = await Promise.all([
    db.from('tournament_entries').select('id, school_id, tournament:tournaments(name, tournament_type, season_id)').eq('wrestler_id', id),
    db.from(girls ? 'tournament_bouts_girls' : 'tournament_bouts').select(`winner, result_type, fall_time_seconds, weight_class, wrestler1_id, wrestler2_id, wrestler1_school_id, wrestler2_school_id, event:${girls ? 'in_season_tournaments_girls' : 'in_season_tournaments'}!in_season_tournament_id(id, name, start_date, season)`).or(`wrestler1_id.eq.${id},wrestler2_id.eq.${id}`),
    db.from(girls ? 'dual_meet_matches_girls' : 'dual_meet_matches').select(`result_type, fall_time_seconds, weight_class, is_double_forfeit, wrestler_a_id, wrestler_b_id, winner_id, meet:${girls ? 'dual_meets_girls' : 'dual_meets'}(season_id, team1_school_id, team2_school_id)`).or(`wrestler_a_id.eq.${id},wrestler_b_id.eq.${id}`),
    db.from('history_podiums').select('place, weight, tournament:tournaments(name, tournament_type, season_id)').eq('wrestler_id', id).not('weight', 'is', null),
    db.from('history_finishes').select('year, level, region, place, school_id, weight').eq('wrestler_id', id),
    collegeCareer(db, g, id).catch(() => []),
    worldCareer(db, g, id).catch(() => []),
    offseasonBadges(db, g, [id]).then(m => m.get(id) ?? []).catch(() => []),
  ])

  const seasons = new Map<number, ResumeSeason>()
  const seasonOf = (s: number) => seasons.get(s) ?? (seasons.set(s, { season: s, school: null, weights: [], postWeights: [], all: blank(), duals: blank(), tournaments: blank(), postseason: blank() }), seasons.get(s)!)
  const career = blank()
  const schoolBySeason = new Map<number, number>()
  const weightAt = (s: ResumeSeason, wt: unknown) => { const n = parseInt(String(wt ?? ''), 10); if (n > 0 && !s.weights.includes(n)) s.weights.push(n) }

  // duals
  for (const m of (dualsR.data ?? []) as unknown as { result_type: string | null; fall_time_seconds: number | null; weight_class: string | null; is_double_forfeit: boolean; wrestler_a_id: string | null; winner_id: string | null; meet: { season_id: number; team1_school_id: number | null; team2_school_id: number | null } | null }[]) {
    const meet = one(m.meet)
    if (!meet || m.is_double_forfeit || !ok(meet.season_id)) continue
    const s = seasonOf(meet.season_id), won = m.winner_id === id
    add(s.duals, won, m.result_type, m.fall_time_seconds); add(s.all, won, m.result_type, m.fall_time_seconds); add(career, won, m.result_type, m.fall_time_seconds)
    weightAt(s, m.weight_class)
    const sch = m.wrestler_a_id === id ? meet.team1_school_id : meet.team2_school_id
    if (sch) schoolBySeason.set(meet.season_id, sch)
  }
  // in-season tournaments ("2025-26" → season 2026: seasons are keyed by their ending year)
  const events = new Map<string, EventLine>()
  for (const b of (boutsR.data ?? []) as unknown as { winner: number | null; result_type: string | null; fall_time_seconds: number | null; weight_class: string | null; wrestler1_id: string | null; wrestler1_school_id: number | null; wrestler2_school_id: number | null; event: { id: number; name: string; start_date: string | null; season: string | null } | null }[]) {
    const ev = one(b.event)
    const sid = ev?.season ? parseInt(ev.season.split('-')[0], 10) + 1 : NaN
    if (b.winner == null || !ev || !ok(sid)) continue
    const me1 = b.wrestler1_id === id, won = (me1 && b.winner === 1) || (!me1 && b.winner === 2)
    const s = seasonOf(sid)
    add(s.tournaments, won, b.result_type, b.fall_time_seconds); add(s.all, won, b.result_type, b.fall_time_seconds); add(career, won, b.result_type, b.fall_time_seconds)
    weightAt(s, njWeight(b.weight_class, girls ? 'F' : 'M'))
    const key = `${ev.id}`
    const line = events.get(key) ?? (events.set(key, { season: sid, name: ev.name, date: ev.start_date, tally: blank() }), events.get(key)!)
    add(line.tally, won, b.result_type, b.fall_time_seconds)
    const sch = me1 ? b.wrestler1_school_id : b.wrestler2_school_id
    if (sch && !schoolBySeason.has(sid)) schoolBySeason.set(sid, sch)
  }
  // NJSIAA postseason: the bracket bouts of each entry
  type Entry = { id: string; school_id: number | null; tournament: { name: string; tournament_type: string; season_id: number } | null }
  const entries = ((entriesR.data ?? []) as unknown as Entry[]).map(e => ({ ...e, tournament: one(e.tournament) })).filter(e => e.tournament && ok(e.tournament.season_id))
  const njsiaa: Resume['njsiaa'] = { district: { ...blank(), trips: 0 }, region: { ...blank(), trips: 0 }, state: { ...blank(), trips: 0 } }
  const finishes: Finish[] = []
  if (entries.length) {
    const ids = entries.map(e => e.id), byId = new Map(entries.map(e => [e.id, e]))
    const sel = 'round, bracket_side, win_type, fall_time_seconds, winner_entry_id, loser_entry_id, weight_class:weight_classes(weight)'
    const [{ data: wins }, { data: losses }] = await Promise.all([
      db.from('matches').select(sel).in('winner_entry_id', ids), db.from('matches').select(sel).in('loser_entry_id', ids),
    ])
    type M = { round: string | null; bracket_side: string | null; win_type: string | null; fall_time_seconds: number | null; winner_entry_id: string | null; loser_entry_id: string | null; weight_class: { weight: number } | null }
    const byEntry = new Map<string, { m: M; won: boolean }[]>()
    for (const [rows, won] of [[wins, true], [losses, false]] as const) for (const m of (rows ?? []) as unknown as M[]) {
      const eid = (won ? m.winner_entry_id : m.loser_entry_id)!
      // a bye: the other side is empty
      if (!m.loser_entry_id || !m.winner_entry_id) continue
      byEntry.set(eid, [...(byEntry.get(eid) ?? []), { m, won }])
    }
    for (const e of entries) {
      const t = e.tournament!, lv = medalLevelOf(t.tournament_type)
      const bouts = byEntry.get(e.id) ?? []
      const s = seasonOf(t.season_id)
      if (e.school_id) schoolBySeason.set(t.season_id, e.school_id)
      for (const { m, won } of bouts) {
        add(s.postseason, won, m.win_type, m.fall_time_seconds); add(s.all, won, m.win_type, m.fall_time_seconds); add(career, won, m.win_type, m.fall_time_seconds)
        weightAt(s, one(m.weight_class)?.weight)
        { const pw = one(m.weight_class)?.weight; if (pw && !s.postWeights.includes(pw)) s.postWeights.push(pw) }
        if (lv) add(njsiaa[lv], won, m.win_type, m.fall_time_seconds)
      }
      if (lv && bouts.length) njsiaa[lv].trips++
      // the finish, as the profile reads it: the placement bout on the right side of the bracket
      const final = (round: string, side: 'championship' | 'consolation') => bouts.find(b => b.m.round === round && (b.m.bracket_side === side || (side === 'championship' && !b.m.bracket_side)))
      const place = (() => {
        const f = final('F', 'championship'); if (f) return f.won ? 1 : 2
        for (const [r, p] of [['3rd_Place', 3], ['5th_Place', 5], ['7th_Place', 7]] as const) { const x = final(r, 'consolation'); if (x) return x.won ? p : p + 1 }
        return null
      })()
      const wt = bouts.map(b => one(b.m.weight_class)?.weight).find(x => x != null)
      if (place != null) finishes.push({ season: t.season_id, level: lv ?? 'other', tournament: cleanEventName(t.name), place, medal: lv ? isMedal(lv, place) : false, weight: wt != null ? String(wt) : null })
    }
    void byId
  }
  for (const p of (podsR.data ?? []) as unknown as { place: number; weight: number | string | null; tournament: { name: string; tournament_type: string; season_id: number } | null }[]) {
    const t = one(p.tournament)
    if (!t || !ok(t.season_id) || finishes.some(f => f.tournament === cleanEventName(t.name) && f.season === t.season_id)) continue
    const lv = medalLevelOf(t.tournament_type)
    finishes.push({ season: t.season_id, level: lv ?? 'other', tournament: cleanEventName(t.name), place: p.place, medal: lv ? isMedal(lv, p.place) : false, weight: p.weight != null ? String(p.weight) : null })
  }
  for (const f of (histR.data ?? []) as { year: number; level: string; region: number | null; place: number; school_id: number | null; weight: string | null }[]) {
    if (f.school_id && !schoolBySeason.has(f.year)) schoolBySeason.set(f.year, f.school_id)   // before our records: the school on the finish
    const lv: MedalLevel = f.level === 'state' ? 'state' : 'region'
    const name = lv === 'state' ? 'State' : `Region ${f.region ?? ''}`.trim()
    if (finishes.some(x => x.season === f.year && x.level === lv)) continue
    finishes.push({ season: f.year, level: lv, tournament: name, place: f.place, medal: isMedal(lv, f.place), weight: f.weight ?? null })
  }
  finishes.sort((a, b) => a.season - b.season || ['district', 'region', 'state', 'other'].indexOf(a.level) - ['district', 'region', 'state', 'other'].indexOf(b.level))
  const medals = { district: { n: 0, titles: 0 }, region: { n: 0, titles: 0 }, state: { n: 0, titles: 0 } } as Resume['medals']
  for (const f of finishes) if (f.medal && f.level !== 'other') { medals[f.level].n++; if (f.place === 1) medals[f.level].titles++ }

  // schools: each season's, then the newest for the header
  const schoolIds = [...new Set(schoolBySeason.values())]
  const { data: schools } = schoolIds.length ? await db.from('schools').select('id, display_name, logo_url, primary_color, logo_direction, is_nj').in('id', schoolIds) : { data: [] }
  const sch = new Map((schools ?? []).map(s => [s.id as number, s]))
  for (const [sid, schId] of schoolBySeason) seasonOf(sid).school = (sch.get(schId)?.display_name as string | undefined) ?? null
  const seasonList = [...seasons.values()].filter(s => s.all.w + s.all.l > 0).sort((a, b) => a.season - b.season)
  const newest = [...schoolBySeason.entries()].sort((a, b) => b[0] - a[0])[0]?.[1]
  const s0 = newest != null ? sch.get(newest) : undefined
  const years = [...seasonList.map(s => s.season), ...finishes.map(f => f.season)]

  return {
    id, name: `${w.first_name ?? ''} ${w.last_name ?? ''}`.trim(), gender: g, gradYear: (w.graduation_year as number | null) ?? null, oos: !!w.is_oos,
    school: s0 ? { id: s0.id as number, name: s0.display_name as string, logo: (s0.logo_url as string | null) ?? null, color: (s0.primary_color as string | null) ?? null, dir: (s0.logo_direction as string | null) ?? null, is_nj: !!s0.is_nj } : null,
    firstSeason: years.length ? Math.min(...years) : null, lastSeason: years.length ? Math.max(...years) : null,
    career, seasons: seasonList, njsiaa, medals, finishes,
    tournaments: [...events.values()].sort((a, b) => (a.date ?? '').localeCompare(b.date ?? '')),
    offseason: badges.map(b => ({ year: b.year, label: b.label, place: b.place })).sort((a, b) => a.year - b.year),
    college: college.length ? { totals: careerTotals(college), years: college.map(y => ({ year: y.year, college: y.college?.name ?? y.college_raw, level: y.level, weight: y.weight, place: y.place, w: y.wins, l: y.losses })) } : null,
    world: world.length ? { totals: worldTotals(world), spots: world.map(s => ({ year: s.year, event: s.event, weight: s.weight, place: s.place, finish: s.finish })) } : null,
  }
}
