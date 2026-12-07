// Schedule Import (preseason step 4, Kyle 2026-11-28): every school's Track schedule → the season's events.
//   Duals: both schools list it, same date, same home team → ready. A different date, each saying it's at the other's
//     gym, or only one school listing it → review (Kyle holds it or pushes it; later rounds try again).
//   Tris / quads: one event however the schedules write it ("Quad@Schalick w/Holy Spirit, Haddon Twp & Vineland",
//     "Schalick Quad #1", "Bloomfield, North Bergen, Morristown, Clifton Quad"): on one date, listings whose schools
//     name each other (or the same host) are the same event. Named "<Host> Quad" / "<Host> Tri" (+ the date when a host
//     has more than one). Host unknown, or more teams than a quad → review.
//   Tournaments / dual tournaments: grouped by name; matched to the season's tournaments (Tournament Hub slate).
//   JV → hidden (kept). A blank level is varsity when another school lists the event as Varsity; else review.
// Server only. Boys and girls separate.
import { looseName } from './teams'
import type { OurData } from './teamReview'
import { kindOf, stateOf, tournamentKey, type TrackListing, type TrackSchedule, type ListingKind } from './schedules'

export type Listing = TrackListing & { schoolId: number; kind: ListingKind; state: string | null; text: string; schools: number[]; others: string[]; host: number | null; title?: string | null; guessed?: number[] }
export type PlannedEvent = {
  key: string; kind: 'dual' | 'tri' | 'quad' | 'tournament' | 'dual_tournament' | 'jamboree' | 'jv'
  name: string; dateStart: string; dateEnd: string | null; time: string | null
  hostId: number | null; homeId: number | null; awayId: number | null
  teams: number[]; otherTeams: string[]; outOfState: boolean; tournamentId: string | null
  jamboreeId?: string | null   // girls: the jamboree (jamborees_girls) it is
  aliases: string[]; status: 'ready' | 'review' | 'hidden'; reason: string | null
  listings: Listing[]
  title?: string | null   // a named tri / quad's own name ("Joe Dimario Quad"); the site shows it with the teams under it
  venueStatus?: 'confirmed' | 'unknown'   // tris / quads: the schedules name the host, or not (a soft hold: pushed, venue TBD)
}
/** a Hub tournament (or girls jamboree) the schedule lines can be — under its own name or a way a schedule wrote it
 *  (an alias of its linked event: Kyle linked it in the review, so the link holds every round) */
export type SlateTournament = { id: string; name: string; season: string; start: string | null; kind?: 'tournament' | 'dual_tournament' | 'jamboree' }

// ── school names inside event text ───────────────────────────────────────────
const STOP = new Set(['quad', 'tri', 'meet', 'match', 'triangular', 'double', 'dual', 'w', 'with', 'and', 'vs', 'v', 'at', 'the', 'tbd', 'tba', 'nj'])

