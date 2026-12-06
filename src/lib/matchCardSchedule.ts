// Match cards for the schedule (Kyle 2026-12-02: "each dual needs a match card"; the card is the admin Match Card test
// harness as worked out — "we worked the test card to exactly how we want it"). A card is one dual: a scheduled dual
// ({side}_schedule_events, kind 'dual') or one pairing inside a tri / quad ({side}_schedule_matchups). Before the meet its
// bouts are projected from the rosters (Kyle 2026-12-03: the roster wrestler at each weight; two at a weight → the higher
// rating; the scorer can change any weight). A tri / quad card carries its banner (Kyle 2026-12-02: the host's colors,
// "<Host> Tri / Quad" — its own name when it has one, "Quad · host TBD" with no host — and a dropdown to its other duals).
// The card ids are the schedule's own uuids (the event for a dual, the matchup for a pairing), so the card's head-to-head
// lookups can leave "this meet" out without a clash. Server key: the schedule and roster tables are service-role only.
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { streamingLinkFor, shownStreams } from '@/lib/streamingLinks'

type Db = ReturnType<typeof createSupabaseAdmin>
const WEIGHTS = { M: [106, 113, 120, 126, 132, 138, 144, 150, 157, 165, 175, 190, 215, 285], F: [100, 107, 114, 120, 126, 132, 138, 145, 152, 165, 185, 235] }
const WORD: Record<string, string> = { tri: 'Tri', quad: 'Quad' }

export type CardListItem = { id: string; date: string; kind: string; label: string; a: string; b: string; group: string | null }
export type CardGroup = { eventId: string; kind: 'tri' | 'quad'; label: string; bg: string; fg: string; pairs: { id: string; label: string }[] }

type School = { id: number; display_name: string; header_background: string | null; logo_url: string | null; logo_direction: string | null; color_primary: string | null; color_secondary: string | null; color_tertiary: string | null }

async function schoolsById(db: Db, ids: number[]) {
  const m = new Map<number, School>()
  if (!ids.length) return m
  const { data } = await db.from('schools').select('id, display_name, header_background, logo_url, logo_direction, color_primary, color_secondary, color_tertiary').in('id', [...new Set(ids)])
  for (const s of data ?? []) m.set(s.id, s as School)
  return m
}

// a tri / quad's own name, else its host's (Kyle 2026-12-02)
const groupLabel = (e: { kind: string; title: string | null; host_school_id: number | null }, sch: Map<number, School>) =>
  e.title ?? (e.host_school_id && sch.get(e.host_school_id) ? `${sch.get(e.host_school_id)!.display_name} ${WORD[e.kind]}` : `${WORD[e.kind]} · host TBD`)

/** The day's cards: each scheduled dual and each pairing of each tri / quad (pushed events only). */
export async function listScheduledCards(g: 'M' | 'F', date: string): Promise<CardListItem[]> {
  const side = g === 'F' ? 'girls' : 'boys'
  const db = createSupabaseAdmin()
  const { data: evs } = await db.from(`${side}_schedule_events`).select('id, kind, name, title, date_start, home_school_id, host_school_id, teams')
    .eq('status', 'pushed').eq('date_start', date).in('kind', ['dual', 'tri', 'quad']).order('name')
  const groups = (evs ?? []).filter(e => e.kind !== 'dual')
  const { data: mu } = groups.length ? await db.from(`${side}_schedule_matchups`).select('id, event_id, school_a, school_b').in('event_id', groups.map(e => e.id)).neq('status', 'didnt_happen') : { data: [] }
  const sch = await schoolsById(db, [...(evs ?? []).flatMap(e => e.teams as number[]), ...(mu ?? []).flatMap(m => [m.school_a, m.school_b])])
  const nm = (id: number | null) => (id != null ? sch.get(id)?.display_name : null) ?? 'TBD'
  const out: CardListItem[] = []
  for (const e of evs ?? []) {
    if (e.kind === 'dual') {
      const [a, b] = homeAway(e.teams as number[], e.home_school_id)
      out.push({ id: e.id, date: e.date_start, kind: 'dual', label: `${nm(a)} @ ${nm(b)}`, a: nm(a), b: nm(b), group: null })
    } else {
      const label = groupLabel(e, sch)
      for (const m of (mu ?? []).filter(x => x.event_id === e.id)) {
        const [a, b] = homeAway([m.school_a, m.school_b], e.host_school_id)
        out.push({ id: m.id, date: e.date_start, kind: e.kind, label: `${label}: ${nm(a)} vs ${nm(b)}`, a: nm(a), b: nm(b), group: label })
      }
    }
  }
  return out
}

