// 7 Things starter draft (Kyle 2026-12-16: "analyze my articles — see what i am tracking and then set up the 7 things
// articles for me so that i have something to go off of when i don't have the time to dig into").
// What he tracks, read from the editions he wrote (No. 2 – No. 5, boys and girls): the day's stats line; state ranked
// teams and how they did; the biggest upsets; the hardest match of the night; the quickest pin and tech; first career
// wins; the team with the most finishes and their average time; duals that came down to the last bout; how little mat
// time a dual took. Each line here is one of those, written the way he has written it, from the tab's Snap Shot. Every
// number and name comes from the Snap Shot: nothing is made up, and nothing here publishes. He puts lines in boxes and
// rewrites them. His openers (the stories, the PSAs) are his: no line tries to be one.
import type { SupabaseClient } from '@supabase/supabase-js'
import type { SectionData, TournamentsData, RatedMatchRow } from '@/lib/snapshot/types'
import type { Totals } from '@/lib/snapshot/totals'
import { markTagHtml, meetMarkHtml, statsLine, type Side } from '@/lib/sevenThingsShared'
import { WHIZ_P4P, WHIZ_TOP } from '@/lib/whizRank'

export type StarterLine = { what: string; html: string }

const letters = (s: string) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '')
const esc = (s: string) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const ord = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? 'th'}`
const clock = (sec: number) => (sec < 60 ? `${sec} seconds` : `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`)
const lastName = (n: string) => n.trim().split(/\s+/).slice(1).join(' ') || n
// how a bout ended, as "by …" and as "got the …"
const BY: Record<string, string> = { Fall: 'by fall', TF: 'by tech', MD: 'by major', Dec: 'by decision', 'SV-1': 'in sudden victory', UTB: 'in the ultimate tiebreaker', TB: 'in a tiebreaker' }
const GOT: Record<string, string> = { Fall: 'the fall', TF: 'the tech', MD: 'the major', Dec: 'the decision', 'SV-1': 'the win in sudden victory', UTB: 'the win in the ultimate tiebreaker', TB: 'the win in a tiebreaker' }

export async function starterLines(db: SupabaseClient, g: Side, seasonId: number, date: string, label: string,
  data: SectionData | null, day: Totals | null, tournaments: TournamentsData | null, today?: string): Promise<StarterLine[]> {
  const side = g === 'F' ? 'girls' : 'boys'
  const dow = new Date(`${date}T12:00:00Z`).getUTCDay()
  const night = dow === 6 || dow === 0 ? 'day' : 'night'
  // written late (Kyle 2026-12-16, behind on reports): more than a day after the match day, "last night" names the day
  const late = !!today && (Date.parse(`${today}T12:00:00Z`) - Date.parse(`${date}T12:00:00Z`)) / 864e5 > 1.5
  const dayName = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][dow]
  const when = dow === 6 || dow === 0 || late ? `on ${dayName}` : 'last night'
  const oos = (school: string) => /\((?:[^()]*,\s*)?[A-Z]{2}\)\s*$/.test(school)   // "William Penn (PA)", "Trinity High School (Camp Hill, PA)", a non-NJSIAA "(NJ)" prep
  const out: StarterLine[] = []
  const state = !label || /^state$/i.test(label)

  // ── who is who: school names → ids (this side's name wins), wrestlers' State rankings on the newest published week ──
  const [{ data: sideSchools }, { data: all }] = await Promise.all([
    db.from(`${side}_schools`).select('school_id, display_name').limit(3000),
    db.from('schools').select('id, display_name').limit(5000),
  ])
  const schoolId = new Map<string, number>()
  for (const x of (all ?? []) as { id: number; display_name: string }[]) schoolId.set(letters(x.display_name), x.id)
  for (const x of (sideSchools ?? []) as { school_id: number; display_name: string }[]) schoolId.set(letters(x.display_name), x.school_id)
  const S = (name: string, id?: number | null) => { const sid = id ?? schoolId.get(letters(name)); return sid ? markTagHtml({ kind: 'school', id: String(sid) }, name) : esc(name) }
  const W = (name: string, id?: string | null) => (id ? markTagHtml({ kind: 'wrestler', id }, name) : esc(name))

  const d = data
  const ids = new Set<string>()
  if (d) for (const r of [...d.top_rated_matches.slice(0, 2), ...d.top_upsets_by_gap.slice(0, 3)]) { if (r.winner_id) ids.add(r.winner_id); if (r.loser_id) ids.add(r.loser_id) }
  const wrRank = new Map<string, { rank: number; weight: number }>()
  if (ids.size) {
    const { data: wk } = await db.from('individual_ranking_weeks').select('id').eq('gender', g).eq('season_id', seasonId)
      .not('published_at', 'is', null).lte('published_at', `${date}T23:59:59.999Z`).order('published_at', { ascending: false }).limit(1).maybeSingle()
    if (wk) {
      const { data: rows } = await db.from('individual_rankings').select('wrestler_id, manual_rank, weight_class').eq('week_id', wk.id).eq('gender', g)
        .eq('stage', 'state').in('wrestler_id', [...ids]).not('manual_rank', 'is', null).lte('manual_rank', WHIZ_TOP).gt('weight_class', WHIZ_P4P)
      for (const r of (rows ?? []) as { wrestler_id: string; manual_rank: number; weight_class: number }[]) {
        const have = wrRank.get(r.wrestler_id)
        if (!have || r.manual_rank < have.rank) wrRank.set(r.wrestler_id, { rank: r.manual_rank, weight: Number(r.weight_class) })
      }
    }
  }
  // "Red Bank Catholic's 5th ranked 126 pounder Petter Trezza" / "Hugh Zimmerman of Southern"
  const who = (name: string, id: string | null, school: string) => {
    const r = id ? wrRank.get(id) : undefined
    return r ? `${S(school)}'s ${ord(r.rank)} ranked ${r.weight} pounder ${W(name, id)}` : `${W(name, id)} of ${S(school)}`
  }

  // ── 1. the day's stats (the version changes with the day, as he changes it) ──
  if (day && day.duals > 0) {
    out.push({ what: "Day's stats", html: esc(statsLine({ ...day, doubleForfeits: day.doubleForfeits ?? 0 }, label, new Date(`${date}T12:00:00Z`).getUTCDate())) })
  }
  if (!d) return out

  // ── 2. state ranked teams ──
  const duals = (d.rated_duals ?? []).filter(x => x.result && !/\(tie\)/.test(x.result))
  const sides = (x: (typeof duals)[number]) => {
    const homeWon = x.result!.startsWith(x.home_name)
    const score = x.result!.slice((homeWon ? x.home_name : x.away_name).length).trim().replace('–', '-')
    return homeWon
      ? { w: { id: x.home_id, name: x.home_name, rank: x.home_rank }, l: { id: x.away_id, name: x.away_name, rank: x.away_rank }, score }
      : { w: { id: x.away_id, name: x.away_name, rank: x.away_rank }, l: { id: x.home_id, name: x.home_name, rank: x.home_rank }, score }
  }
  const both = duals.filter(x => x.home_rank && x.away_rank)
  both.slice(0, 2).forEach((x, i) => {
    const { w, l, score } = sides(x)
    const upset = (w.rank ?? 0) > (l.rank ?? 0)
    out.push({ what: 'State ranked teams met', html: `${ord(w.rank!)} ranked ${S(w.name, w.id)} and ${ord(l.rank!)} ranked ${S(l.name, l.id)} was ${both.length === 1 ? 'the' : i ? 'the other' : 'a'} match up between state ranked teams. ${S(w.name, w.id)} ${upset ? 'pulled the upset' : 'won'} ${score}. ${meetMarkHtml(x.dual_meet_id, 'match card')}` })
  })
  const one = duals.filter(x => !!x.home_rank !== !!x.away_rank)
  if (one.length) {
    const lines = one.slice(0, 4).map(x => {
      const { w, l, score } = sides(x)
      // against a team from another state: the result, plainly (Kyle 2026-12-16: "don't mark upsets for oos - we don't
      // know the ranks - just talk about oos matches without ratings")
      if (!w.rank && oos(w.name)) return `The ${ord(l.rank!)} ranked team in the state, ${S(l.name, l.id)}, fell to ${S(w.name, w.id)} ${score}. ${meetMarkHtml(x.dual_meet_id, 'match card')}`
      return w.rank
        ? `The ${ord(w.rank)} ranked team in the state, ${S(w.name, w.id)}, took down ${S(l.name, l.id)} ${score}. ${meetMarkHtml(x.dual_meet_id, 'match card')}`
        : `*** UPSET *** ${S(w.name, w.id)} took down the ${ord(l.rank!)} ranked team in the state, ${S(l.name, l.id)}, ${score}. ${meetMarkHtml(x.dual_meet_id, 'match card')}`
    })
    out.push({ what: `State ranked teams in action (${one.length})`, html: lines.join('<br>') })
  }
  const njDual = duals.find(x => !oos(x.home_name) && !oos(x.away_name))
  if (!both.length && !one.length && njDual) {
    const { w, l, score } = sides(njDual)
    out.push({ what: 'Highest rated dual', html: `No state ranked teams were in action. The highest rated dual of the ${night} had ${S(w.name, w.id)} taking down ${S(l.name, l.id)} ${score}. ${meetMarkHtml(njDual.dual_meet_id, 'match card')}` })
  }

  // ── 3. upsets ──
  // no highlight is about a team from another state (Kyle 2026-12-16: "never include highlights about out of state
  // schools in this report"): their wrestlers have no ratings here, so an upset, a hardest match or a first win with one
  // in it is left out, and the next one takes its place
  const ups = (d.top_upsets_by_gap ?? []).filter(u => !oos(u.winner_school) && !oos(u.loser_school))
  if (ups[0]) {
    const u = ups[0]
    let html = `${who(u.winner_name, u.winner_id, u.winner_school)} had the biggest upset of the ${night}, taking down ${who(u.loser_name, u.loser_id, u.loser_school)} ${BY[u.result_type] ?? ''}`.trim() + '.'
    const more = ups.slice(1, 3)
    if (more.length) html += ` ${more.map(m => (m.winner_id && wrRank.has(m.winner_id) ? who(m.winner_name, m.winner_id, m.winner_school) : `${m.weight_class} pounder ${who(m.winner_name, m.winner_id, m.winner_school)}`)).join(' and ')} also pulled out the upset${more.length > 1 ? 's' : ''}.`
    out.push({ what: 'Biggest upsets', html })
  }

  // ── 4. the hardest match of the night ──
  const top: RatedMatchRow | undefined = (d.top_rated_matches ?? []).find(m => !oos(m.winner_school) && !oos(m.loser_school))
  if (top) {
    out.push({ what: 'Hardest match', html: `${who(top.winner_name, top.winner_id, top.winner_school)} had the hardest match of the ${night}, going up against ${who(top.loser_name, top.loser_id, top.loser_school)} at ${top.weight_class}. ${esc(lastName(top.winner_name))} got ${GOT[top.result_type] ?? 'the win'}.` })
  }

  // ── 5. quickest pin and tech ──
  const pin = (d.fastest_pin ?? []).find(x => !oos(x.school_name)), tech = (d.fastest_tech ?? []).find(x => !oos(x.school_name))
  if (pin) {
    let html = `${W(pin.wrestler_name, pin.wrestler_id)} of ${S(pin.school_name)} only needed ${clock(pin.fall_time_sec)} to secure the quickest pin of the ${night}${pin.season_high ? ' and so far, the quickest pin of the year' : ''}.`
    if (tech) html += ` ${W(tech.wrestler_name, tech.wrestler_id)} of ${S(tech.school_name)} had the fastest tech fall${tech.season_high ? ' of the season' : ''}, racking up a 15 point advantage in ${clock(tech.fall_time_sec)}.`
    out.push({ what: 'Quickest pin and tech', html })
  } else if (tech) {
    out.push({ what: 'Quickest tech', html: `${W(tech.wrestler_name, tech.wrestler_id)} of ${S(tech.school_name)} needed just ${clock(tech.fall_time_sec)} to secure the fastest tech fall of the ${night}.` })
  }

  // ── 6. first career wins ──
  const firsts = [...(d.first_career_matches ?? [])].filter(f => !oos(f.school_name)).sort((a, b) => b.opponent_hammer - a.opponent_hammer)
  if (firsts.length) {
    const [a, b] = firsts
    const n = firsts.length
    const lead = b
      ? `${W(a.wrestler_name, a.wrestler_id)} of ${S(a.school_name, a.school_id)} and ${W(b.wrestler_name, b.wrestler_id)} of ${S(b.school_name, b.school_id)} had the two highest rated first match/first career wins.`
      : `${W(a.wrestler_name, a.wrestler_id)} of ${S(a.school_name, a.school_id)} got ${GOT[a.result_type] ?? 'the win'} for a first career win in a first career match.`
    out.push({ what: `First career wins (${n})`, html: n > 2 ? `A bunch of first career matches, first career wins happened ${when}: ${n} in all. ${lead}` : lead })
  }

  // ── 7. the team with the most finishes ──
  const stops = (d.team_combined_stops ?? []).find(x => !oos(x.school_name))
  if (stops && stops.count > 1) {
    out.push({ what: 'Most finishes by a team', html: `${S(stops.school_name, stops.school_id)} led the ${night === 'day' ? 'day' : 'evening'}, ending ${stops.count} total matches early${stops.avg_time_sec != null ? ` with an average time of ${clock(Math.round(stops.avg_time_sec))}` : ''}.` })
  }

  // ── more: down to the wire, mat time, the most lopsided, streaks, tournaments ──
  for (const f of (d.final_bout_wins ?? []).filter(x => !oos(x.winning_school) && !oos(x.losing_school)).slice(0, 2)) {
    const nums = f.score.split(/[–-]/).map(Number).sort((x, y) => y - x)
    const ff = /^(for|ff|forfeit|m\.?for)/i.test(f.last_result_type)
    out.push({ what: 'Came down to the last bout', html: `${S(f.winning_school)} took their match with ${S(f.losing_school)} down to the wire, ${nums.join('-')}${nums[0] === nums[1] ? ' on criteria' : ''}. ${ff ? `A forfeit at ${f.last_weight_class} in the final bout of the ${night} decided it` : `${esc(f.last_winner_name)} got ${GOT[f.last_result_type] ?? 'the win'} at ${f.last_weight_class} in the final bout of the ${night} to secure the dub`}. ${meetMarkHtml(f.dual_meet_id, 'match card')}` })
  }
  const quick = (d.fastest_duals ?? []).find(x => !oos(x.school1) && !oos(x.school2))
  if (quick && quick.bout_count >= (g === 'F' ? 6 : 10)) {
    out.push({ what: 'Least mat time in a dual', html: `Speaking of fast, the entire ${S(quick.school1)}/${S(quick.school2)} match had less than ${Math.floor(quick.total_seconds / 60) + 1} minutes of total action${quick.season_high ? ', the least of any dual this season' : ''}. ${meetMarkHtml(quick.dual_meet_id, 'match card')}` })
  }
  const lop = d.largest_margin
  if (lop && !oos(lop.winner_school) && !oos(lop.loser_school)) {
    const nums = lop.score.split(/[–-]/).map(Number).sort((x, y) => y - x)
    out.push({ what: 'Most lopsided dual', html: `${S(lop.winner_school)} had the most lopsided win of the ${night}, ${nums.join('-')} over ${S(lop.loser_school)}${lop.season_high ? ', the largest margin of the season' : ''}.` })
  }
  // a tournament school we can't match to one of ours is that event's code (never shown): the name goes without it
  const ofS = (school: string) => (schoolId.has(letters(school)) ? ` of ${S(school)}` : '')
  if (state && tournaments) {
    const champ = (tournaments.top_champs ?? []).find(x => !oos(x.school_name)), low = (tournaments.lowest_seed_wins ?? []).find(x => !oos(x.school_name))
    const tu = tournaments.biggest_upset && !oos(tournaments.biggest_upset.winner_school) && !oos(tournaments.biggest_upset.loser_school) ? tournaments.biggest_upset : null
    if (champ) out.push({ what: 'Toughest road to a title', html: `${W(champ.wrestler_name, champ.wrestler_id)}${ofS(champ.school_name)} had the toughest road to a title on the ${night}, winning ${champ.weight_class} at the ${esc(champ.tournament_name)}.` })
    if (low && low.seed > 2) out.push({ what: 'Lowest seed to win a title', html: `${W(low.wrestler_name, low.wrestler_id)}${ofS(low.school_name)} came in as the ${ord(low.seed)} seed at ${low.weight_class} and left the ${esc(low.tournament_name)} with the title.` })
    if (tu) out.push({ what: 'Biggest tournament upset', html: `The biggest upset on the tournament side came at the ${esc(tu.tournament_name)}, where ${esc(tu.winner_name)}${ofS(tu.winner_school)} took down ${esc(tu.loser_name)}${ofS(tu.loser_school)} ${BY[tu.result_type] ?? ''} at ${tu.weight_class}.`.replace(/\s+\./g, '.').replace(/\s+at /, ' at ') })
  }
  const streak = (d.streaks?.pin ?? []).find(x => !oos(x.school_name))
  if (streak && streak.streak_len >= 4) {
    out.push({ what: 'Longest pin streak (season to date: check that it grew this day)', html: `${W(streak.wrestler_name, streak.wrestler_id)} of ${S(streak.school_name, streak.school_id)} has now pinned ${streak.streak_len} straight, the longest active run in ${state ? 'the state' : esc(label)}.` })
  }
  // one box per thing (Kyle 2026-12-16: "you have two final pins as two boxes. can we add two things to one box?"): lines
  // of the same kind (two duals decided in the last bout, two ranked match ups) share a box, one under the other
  const merged: StarterLine[] = []
  for (const l of out) {
    const have = merged.find(m => m.what === l.what)
    if (have) have.html += `<br>${l.html}`
    else merged.push({ ...l })
  }
  return merged
}