export function makeResolver(our: OurData) {
  const exact = new Map<string, Set<number>>(), loose = new Map<string, Set<number>>()
  const put = (m: Map<string, Set<number>>, k: string, id: number) => { if (!k) return; if (!m.has(k)) m.set(k, new Set()); m.get(k)!.add(id) }
  for (const [id, ns] of our.namesBySchool) for (const n of ns) { put(exact, n, id); put(loose, looseName(n), id) }
  for (const [lower, a] of our.aliasByLower) if (a.type === 'abbreviation' && our.schools.has(a.schoolId)) put(exact, lower, a.schoolId)
  const one = (s: Set<number> | undefined) => {
    if (!s) return null
    if (s.size === 1) return [...s][0]
    const p = [...s].filter(i => our.programs.has(i))
    return p.length === 1 ? p[0] : null
  }
  /** one phrase → one school (exact name, alias or abbreviation; else the same loose name), or null */
  const resolve = (phrase: string): number | null => {
    const p = phrase.trim().replace(/^[@\s]+|[,.\s]+$/g, '')
    if (!p || STOP.has(p.toLowerCase())) return null
    return one(exact.get(p.toLowerCase())) ?? (looseName(p).length > 2 ? one(loose.get(looseName(p))) : null)
  }
  /** every school named in a piece of text: the longest run of words that names one school, then the next */
  const scan = (text: string): { schools: number[]; others: string[] } => {
    const words = text.replace(/\b(tri|quad|match|meet)-/gi, '$1 ').replace(/\//g, ' / ').replace(/[(),&]/g, ' , ').replace(/@/g, ' @ ').split(/\s+/).filter(Boolean)
    const schools: number[] = [], others: string[] = []
    let i = 0, leftover: string[] = []
    // a name Kyle marked "not a team" in the review (alias type schedule_ignore) is dropped (Kyle 2026-11-30)
    const ignored = (t: string) => our.aliasByLower.get(t.toLowerCase())?.type === 'schedule_ignore'
    const flush = () => { const t = leftover.join(' ').replace(/^[/,\s]+|[/,\s]+$/g, ''); if (t && !ignored(t) && !t.split(/\s+/).every(w => STOP.has(w.toLowerCase()) || /^[#\d/,.-]+$/.test(w))) others.push(t); leftover = [] }
    while (i < words.length) {
      if ([',', '/', '@'].includes(words[i]) || STOP.has(words[i].toLowerCase().replace(/[.:]/g, ''))) { flush(); i++; continue }
      let hit: { id: number; j: number } | null = null
      for (let j = Math.min(words.length, i + 7); j > i; j--) {
        const phrase = words.slice(i, j).join(' ').replace(/ \/ /g, '/')
        if (words.slice(i, j).some(w => w === ',' || w === '@')) continue
        const id = resolve(phrase)
        if (id != null) { hit = { id, j }; break }
      }
      if (hit) { flush(); if (!schools.includes(hit.id)) schools.push(hit.id); i = hit.j } else { leftover.push(words[i]); i++ }
    }
    flush()
    // a leftover joined by hyphens whose parts are each a school ("Perth Amboy- Sayreville", "Perth Amboy-Sayreville"):
    // those schools (a real hyphenated name, Scotch Plains-Fanwood, matched whole above) — Kyle 2026-11-30
    for (const o of [...others]) {
      const parts = o.split(/\s*-\s*/).filter(Boolean)
      if (parts.length < 2) continue
      const ids = parts.map(x => resolve(x))
      if (ids.every((x): x is number => x != null)) { others.splice(others.indexOf(o), 1); for (const id of ids) if (!schools.includes(id)) schools.push(id) }
    }
    // a leftover that's part of a found school's name ("Arthur L." of "Arthur L. Johnson") isn't another team
    const wordsOf = (id: number) => new Set([...(our.namesBySchool.get(id) ?? [])].flatMap(n => looseName(n).split(' ')))
    const found = schools.flatMap(id => [...wordsOf(id)])
    const partOf = (o: string) => { const ws = looseName(o).split(' ').filter(w => w.length > 1); return ws.length > 0 && ws.every(w => found.includes(w)) }
    return { schools, others: others.filter(o => !partOf(o)) }
  }
  /** a school written as its initials ("WD" = West Deptford) */
  const initialsOf = (id: number) => new Set([...(our.namesBySchool.get(id) ?? [])].map(n => n.split(/[\s-]+/).filter(w => /^[A-Za-z]/.test(w) && !/^(of|the|and|hs|high|school)$/i.test(w)).map(w => w[0].toLowerCase()).join('')).filter(x => x.length >= 2))
  /** A short or misspelled way of writing a school (Kyle 2026-11-30: "you misread and create issues that don't exist"):
   *  its initials ("ALJ", "NVD"), its words shortened in order ("Par Hills", "Del Val", "Windsor North", "N. Plainfield",
   *  "Pt. Beach"), or a letter or two off ("Sayerville", "Hamnilton North-Nottingham"). `among`: only those schools (the
   *  teams already at the event); otherwise every school, kept only when exactly one fits. */
  const DIR = new Set(['n', 's', 'e', 'w'])
  const lev = (a: string, b: string) => {
    if (Math.abs(a.length - b.length) > 2) return 3
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)] as number[])
    for (let j = 1; j <= b.length; j++) d[0][j] = j
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    return d[a.length][b.length]
  }
  const subseq = (a: string, b: string) => { let i = 0; for (const ch of b) if (ch === a[i]) i++; return i === a.length }
  // a word written short: its start ("Par" Parsippany), or its letters in order from the first ("Pt" Point, "Twp")
  const wordFits = (tok: string, w: string) => w.startsWith(tok) || (tok.length >= 2 && tok[0] === w[0] && subseq(tok, w)) || (tok.length >= 5 && w.length >= 5 && tok[0] === w[0] && lev(tok, w) <= 2)
  /** how well a phrase fits a name: the name words it leaves out (0 = every word), or -1 when it doesn't fit */
  const shortFor = (phrase: string, name: string): number => {
    const t = looseName(phrase).split(' ').filter(Boolean), w = looseName(name).split(' ').filter(Boolean)
    if (!t.length || !w.length) return -1
    if (t.length === 1 && t[0].length < 3) return -1
    let j = 0, used = 0
    for (const tok of t) {
      if (tok.length < 2 && !DIR.has(tok)) return -1
      while (j < w.length && !wordFits(tok, w[j])) j++
      if (j === w.length) return -1
      j++; used++
    }
    return w.length - used
  }
  /** the best (lowest) fit of a phrase to a school: initials 0, a short form by the words it leaves out, a letter or two
   *  off 1; among the event's own teams also a nickname spelled from the name's letters ("Colls") 2; -1 = no fit */
  const fit = (phrase: string, id: number, loose: boolean): number => {
    const p = looseName(phrase).replace(/ /g, '')
    if (p.length >= 2 && initialsOf(id).has(p)) return 0
    let best = -1
    for (const n of our.namesBySchool.get(id) ?? []) {
      const sf = shortFor(phrase, n)
      const ln = looseName(n).replace(/ /g, '')
      const cand = [sf, p.length >= 6 && lev(p, ln) <= 2 ? 1 : -1, loose && p.length >= 4 && p[0] === ln[0] && subseq(p, ln) ? 2 : -1, loose && p.length >= 4 && ln.length > p.length && ln.endsWith(p) ? 2 : -1].filter(x => x >= 0)
      for (const c of cand) if (best < 0 || c < best) best = c
    }
    return best
  }
  // one generic word ("South", "North", "Central") names a school only among the event's own teams, never anywhere
  const GENERIC1 = new Set(['south', 'north', 'east', 'west', 'central', 'valley', 'county', 'city', 'park', 'hills', 'memorial', 'catholic', 'academy', 'regional', 'township', 'high', 'tech', 'greater', 'upper', 'lower', 'new', 'saint', 'st'])
  const fuzzy = (phrase: string, among?: number[]): number | null => {
    if (!among && GENERIC1.has(looseName(phrase))) return null
    const pool = among ?? [...our.namesBySchool.keys()]
    const scored = pool.map(id => ({ id, f: fit(phrase, id, !!among) })).filter(x => x.f >= 0).sort((a, b) => a.f - b.f)
    if (!scored.length) return null
    return scored.length === 1 || scored[0].f < scored[1].f ? scored[0].id : null
  }
  return { resolve, scan, initialsOf, fuzzy }
}

/** the host a tri/quad name gives: "Quad@X", "Quad at X", "Tri @ X", "X Quad", "@X, vs …" */
function hostPhrase(text: string): string | null {
  const t = text.replace(/#\s?\d+|\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/g, ' ').replace(/\s+/g, ' ').trim()
  let m = /\b(?:quad|tri(?:-meet)?)\s*(?:@|\bat\b)\s*([^,&]+?)(?:\s+w\/|\s+with\b|\s*,|\s*&|$)/i.exec(t)
  if (m) return m[1]
  m = /^@\s*([^,]+)/.exec(t)
  if (m) return m[1]
  m = /^([^,]+?)\s+(?:quad|tri(?:-meet)?|tri-match)\b/i.exec(t)
  if (m && !/^(quad|tri)$/i.test(m[1])) return m[1]
  return null
}

// ── the plan ─────────────────────────────────────────────────────────────────
export type OosSchools = { schools: { id: number; name: string }[]; aliases: { alias: string; id: number }[] }
export function planSchedules(schedules: { schoolId: number; schedule: TrackSchedule }[], our: OurData, slate: SlateTournament[], seasonLabel: string, loadedSchools: Set<number>, oos?: OosSchools, opts?: { jamborees?: boolean }): { events: PlannedEvent[]; listings: Listing[] } {
  const { resolve, scan, initialsOf, fuzzy } = makeResolver(our)
  const nameOf = (id: number | null) => (id == null ? '?' : our.schools.get(id)?.name ?? `school ${id}`)
  const listings: Listing[] = []
  const TOURNEY_WORDS = /tournament|tourney|classic|invitational|\binv\b|memorial|holiday|championship|conference|county|brawl|beast|battle|\bcup\b|\bopen\b|iron ?man|pride|cell block|scuffle|kick-?off|duals?\b|jamboree|\bjam\b|\bjam(?:bo|ob)\w*|\b(?:queens?|kings?) of the\b|grapple|melee|takedown|clash|showdown|challenge|shoot-?out|rumble|throw-?down|\bbash\b/i   // + the girls' names (Kyle 2026-12-07: "Queen of the Hill" became a 10-team quad: "Queen" → Queen of Peace, "Hill" → Hillsborough); "of the" keeps Queen of Peace a school
  // the schools that posted the same line that day: a short name on it is one of them before any school statewide
  // ("Lata , Ville , N.Plainfield, Monty Quad" on Immaculata, Montgomery, North Plainfield, Somerville — Kyle 2026-12-02)
  const posters = new Map<string, number[]>()
  for (const { schoolId, schedule } of schedules) for (const l of schedule.listings) {
    const k = `${l.dateStart}|${sameText(stateOf(l.name).text)}`
    posters.set(k, [...new Set([...(posters.get(k) ?? []), schoolId])])
  }
  for (const { schoolId, schedule } of schedules) for (const l of schedule.listings) {
    const { text, state } = stateOf(l.name)
    const samePosters = posters.get(`${l.dateStart}|${sameText(text)}`) ?? []
    let kind = kindOf(l)
    // boys have no jamborees (Kyle 2026-12-02): a boys line that says jamboree is a tournament
    if (kind === 'jamboree' && !opts?.jamborees) kind = 'tournament'
    // "A vs B": a dual, home not given
    const vs = /^(.+?)\s+vs\.?\s+(.+)$/i.exec(text)
    if (kind === 'tournament' && vs && !/,/.test(vs[2])) {
      const a = resolve(stateOf(vs[1]).text), b = resolve(stateOf(vs[2]).text)
      if (a != null && b != null) { listings.push({ ...l, schoolId, kind: 'dual', state, text, schools: [a, b], others: [], host: null }); continue }
    }
    // no tournament words: a bare opponent ("Waldwick/Midland Park") is a dual, a list of teams is a tri / quad
    if (kind === 'tournament' && !TOURNEY_WORDS.test(text) && !(state && state !== 'NJ')) {
      const sc = scan(text)
      const opp = sc.schools.filter(x => x !== schoolId)
      if (opp.length === 1 && !sc.others.length && !/,/.test(text)) { listings.push({ ...l, schoolId, kind: 'dual', state, text, schools: [schoolId, opp[0]], others: [], host: /^@/.test(text) ? opp[0] : null }); continue }
      if (opp.length + sc.others.length >= 2) kind = 'multi'
    }
    // "Fair Lawn/Manville/Whippany Park @ Morristown": one side is a list of schools — a tri / quad at the other side
    // (a real co-op name with a slash, Lodi/Saddle Brook, resolves whole and stays a dual) — Kyle 2026-11-30
    if (kind === 'dual' && text.includes(' @ ')) {
      const [away, home] = text.split(' @ ').map(x => stateOf(x).text)
      if (resolve(away) == null) {
        const sc = scan(away)
        // two or more schools in it (a name we can't place is carried along: "Hunterdon Central, Hammonton, & TR South")
        if (sc.schools.length >= 2 || (sc.schools.length >= 1 && sc.others.length >= 1 && /[,/&]/.test(away))) {
          const h = resolve(home) ?? fuzzy(home)
          const placed = sc.others.map(o => { const p = fuzzy(o, samePosters); return { o, id: p ?? fuzzy(o), guess: p == null } })
          listings.push({ ...l, schoolId, kind: 'multi', state, text, schools: [...new Set([schoolId, ...sc.schools, ...placed.flatMap(x => (x.id != null ? [x.id] : [])), ...(h != null ? [h] : [])])],
            others: [...placed.filter(x => x.id == null).map(x => x.o), ...(h == null ? [home] : [])], host: h,
            guessed: placed.flatMap(x => (x.id != null && x.guess ? [x.id] : [])) })
          continue
        }
      }
    }
    const base: Listing = { ...l, schoolId, kind, state, text, schools: [], others: [], host: null }
    if (kind === 'dual') {
      const [away, home] = text.split(' @ ').map(s => stateOf(s).text)
      const a = resolve(away), h = resolve(home)
      base.schools = [a, h].filter((x): x is number => x != null)
      base.others = [a == null ? away : null, h == null ? home : null].filter((x): x is string => !!x)
      base.host = h
      // the listing school is one side: whichever side didn't resolve to it is the opponent
      if (a == null && h === schoolId) base.schools = [h]
      if (h == null && a === schoolId) base.schools = [a]
    } else if (kind === 'multi') {
      const s = scan(text)
      base.schools = [...new Set([schoolId, ...s.schools])]
      base.others = s.others.filter(o => !/^(quad|tri)/i.test(o))
      const hp = hostPhrase(text)
      // the whole host phrase first, exact or as a short form ("Midd South" = Middletown South, not the "Midd" alias of
      // Middlesex-Dunellen), then the schools inside it
      const hpFuzzy = hp && resolve(hp) == null ? fuzzy(hp) : null
      base.host = hp ? resolve(hp) ?? hpFuzzy ?? scan(hp).schools[0] ?? null : null
      if (hpFuzzy != null) {
        const inside = scan(hp!).schools.filter(id => id !== hpFuzzy && id !== schoolId)   // a piece of the host's name, not a team
        base.schools = [...new Set([...base.schools.filter(id => !inside.includes(id)), hpFuzzy])]
      }
      // initials or a short form of a school at it ("WD" on West Deptford's "WD Quad w/ …", "Par Hills" on Parsippany
      // Hills' own schedule) are that school, not another team
      const byInitials = (o: string) => base.schools.find(id => initialsOf(id).has(o.toLowerCase().replace(/[^a-z]/g, ''))) ?? fuzzy(o, base.schools)
      for (const o of [...base.others]) { const id = byInitials(o); if (id != null) { base.others = base.others.filter(x => x !== o); if (hp && hp.trim().toLowerCase() === o.trim().toLowerCase()) base.host = id } }
      if (base.host == null && hp) base.host = byInitials(hp)
      // one of the schools that posted this same line that day ("Monty" = Montgomery, "Ville" = Somerville)
      for (const o of [...base.others]) { const id = fuzzy(o, samePosters.filter(x => !base.schools.includes(x))); if (id != null) { base.others = base.others.filter(x => x !== o); base.schools.push(id); if (hp && hp.trim().toLowerCase() === o.trim().toLowerCase()) base.host = id } }
      // still unknown: a name that fits exactly one school anywhere ("Del Val", "Pt. Beach") is that school — a guess,
      // so it never ties two events together on its own
      base.guessed = []
      for (const o of [...base.others]) { const id = fuzzy(o); if (id != null) { base.others = base.others.filter(x => x !== o); if (!base.schools.includes(id)) { base.schools.push(id); base.guessed.push(id) } if (hp && hp.trim().toLowerCase() === o.trim().toLowerCase()) base.host = id } }
      if (base.host == null && hp) base.host = fuzzy(hp)
      // "Quad w/ A/B/C" on a school's own schedule, the school not among the guests: it hosts
      const guests = /\bw\/|\bwith\b/i.exec(text) ? scan(text.slice(/\bw\/|\bwith\b/i.exec(text)!.index)).schools : []
      if (base.host == null && guests.length && !guests.includes(schoolId)) base.host = schoolId
      // "Joe Dimario Quad", "Hudson County Quad" (Kyle 2026-12-01: "joe is the name of the quad … most quads don't get
      // names, but thats the name"): a name before "Quad" / "Tri" that isn't a school is the event's own name, not a team
      if (base.host == null && hp && /^[^,@]+?\s+(?:quad|tri(?:-meet)?|tri-match)\b/i.test(text)) {
        const h = hp.trim().toLowerCase()
        if (base.others.some(o => o.trim().toLowerCase() === h)) {
          base.others = base.others.filter(o => o.trim().toLowerCase() !== h)
          base.title = (/^([^,@]+?\s+(?:quad|tri(?:-meet)?|tri-match))\b/i.exec(text)?.[1] ?? text).replace(/\s+/g, ' ').trim()
        }
      }
    }
    listings.push(base)
  }
  const events: PlannedEvent[] = []
  const blankOnly = (ls: Listing[]) => ls.every(l => !l.level)

  // duals: by pair of schools
  const duals = listings.filter(l => l.kind === 'dual')
  const pairKey = (l: Listing) => {
    const opp = l.schools.find(s => s !== l.schoolId) ?? null
    return opp == null ? null : [Math.min(l.schoolId, opp), Math.max(l.schoolId, opp)].join('|')
  }
  const byPair = new Map<string, Listing[]>()
  for (const l of duals) {
    const k = pairKey(l)
    if (k == null) {
      // the opponent isn't one of our schools (out of state, a name we don't know)
      events.push(dualEvent([l], `Only ${nameOf(l.schoolId)} lists it; the opponent “${l.others.join(', ')}” isn’t one of our schools`))
      continue
    }
    byPair.set(k, [...(byPair.get(k) ?? []), l])
  }
  function dualEvent(ls: Listing[], reason: string | null): PlannedEvent {
    const l = ls[0]
    const ids = [...new Set(ls.flatMap(x => x.schools))]
    const home = ls.find(x => x.host != null)?.host ?? null
    const away = ids.find(i => i !== home) ?? null
    const date = ls.map(x => x.dateStart).sort()[0]
    const [lo, hi] = [Math.min(...ids, Infinity), Math.max(...ids, -Infinity)]
    return {
      key: ids.length === 2 ? `dual|${date}|${lo}|${hi}` : `dual|${date}|${l.schoolId}|${l.text}`, kind: 'dual',
      name: home != null && away != null ? `${nameOf(away)} @ ${nameOf(home)}` : l.text, dateStart: date, dateEnd: null, time: ls.find(x => x.time)?.time ?? null,
      hostId: home, homeId: home, awayId: away, teams: ids, otherTeams: [...new Set(ls.flatMap(x => x.others))], outOfState: false, tournamentId: null,
      aliases: [...new Set(ls.map(x => x.text))], status: reason ? 'review' : blankOnly(ls) ? 'review' : 'ready',
      reason: reason ?? (blankOnly(ls) ? 'Neither school lists it as Varsity (greyed out on Track)' : null), listings: ls,
    }
  }
  for (const [k, ls] of byPair) {
    const [lo, hi] = k.split('|').map(Number)
    const fromLo = ls.filter(l => l.schoolId === lo), fromHi = ls.filter(l => l.schoolId === hi)
    const usedHi = new Set<Listing>()
    for (const a of fromLo) {
      const same = fromHi.find(b => !usedHi.has(b) && b.dateStart === a.dateStart)
      if (same) {
        usedHi.add(same)
        events.push(dualEvent([a, same], a.host !== same.host ? `Home team: ${nameOf(a.schoolId)} says ${a.host != null ? `at ${nameOf(a.host)}` : '?'}, ${nameOf(same.schoolId)} says ${same.host != null ? `at ${nameOf(same.host)}` : '?'}` : null))
        continue
      }
      // the other school has it on a nearby date
      const near = fromHi.filter(b => !usedHi.has(b) && Math.abs(Date.parse(b.dateStart) - Date.parse(a.dateStart)) <= 10 * 864e5)
      if (near.length === 1) {
        usedHi.add(near[0])
        events.push(dualEvent([a, near[0]], `Date: ${nameOf(a.schoolId)} has ${a.dateStart}, ${nameOf(near[0].schoolId)} has ${near[0].dateStart}`))
        continue
      }
      const other = hi
      events.push(dualEvent([a], loadedSchools.has(other) ? `Only ${nameOf(a.schoolId)} lists it: not on ${nameOf(other)}’s schedule` : `Only ${nameOf(a.schoolId)} lists it: ${nameOf(other)}’s schedule isn’t in yet`))
    }
    for (const b of fromHi) if (!usedHi.has(b)) events.push(dualEvent([b], loadedSchools.has(lo) ? `Only ${nameOf(b.schoolId)} lists it: not on ${nameOf(lo)}’s schedule` : `Only ${nameOf(b.schoolId)} lists it: ${nameOf(lo)}’s schedule isn’t in yet`))
  }

  // tris / quads: same date, the listings that name each other or the same host
  const multis = listings.filter(l => l.kind === 'multi')
  const parent = multis.map((_, i) => i)
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])))
  for (let i = 0; i < multis.length; i++) for (let j = i + 1; j < multis.length; j++) {
    const a = multis[i], b = multis[j]
    if (a.dateStart !== b.dateStart) continue
    // two listings on one school's own schedule are two events (South River listed both the Freehold Twp and the Shore
    // Regional quad on 12/19); two different named hosts are two events (Kyle 2026-11-30)
    if (a.schoolId === b.schoolId) continue
    if (a.host != null && b.host != null && a.host !== b.host) continue
    // the same name, word for word, on two schools' schedules that day ("Joe Dimario Quad" on four of them) is one event
    // (Kyle 2026-12-01); a bare "Quad" / "Double Dual" isn't enough — those are suggested in the review, never joined
    const sameName = sameText(a.text) === sameText(b.text) && distinctiveText(a.text)
    // a team guessed from a short name anywhere in the state doesn't tie two events together ("Ville" read as Vineland
    // joined the Lata quad to the Buena quad — Kyle 2026-12-02)
    const sure = (l: Listing) => l.schools.filter(x => !(l.guessed ?? []).includes(x))
    if (sameName || sure(a).includes(b.schoolId) || sure(b).includes(a.schoolId) || (a.host != null && a.host === b.host)) parent[find(i)] = find(j)
  }
  const groups = new Map<number, Listing[]>()
  multis.forEach((l, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), l]))
  const multiEvents: PlannedEvent[] = []
  for (const ls of groups.values()) {
    const teams = [...new Set(ls.flatMap(l => l.schools))]
    // a name that's the initials of a team at it ("WD" on Pennsville's listing of West Deptford's quad) isn't another team
    const others = [...new Set(ls.flatMap(l => l.others))].filter(o => !teams.some(t => initialsOf(t).has(o.toLowerCase().replace(/[^a-z]/g, ''))) && fuzzy(o, teams) == null)
    const tbd = ls.some(l => /\bTBD\b|\bTBA\b/i.test(l.text))
    const hosts = new Map<number, number>()
    for (const l of ls) if (l.host != null) hosts.set(l.host, (hosts.get(l.host) ?? 0) + 1)
    const hostRank = [...hosts].sort((x, y) => y[1] - x[1])
    let host = hostRank.length && (hostRank.length === 1 || hostRank[0][1] > hostRank[1][1]) ? hostRank[0][0] : null
    const said = ls.map(l => l.text.toLowerCase())
    const quadWord = said.some(s => /\bquad/.test(s)), triWord = said.some(s => /\btri|double dual/.test(s))
    const size = teams.length + others.length + (tbd ? 1 : 0)
    const kind: 'tri' | 'quad' = quadWord && !triWord ? 'quad' : triWord && !quadWord ? 'tri' : size >= 4 ? 'quad' : 'tri'
    const titles = new Map<string, number>(); for (const l of ls) if (l.title) titles.set(l.title, (titles.get(l.title) ?? 0) + 1)
    let title: string | null = [...titles].sort((x, y) => y[1] - x[1])[0]?.[0] ?? null
    // a "name" that is one of its teams written short ("ALJ Quad" = Arthur L. Johnson's, "Sayerville Quad") is where it
    // is, not a name: that team hosts
    if (title) {
      const head = title.replace(/\s+(?:quad|tri(?:-meet)?|tri-match)$/i, '').trim()
      const named = resolve(head)
      const at = (named != null && teams.includes(named) ? named : null) ?? teams.find(t => initialsOf(t).has(head.toLowerCase().replace(/[^a-z]/g, ''))) ?? fuzzy(head, teams)
      if (at != null) { title = null; if (host == null && hostRank.length === 0) host = at }
    }
    const reasons: string[] = []
    if (host == null) reasons.push(hostRank.length > 1 ? `Host: the schedules disagree (${hostRank.map(h => nameOf(h[0])).join(' / ')})` : 'Host unknown: the schedules don’t say whose gym')
    if (quadWord && triWord) reasons.push('Some schedules call it a tri, some a quad')
    if (size > (kind === 'quad' ? 4 : 3)) reasons.push(`${size} teams named for a ${kind}`)
    if (others.length) reasons.push(`Not one of our schools: ${others.join(', ')}`)
    else if (teams.length + (tbd ? 1 : 0) < (kind === 'quad' ? 4 : 3)) reasons.push(`Only ${teams.length} of the ${kind === 'quad' ? 4 : 3} teams known so far`)
    if (blankOnly(ls)) reasons.push('No school lists it as Varsity (greyed out on Track)')
    // a team whose own schedule is in but doesn't list it (Kyle 2026-12-01: these went to Ready unseen) → review
    const missing = teams.filter(t => loadedSchools.has(t) && !ls.some(l => l.schoolId === t))
    if (missing.length) reasons.push(`Not on ${missing.map(nameOf).join(', ')}’s schedule`)
    // Kyle 2026-12-01: the teams known but not the venue is a soft hold — on the schedule (venue TBD), fixed later; and
    // the name lists every team, the host last when known: "Holy Spirit, Haddon Township, Vineland @ Schalick"
    const venueOnly = reasons.length > 0 && reasons.every(r => /^Host unknown/.test(r))
    const list = [...teams.filter(t => t !== host).map(t => nameOf(t)), ...others].sort((a, b) => a.localeCompare(b))
    multiEvents.push({
      key: `multi|${ls[0].dateStart}|${host ?? Math.min(...teams)}`, kind, name: host != null ? `${list.join(', ')} @ ${nameOf(host)}` : list.join(', '),
      dateStart: ls[0].dateStart, dateEnd: null, time: ls.find(l => l.time)?.time ?? null, hostId: host, homeId: host, awayId: null,
      teams, otherTeams: others, outOfState: false, tournamentId: null, aliases: [...new Set(ls.map(l => l.text))],
      status: reasons.length && !venueOnly ? 'review' : 'ready', reason: venueOnly ? null : reasons.join(' · ') || null, listings: ls,
      venueStatus: host != null ? 'confirmed' : 'unknown', title,
    })
  }
  events.push(...multiEvents)

  // tournaments, dual tournaments, jamborees, JV: grouped by name
  const slateByKey = new Map<string, SlateTournament[]>()
  for (const t of slate) { const k = tournamentKey(t.name); slateByKey.set(k, [...(slateByKey.get(k) ?? []), t]) }
  const named = listings.filter(l => ['tournament', 'dual_tournament', 'jamboree', 'jv'].includes(l.kind))
  const byT = new Map<string, Listing[]>()
  for (const l of named) { const k = `${l.kind === 'jv' ? 'jv' : 'tournament'}|${tournamentKey(l.text)}`; byT.set(k, [...(byT.get(k) ?? []), l]) }
  for (const [k, ls] of byT) {
    const tk = k.split('|')[1]
    const kind = ls.some(l => l.kind === 'jv') ? 'jv' : ls.some(l => l.kind === 'dual_tournament') ? 'dual_tournament' : ls.some(l => l.kind === 'jamboree') ? 'jamboree' : 'tournament'
    const dates = [...new Set(ls.map(l => l.dateStart))].sort()
    const oos = ls.some(l => l.state && l.state !== 'NJ')
    // JV events aren't on the slate (a JV tournament isn't its varsity namesake)
    let candidates = kind === 'jv' ? [] : slateByKey.get(tk) ?? []
    let fuzzy = false
    if (!candidates.length && kind !== 'jv') { candidates = closeTournaments(tk, dates[0], slate); fuzzy = candidates.length > 0 }
    const one = (ts: SlateTournament[]) => ts.filter((t, i) => ts.findIndex(x => x.id === t.id) === i)   // a name and its aliases: one tournament
    const thisSeason = one(candidates.filter(t => t.season === seasonLabel))
    const lastSeason = one(candidates.filter(t => t.season !== seasonLabel))
    const reasons: string[] = []
    if (thisSeason.length > 1) reasons.push(`Could be ${thisSeason.map(t => t.name).join(' or ')}`)
    if (kind !== 'jv') {
      if (thisSeason.length === 1 && fuzzy) reasons.push(`Matched to ${thisSeason[0].name}`)
      if (!thisSeason.length) reasons.push(lastSeason.length ? `On last season’s list (${lastSeason[0].name}), not set up for ${seasonLabel} in the Tournament Hub` : 'Not in the Tournament Hub: new?')
      if (dates.length > 1) reasons.push(`Schools list different dates: ${dates.join(', ')}`)
      if (blankOnly(ls)) reasons.push('No school lists it as Varsity (greyed out on Track)')
    }
    const counts = new Map<string, number>(); for (const l of ls) counts.set(l.text, (counts.get(l.text) ?? 0) + 1)
    if (thisSeason.length > 1) thisSeason.length = 0
    // the Hub's record decides what it is: a tournament, a dual tournament or (girls) a jamboree
    const pick = thisSeason[0] ?? null
    // the Hub's own name (the slate lists each record under its name first, then the ways schedules wrote it)
    const hubName = pick ? slate.find(t => t.id === pick.id)?.name ?? pick.name : null
    const display = hubName ?? [...counts].sort((a, b) => b[1] - a[1])[0][0]
    const linkedKind = pick?.kind ?? null
    events.push({
      key: `${kind === 'jv' ? 'jv' : 'tournament'}|${tk}|${dates[0].slice(0, 4)}`, kind: linkedKind && kind !== 'jv' ? linkedKind : kind, name: display, dateStart: dates[0], dateEnd: ls.find(l => l.dateEnd)?.dateEnd ?? null,
      time: ls.find(l => l.time)?.time ?? null, hostId: null, homeId: null, awayId: null, teams: [...new Set(ls.map(l => l.schoolId))], otherTeams: [],
      outOfState: oos, tournamentId: pick && pick.kind !== 'jamboree' ? pick.id : null, jamboreeId: pick?.kind === 'jamboree' ? pick.id : null, aliases: [...counts.keys()],
      status: kind === 'jv' ? 'hidden' : reasons.filter(r => !r.startsWith('Matched to')).length ? 'review' : 'ready', reason: kind === 'jv' ? 'JV: not needed (kept)' : reasons.join(' · ') || null, listings: ls,
    })
  }
  // keys are unique per season (two clusters on one date with the same host, a pair listed twice on one day)
  const seenKey = new Map<string, number>()
  for (const e of events) { const n = (seenKey.get(e.key) ?? 0) + 1; seenKey.set(e.key, n); if (n > 1) e.key = `${e.key}#${n}` }
  // an out-of-state opponent we have a profile for ("Monsignor Farrell" = Monsignor Farrell (NY)) is linked to it, so the
  // results land on the same team (Kyle 2026-11-30); the event's key stays as it was (decisions kept)
  if (oos) {
    const base = (n: string) => looseName(n.replace(/\s*\([A-Z]{2}\)\s*$/, '').replace(/,\s*[A-Z]{2}$/, ''))
    const byName = new Map<string, Set<number>>()
    for (const sc of oos.schools) { const k = base(sc.name); if (k) byName.set(k, (byName.get(k) ?? new Set()).add(sc.id)) }
    for (const a of oos.aliases) { const k = base(a.alias); if (k) byName.set(k, (byName.get(k) ?? new Set()).add(a.id)) }
    for (const e of events) {
      if (!e.otherTeams.length) continue
      const keep: string[] = []
      for (const o of e.otherTeams) {
        const ids = byName.get(base(o))
        if (ids && ids.size === 1) {
          const id = [...ids][0]
          if (!e.teams.includes(id)) e.teams.push(id)
          e.outOfState = true
          // the host: "St. Joseph Metuchen @ Monsignor Farrell"
          if (e.kind === 'dual' && e.homeId == null && e.aliases.some(a => base(a.split(' @ ')[1] ?? '') === base(o))) { e.homeId = id; e.hostId = id; e.awayId = e.teams.find(t => t !== id) ?? null }
        } else keep.push(o)
      }
      e.otherTeams = keep
    }
  }
  return { events, listings }
}