// [away, home]: the home team (or the tri / quad host) second; neither known → as listed
function homeAway(teams: number[], home: number | null): [number | null, number | null] {
  const [x, y] = [teams[0] ?? null, teams[1] ?? null]
  if (home != null && x === home) return [y, x]
  return [x, y]
}

/** One card, by its id (a scheduled dual's event id, or a tri / quad pairing's matchup id), in the shape the card reads. */
export async function scheduledCard(g: 'M' | 'F', id: string) {
  const side = g === 'F' ? 'girls' : 'boys'
  const db = createSupabaseAdmin()
  const { data: m } = await db.from(`${side}_schedule_matchups`).select('id, event_id, school_a, school_b').eq('id', id).maybeSingle()
  const { data: e } = await db.from(`${side}_schedule_events`)
    .select('id, season_id, kind, name, title, date_start, meet_time, home_school_id, host_school_id, teams')
    .eq('id', m ? m.event_id : id).maybeSingle()
  if (!e || (!m && e.kind !== 'dual')) return null

  const pairTeams = m ? [m.school_a, m.school_b] : (e.teams as number[])
  const [awayId, homeId] = homeAway(pairTeams, m ? e.host_school_id : e.home_school_id)

  // the tri / quad: banner in the host's colors and the other pairings
  let group: CardGroup | null = null
  let sch = await schoolsById(db, [...(e.teams as number[]), ...pairTeams])
  if (m) {
    const { data: all } = await db.from(`${side}_schedule_matchups`).select('id, school_a, school_b').eq('event_id', e.id).neq('status', 'didnt_happen')
    sch = await schoolsById(db, [...(e.teams as number[]), ...(all ?? []).flatMap(p => [p.school_a, p.school_b])])
    const host = e.host_school_id ? sch.get(e.host_school_id) : undefined
    const bg = host?.header_background ?? host?.color_primary ?? '#475569'
    group = {
      eventId: e.id, kind: e.kind as 'tri' | 'quad', label: groupLabel(e, sch), bg, fg: textOn(bg, [host?.color_primary, host?.color_secondary, host?.color_tertiary]),
      pairs: (all ?? []).map(p => { const [a, b] = homeAway([p.school_a, p.school_b], e.host_school_id); return { id: p.id, label: `${sch.get(a!)?.display_name ?? 'TBD'} vs ${sch.get(b!)?.display_name ?? 'TBD'}` } }),
    }
  }

  const A = awayId != null ? sch.get(awayId) : undefined, B = homeId != null ? sch.get(homeId) : undefined
  const lineup = await projectLineups(db, g, e.season_id, [awayId, homeId].filter((x): x is number => x != null))
  const matches = WEIGHTS[g].map((w, i) => {
    const pa = awayId != null ? lineup.get(awayId)?.get(w) : undefined, pb = homeId != null ? lineup.get(homeId)?.get(w) : undefined
    return {
      id: `${id}-${w}`, weight_class: String(w), order_index: i, result_type: null, result_detail: null, winner_score: null, loser_score: null,
      fall_time_seconds: null, is_forfeit_win: false, is_double_forfeit: false, team1_points: null, team2_points: null,
      wrestler_a_id: pa?.id ?? null, wrestler_b_id: pb?.id ?? null, wrestler_a_name: pa?.name ?? null, wrestler_b_name: pb?.name ?? null,
      school_a_id: awayId != null ? String(awayId) : null, school_b_id: homeId != null ? String(homeId) : null,
      school_a_logo: A?.logo_url ?? null, school_b_logo: B?.logo_url ?? null, winner_id: null,
    }
  })
  const streamB = homeId != null ? shownStreams(await streamingLinkFor(db as never, g, homeId, e.season_id)).map(s => ({ label: s.label, url: s.url })) : []
  return {
    meet: {
      id, meet_date: e.date_start, meet_time: e.meet_time, gender: g, season_id: e.season_id,
      school_a: A?.display_name ?? 'TBD', school_b: B?.display_name ?? 'TBD', school_a_id: awayId, school_b_id: homeId,
      team1_score: null, team2_score: null, team1_school_id: awayId, team2_school_id: homeId,
      color_a: A?.header_background ?? null, color_b: B?.header_background ?? null, logo_a: A?.logo_url ?? null, logo_b: B?.logo_url ?? null,
      logo_dir_a: A?.logo_direction ?? null, logo_dir_b: B?.logo_direction ?? null, stream_b: streamB, stream_url: null, premier_label: null,
    },
    matches,
    group,
    scheduled: true,
  }
}

