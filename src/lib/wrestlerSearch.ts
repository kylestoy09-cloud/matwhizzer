// Wrestler search (Kyle 2026-11-29: "if i search andy clark, andrew clark will never show up nor is there a way to even
// look through a clarks"). The header search used to need the typed text inside both names, and listed five bare names.
// Now:
//   • the last name is matched from its start ("clar" = Clark), and every wrestler with it is ranked by the first name:
//     the same name, a nickname of it (Andy = Andrew, src/lib/preRecordFinishes.ts NICKNAMES), the start of it, a letter
//     off, the same initial, then the rest — so "andy clark" puts Andrew Clark first and still lists every Clark;
//   • a last name with no match is tried a letter or two off ("Burrows" finds Burroughs);
//   • "clark andrew" (last name first) works too;
//   • each result carries its school and where the career stands: active this season, or the final season on record
//     (and class year when known), from rosters, postseason entries, duals, in-season tournaments and the history.
import type { SupabaseClient } from '@supabase/supabase-js'
import { NICKNAMES } from '@/lib/preRecordFinishes'
import { liveSeasonId } from '@/lib/seasons'
import { getSeasons, getHistorySeasons } from '@/lib/seasons-server'

import type { WrestlerHit, WrestlerSearch } from '@/lib/wrestlerHit'
export { hitLine, seasonText, type WrestlerHit, type WrestlerSearch } from '@/lib/wrestlerHit'

type W = { id: string; first_name: string; last_name: string; graduation_year: number | null }
const letters = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '')
const nick = new Map<string, number>(NICKNAMES.flatMap((g, i) => g.map(n => [n, i] as [string, number])))
function lev(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 2) return 3
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)] as number[])
  for (let j = 1; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
  return d[a.length][b.length]
}
function firstScore(typed: string, name: string) {
  const t = letters(typed), n = letters(name)
  if (!t) return 1
  if (n === t) return 10
  if (nick.has(t) && nick.get(t) === nick.get(n)) return 8
  if (n.startsWith(t)) return 7
  if (t.length >= 3 && t.startsWith(n)) return 6
  if (t.length >= 3 && lev(t, n) <= 1) return 6
  if (t.length >= 4 && lev(t, n) <= 2) return 4
  if (n[0] === t[0]) return 2
  return 1
}
const escape = (s: string) => s.replace(/[%_,()]/g, ' ').trim()

async function byLast(db: SupabaseClient, gender: 'M' | 'F', last: string, fuzzy: boolean): Promise<(W & { lastScore: number })[]> {
  const base = () => db.from('wrestlers').select('id, first_name, last_name, graduation_year').eq('gender', gender).eq('is_oos', false)
  // from the start of the last name, and (3+ letters) anywhere in it — "cruz" finds De La Cruz and Santacruz too
  // (review 2026-11-30: the old search matched anywhere; compound names went missing), ranked below a start match
  const [{ data }, { data: inside }] = await Promise.all([
    base().ilike('last_name', `${escape(last)}%`).limit(2000),
    letters(last).length >= 3 ? base().ilike('last_name', `%${escape(last)}%`).limit(500) : Promise.resolve({ data: [] as W[] }),
  ])
  const out = (data ?? []).map(w => ({ ...w, lastScore: letters(w.last_name) === letters(last) ? 3 : 1 }))
  const seen = new Set(out.map(w => w.id))
  for (const w of inside ?? []) if (!seen.has(w.id)) out.push({ ...w, lastScore: 0 })
  if (out.length || !fuzzy || letters(last).length < 4) return out
  // nothing starts that way: a letter or two off, from the same first two letters
  const { data: near } = await base().ilike('last_name', `${escape(last).slice(0, 2)}%`).limit(5000)
  return (near ?? []).filter(w => lev(letters(w.last_name), letters(last)) <= 2).map(w => ({ ...w, lastScore: 0 }))
}