/** a schedule line's words, for "the same name": case, spacing and punctuation aside */
export const sameText = (t: string) => t.toLowerCase().replace(/[^a-z0-9#]+/g, ' ').trim()
/** more than "Quad", "Tri #2", "Double Dual": a name that picks out one event */
export const distinctiveText = (t: string) => sameText(t).split(' ').some(w => w && !/^(quad|tri|triangular|double|dual|duals|meet|match|vs|v|at|w|with|and|the|nj|#?\d+|#)$/.test(w))

// the words that tell tournaments apart ("Sam Cali" of "Sam Cali Battle for The Belt")
const GENERIC = new Set(['tournament', 'classic', 'invitational', 'holiday', 'memorial', 'wrestling', 'boys', 'girls', 'open', 'the', 'and', 'of', 'for', 'annual', 'hs', 'high', 'school', 'varsity'])
const distinct = (k: string) => new Set(k.split(' ').filter(w => w && !GENERIC.has(w)))
/** this name's tournament on the slate when its distinctive words sit inside the other's (either way) and the dates are
 *  within 3 days (when the slate has a date): "Sam Cali Tournament" → Sam Cali Battle for The Belt */
function closeTournaments(key: string, date: string, slate: SlateTournament[]): SlateTournament[] {
  const a = distinct(key)
  const joined = [...a].join('')
  if (!a.size) return []
  return slate.filter(t => {
    const b = distinct(tournamentKey(t.name))
    if (!b.size) return false
    const sub = [...a].every(w => b.has(w)) || [...b].every(w => a.has(w)) || [...b].join('') === joined
    const strong = [...a].filter(w => b.has(w)).some(w => w.length >= 4) || [...b].join('') === joined
    if (!sub || !strong) return false
    if (!t.start) return true
    const shift = (Date.parse(t.start) - Date.parse(date)) / 864e5
    // last season's edition: the same weekend a year earlier
    return Math.abs(shift) <= 3 || Math.abs(shift + 364) <= 7 || Math.abs(shift + 371) <= 7
  })
}

/** the name a quad goes by: our name without "High School", "Regional" etc. ("Schalick", "Point Beach") */
export function shortName(n: string): string {
  return n.replace(/\s+(High School|HS|H\.S\.|Regional High School)$/i, '').trim()
}