// each school's projected wrestler at each weight: the season's Track roster (confirmed, with a profile), at the roster
// weight (else last season's); two or more at a weight → the highest rating on file (newest season's), then last season's
// varsity first
export async function projectLineups(db: Db, g: 'M' | 'F', seasonId: number, schoolIds: number[]) {
  const out = new Map<number, Map<number, { id: string; name: string }>>()
  if (!schoolIds.length) return out
  const { data: rows } = await db.from(g === 'F' ? 'girls_season_rosters' : 'boys_season_rosters')
    .select('school_id, wrestler_id, weight, last_weight, varsity_last').eq('season_id', seasonId).eq('status', 'confirmed')
    .in('school_id', schoolIds).not('wrestler_id', 'is', null).limit(1000)
  const ids = [...new Set((rows ?? []).map(r => r.wrestler_id as string))]
  const rating = new Map<string, { season: string; v: number }>()
  const names = new Map<string, string>()
  if (ids.length) {
    const [{ data: hs }, { data: ws }] = await Promise.all([
      db.from('wrestler_hammer_scores').select('wrestler_id, season, hammer_score').in('wrestler_id', ids),
      db.from('wrestlers').select('id, first_name, last_name').in('id', ids),
    ])
    for (const h of hs ?? []) { const cur = rating.get(h.wrestler_id); if (!cur || h.season > cur.season) rating.set(h.wrestler_id, { season: h.season, v: Number(h.hammer_score) || 0 }) }
    for (const w of ws ?? []) names.set(w.id, `${w.first_name ?? ''} ${w.last_name ?? ''}`.trim())
  }
  const classes = new Set(WEIGHTS[g])
  const best = new Map<string, { id: string; r: number; v: boolean }>()
  for (const r of rows ?? []) {
    const w = r.weight ?? r.last_weight
    if (w == null || !classes.has(w)) continue
    const k = `${r.school_id}|${w}`, cand = { id: r.wrestler_id as string, r: rating.get(r.wrestler_id)?.v ?? -1, v: !!r.varsity_last }
    const cur = best.get(k)
    if (!cur || cand.r > cur.r || (cand.r === cur.r && cand.v && !cur.v)) best.set(k, cand)
  }
  for (const [k, c] of best) {
    const [sid, w] = k.split('|').map(Number)
    if (!out.has(sid)) out.set(sid, new Map())
    out.get(sid)!.set(w, { id: c.id, name: names.get(c.id) ?? '' })
  }
  return out
}

// banner text on the host's color: a school color that reads (4.5:1), else white or black (as the tournament banner)
function textOn(bg: string, candidates: (string | null | undefined)[]) {
  const lum = (hex: string) => {
    const c = hex.replace('#', ''); if (c.length !== 6) return 0
    const n = parseInt(c, 16); if (isNaN(n)) return 0
    const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4) })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const ratio = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
  let best = { c: '', r: 0 }
  for (const c of candidates) if (c && c.toLowerCase() !== bg.toLowerCase()) { const r = ratio(bg, c); if (r > best.r) best = { c, r } }
  if (best.r >= 4.5) return best.c
  return ratio(bg, '#FFFFFF') >= ratio(bg, '#000000') ? '#FFFFFF' : '#000000'
}

/** A card's address (Kyle 2026-12-02: the card's address is the dual's result address): a pushed scheduled dual's event id
 *  or a tri / quad pairing's matchup id, boys or girls. `result` is the wrestled dual (dual_meets / _girls id) once it's in:
 *  the pairing's own link, else the dual on that date between the two schools. null = not a card. */
export async function resolveCard(id: string): Promise<{ g: 'M' | 'F'; result: string | null } | null> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null
  const db = createSupabaseAdmin()
  for (const g of ['M', 'F'] as const) {
    const side = g === 'F' ? 'girls' : 'boys'
    const { data: m } = await db.from(`${side}_schedule_matchups`).select('event_id, school_a, school_b, dual_meet_id, status').eq('id', id).maybeSingle()
    const { data: e } = await db.from(`${side}_schedule_events`).select('kind, status, date_start, teams').eq('id', m ? m.event_id : id).maybeSingle()
    if (!e || e.status !== 'pushed' || (!m && e.kind !== 'dual') || (m && m.status === 'didnt_happen')) continue
    if (m?.dual_meet_id) return { g, result: m.dual_meet_id }
    const [a, b] = m ? [m.school_a, m.school_b] : (e.teams as number[])
    let result: string | null = null
    if (a != null && b != null) {
      const { data: dm } = await db.from(g === 'F' ? 'dual_meets_girls' : 'dual_meets').select('id, team1_school_id, team2_school_id')
        .eq('meet_date', e.date_start).or(`team1_school_id.eq.${a},team2_school_id.eq.${a}`)
      result = (dm ?? []).find(d => [d.team1_school_id, d.team2_school_id].includes(b))?.id ?? null
    }
    return { g, result }
  }
  return null
}