export async function searchWrestlers(db: SupabaseClient, q: string, gender: 'M' | 'F', o: { limit: number; offset?: number }): Promise<WrestlerSearch> {
  const parts = q.trim().split(/\s+/).map(escape).filter(Boolean)
  if (!parts.length || letters(parts.join('')).length < 2) return { total: 0, rows: [] }
  let ranked: { w: W; score: number }[] = []
  if (parts.length === 1) {
    const t = parts[0]
    const [lasts, { data: firsts }] = await Promise.all([
      byLast(db, gender, t, true),
      db.from('wrestlers').select('id, first_name, last_name, graduation_year').eq('gender', gender).eq('is_oos', false).ilike('first_name', `${t}%`).limit(300),
    ])
    const m = new Map<string, { w: W; score: number }>()
    for (const w of lasts) m.set(w.id, { w, score: 20 + w.lastScore })
    for (const w of firsts ?? []) if (!m.has(w.id)) m.set(w.id, { w, score: letters(w.first_name) === letters(t) ? 12 : 10 })
    ranked = [...m.values()]
  } else {
    // first name + last name ("de la cruz" = the rest), and last name + first name
    const first = parts[0], last = parts.slice(1).join(' ')
    const [a, b] = await Promise.all([byLast(db, gender, last, true), byLast(db, gender, parts[parts.length - 1], false)])
    const swapped = parts.length === 2 ? await byLast(db, gender, first, false) : []
    // the whole query as a last name ("de la cruz", "van der beek")
    const whole = await byLast(db, gender, parts.join(' '), false)
    const m = new Map<string, { w: W; score: number }>()
    const add = (w: W & { lastScore: number }, typedFirst: string, bonus: number) => {
      const s = firstScore(typedFirst, w.first_name) * 4 + w.lastScore + bonus
      if ((m.get(w.id)?.score ?? -1) < s) m.set(w.id, { w, score: s })
    }
    for (const w of a) add(w, first, 0)
    if (parts.length > 2) for (const w of b) add(w, parts.slice(0, -1).join(' '), -1)
    for (const w of swapped) if (firstScore(parts[1], w.first_name) >= 6) add(w, parts[1], -2)   // "clark andrew": only a real fit
    for (const w of whole) add(w, '', w.lastScore === 3 ? 30 : 1)   // the exact full last name outranks a first-name guess
    ranked = [...m.values()]
  }
  ranked.sort((x, y) => y.score - x.score || x.w.last_name.localeCompare(y.w.last_name) || x.w.first_name.localeCompare(y.w.first_name))
  const total = ranked.length
  const page = ranked.slice(o.offset ?? 0, (o.offset ?? 0) + o.limit).map(r => r.w)
  // the side's live season (not the newest row: a set-up season isn't live yet), and the Playoff History seasons not
  // switched on — never shown publicly (review 2026-11-30)
  const [seasons, history] = await Promise.all([getSeasons(), getHistorySeasons(gender)])
  const live = liveSeasonId(seasons, gender) ?? 0
  const hidden = new Set(history.filter(h => !h.public).map(h => h.id))
  const careers = await careersOf(db, gender, page.map(w => w.id), live, hidden)
  const schoolIds = [...new Set([...careers.values()].map(c => c.school_id).filter((x): x is number => x != null))]
  const schools = new Map<number, string>()
  for (let i = 0; i < schoolIds.length; i += 300) for (const s of (await db.from('schools').select('id, display_name').in('id', schoolIds.slice(i, i + 300))).data ?? []) schools.set(s.id, s.display_name)
  const rows = page.map(w => {
    const c = careers.get(w.id)
    const graduated = w.graduation_year != null && w.graduation_year < live
    return {
      id: w.id, name: `${w.first_name} ${w.last_name}`.trim(), first_name: w.first_name, last_name: w.last_name, school_id: c?.school_id ?? null, school: c?.school_id != null ? schools.get(c.school_id) ?? null : null,
      // on this season's roster, or records this season, or a class year still to come with last season on record
      active: !graduated && (!!c?.onRoster || (c?.last ?? 0) >= live || (w.graduation_year != null && (c?.last ?? 0) >= live - 1)),
      first_season: c?.first ?? null, last_season: c?.last ?? null, class_year: w.graduation_year,
    }
  })
  return { total, rows }
}

/** Each wrestler's first and last season on record and the school of the last one (season = its end year) */
type Career = { first: number; last: number; school_id: number | null; rank: number; onRoster: boolean }
/** 80 at a time: the id list goes in the request address */
async function careersOf(db: SupabaseClient, gender: 'M' | 'F', ids: string[], live: number, hidden: Set<number>) {
  const out = new Map<string, Career>()
  for (let i = 0; i < ids.length; i += 80) for (const [k, v] of await careersChunk(db, gender, ids.slice(i, i + 80), live, hidden)) out.set(k, v)
  return out
}
async function careersChunk(db: SupabaseClient, gender: 'M' | 'F', ids: string[], live: number, hidden: Set<number>) {
  const out = new Map<string, Career>()
  // rank breaks a tie inside the last season: this season's roster, then postseason entries, duals, tournaments, history
  const seen = (w: string | null, season: number | null | undefined, school: number | null, rank: number) => {
    if (!w || !season || !ids.includes(w) || hidden.has(season)) return
    const c = out.get(w)
    if (!c) { out.set(w, { first: season, last: season, school_id: school, rank, onRoster: false }); return }
    c.first = Math.min(c.first, season)
    if (season > c.last || (season === c.last && rank < c.rank && school != null)) { c.last = season; c.school_id = school ?? c.school_id; c.rank = rank }
  }
  if (!ids.length) return out
  const G = gender === 'F'
  const list = ids.join(',')
  const seasonOf = (s: string | null) => (s && /^\d{4}-\d{2}/.test(s) ? Number(s.slice(0, 4)) + 1 : null)
  const [ros, ent, d, t, h] = await Promise.all([
    db.from(G ? 'girls_season_rosters' : 'boys_season_rosters').select('wrestler_id, school_id, season_id, status').in('wrestler_id', ids),
    db.from('tournament_entries').select('wrestler_id, school_id, tournament:tournaments!inner(season_id)').in('wrestler_id', ids).limit(5000),
    db.from(G ? 'dual_meet_matches_girls' : 'dual_meet_matches').select(`wrestler_a_id, wrestler_b_id, school_a_id, school_b_id, meet:${G ? 'dual_meets_girls' : 'dual_meets'}!dual_meet_id(season_id)`).or(`wrestler_a_id.in.(${list}),wrestler_b_id.in.(${list})`).limit(20000),
    db.from(G ? 'tournament_bouts_girls' : 'tournament_bouts').select(`wrestler1_id, wrestler2_id, wrestler1_school_id, wrestler2_school_id, event:${G ? 'in_season_tournaments_girls' : 'in_season_tournaments'}!in_season_tournament_id(season)`).or(`wrestler1_id.in.(${list}),wrestler2_id.in.(${list})`).limit(20000),
    db.from('history_finishes').select('wrestler_id, year, school_id').in('wrestler_id', ids),
  ])
  for (const r of ros.data ?? []) if (r.status !== 'skipped') { seen(r.wrestler_id, r.season_id, r.school_id, 0); const c = out.get(r.wrestler_id); if (c && r.season_id === live) c.onRoster = true }
  for (const r of (ent.data ?? []) as unknown as { wrestler_id: string; school_id: number | null; tournament: { season_id: number } | null }[]) seen(r.wrestler_id, r.tournament?.season_id, r.school_id, 1)
  for (const r of (d.data ?? []) as unknown as { wrestler_a_id: string | null; wrestler_b_id: string | null; school_a_id: number | null; school_b_id: number | null; meet: { season_id: number } | null }[]) {
    seen(r.wrestler_a_id, r.meet?.season_id, r.school_a_id, 2); seen(r.wrestler_b_id, r.meet?.season_id, r.school_b_id, 2)
  }
  for (const r of (t.data ?? []) as unknown as { wrestler1_id: string | null; wrestler2_id: string | null; wrestler1_school_id: number | null; wrestler2_school_id: number | null; event: { season: string | null } | null }[]) {
    const s = seasonOf(r.event?.season ?? null); seen(r.wrestler1_id, s, r.wrestler1_school_id, 3); seen(r.wrestler2_id, s, r.wrestler2_school_id, 3)
  }
  for (const r of h.data ?? []) seen(r.wrestler_id, r.year, r.school_id, 4)
  return out
}

