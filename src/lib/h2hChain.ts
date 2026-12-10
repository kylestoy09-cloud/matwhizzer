// H2H connection chains (Kyle 2026-12-10: "string a modern guy to an old guy through common opponents in the data we
// have. obviously gets thin before 2013, but we still know that 1 beat 2 and 3 beat 4 … connect what we can").
//
// One graph per gender of every win on file, wrestler → wrestler:
//   NJSIAA postseason brackets (matches, 2012-13 on; seasons still hidden in the history work left out),
//   duals and in-season tournaments (2025-26 on),
//   NJ history finishes before the brackets (history_finishes: in each event and weight, 1st over 2nd, 3rd over 4th,
//     5th over 6th, 7th over 8th — the place bouts; ties left out),
//   college bouts where both wrestlers are matched to NJ profiles.
// Forfeits, byes and double forfeits are no contest and are left out. The graph is built once (buildChainGraph →
// Storage, bucket h2h-graph, private) and searched in memory: the shortest chain of wins from one to the other, each
// way, and the shortest chain of bouts either way (wins or losses). Read only on the data tables.
import { gzipSync, gunzipSync } from 'node:zlib'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getHistorySeasons } from '@/lib/seasons-server'
import { cleanEventName } from '@/lib/h2hResume'

export type ChainGraph = { built: string; g: 'M' | 'F'; ids: string[]; ev: string[]; res: string[]; e: number[] }   // e: [winner, loser, season, ev, res] × n
export type ChainLink = { winner: string; loser: string; season: number; event: string; result: string }
export type Chain = { kind: 'win' | 'bout'; from: string; to: string; links: ChainLink[] }
export type ChainAnswer = { aOverB: Chain | null; bOverA: Chain | null; anyLink: Chain | null; names: Record<string, { name: string; school: string | null }>; built: string; edges: number }

const BUCKET = 'h2h-graph'
const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null)
const NO_CONTEST = /forf|^ff$|bye|dff|double/i
const clock = (s: number | null | undefined) => (s != null && s > 0 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '')
function resultText(type: string | null | undefined, ws: number | null | undefined, ls: number | null | undefined, fall: number | null | undefined): string {
  const t = (type ?? '').trim()
  const score = ws != null && ls != null ? ` ${ws}-${ls}` : ''
  if (/fall|pin/i.test(t)) return `Fall${fall ? ' ' + clock(fall) : ''}`
  if (/^tf|tech/i.test(t)) return `TF${score}`
  if (/^md|major/i.test(t)) return `MD${score}`
  if (/inj|default/i.test(t)) return 'Inj. default'
  if (/^dq|disq/i.test(t)) return 'DQ'
  if (/sv|tb|ot|ut/i.test(t)) return `${t.toUpperCase()}${score}`
  return t ? `Dec${score}` : (score ? `Dec${score}` : 'Win')
}

async function pages<T>(q: (from: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = []
  for (let f = 0; ; f += 1000) {
    const { data, error } = await q(f)
    if (error) throw new Error(error.message)
    const rows = (data ?? []) as T[]
    out.push(...rows)
    if (rows.length < 1000) break
  }
  return out
}

/** every win on file for a gender, as a compact graph */
export async function buildChainGraph(db: SupabaseClient, g: 'M' | 'F'): Promise<ChainGraph> {
  const girls = g === 'F'
  const hidden = new Set((await getHistorySeasons(g)).filter(h => !h.public).map(h => h.id))
  const idIx = new Map<string, number>(), evIx = new Map<string, number>(), resIx = new Map<string, number>()
  const ids: string[] = [], ev: string[] = [], res: string[] = [], e: number[] = []
  const ix = <K,>(m: Map<K, number>, arr: K[], k: K) => { let i = m.get(k); if (i == null) { i = arr.length; arr.push(k); m.set(k, i) } return i }
  const add = (w: string | null | undefined, l: string | null | undefined, season: number, event: string, result: string) => {
    if (!w || !l || w === l || !Number.isFinite(season)) return
    e.push(ix(idIx, ids, w), ix(idIx, ids, l), season, ix(evIx, ev, event), ix(resIx, res, result))
  }

  // NJSIAA postseason brackets: entries → wrestlers, tournaments → season and name
  type T = { id: number; name: string; season_id: number; gender: string }
  const tours = await pages<T>(f => db.from('tournaments').select('id, name, season_id, gender').eq('gender', g).order('id').range(f, f + 999))
  const tourOf = new Map(tours.filter(t => !hidden.has(t.season_id)).map(t => [t.id, t]))
  const tIds = [...tourOf.keys()]
  const entryWrestler = new Map<string, string>()
  for (let i = 0; i < tIds.length; i += 100) {
    const rows = await pages<{ id: string; wrestler_id: string | null }>(f => db.from('tournament_entries').select('id, wrestler_id').in('tournament_id', tIds.slice(i, i + 100)).order('id').range(f, f + 999))
    for (const r of rows) if (r.wrestler_id) entryWrestler.set(r.id, r.wrestler_id)
  }
  for (let i = 0; i < tIds.length; i += 50) {
    const rows = await pages<{ tournament_id: number; winner_entry_id: string | null; loser_entry_id: string | null; win_type: string | null; winner_score: number | null; loser_score: number | null; fall_time_seconds: number | null; forfeit_opponent: unknown }>(f =>
      db.from('matches').select('tournament_id, winner_entry_id, loser_entry_id, win_type, winner_score, loser_score, fall_time_seconds, forfeit_opponent').in('tournament_id', tIds.slice(i, i + 50)).order('id').range(f, f + 999))
    for (const m of rows) {
      if (!m.winner_entry_id || !m.loser_entry_id || NO_CONTEST.test(m.win_type ?? '') || m.forfeit_opponent) continue
      const t = tourOf.get(m.tournament_id)!
      add(entryWrestler.get(m.winner_entry_id), entryWrestler.get(m.loser_entry_id), t.season_id, cleanEventName(t.name), resultText(m.win_type, m.winner_score, m.loser_score, m.fall_time_seconds))
    }
  }

  // duals
  type D = { wrestler_a_id: string | null; wrestler_b_id: string | null; winner_id: string | null; result_type: string | null; winner_score: number | null; loser_score: number | null; fall_time_seconds: number | null; is_double_forfeit: boolean; is_forfeit_win: boolean | null; meet: { season_id: number; meet_date: string | null } | null }
  const duals = await pages<D>(f => {
    const q = db.from(girls ? 'dual_meet_matches_girls' : 'dual_meet_matches').select(`wrestler_a_id, wrestler_b_id, winner_id, result_type, winner_score, loser_score, fall_time_seconds, is_double_forfeit, is_forfeit_win, meet:${girls ? 'dual_meets_girls' : 'dual_meets'}!inner(season_id, meet_date${girls ? '' : ', gender'})`)
    return (girls ? q : q.eq('meet.gender', g)).order('id').range(f, f + 999)
  })
  for (const m of duals) {
    const meet = one(m.meet)
    if (!meet || m.is_double_forfeit || m.is_forfeit_win || NO_CONTEST.test(m.result_type ?? '') || !m.winner_id || hidden.has(meet.season_id)) continue
    const l = m.winner_id === m.wrestler_a_id ? m.wrestler_b_id : m.wrestler_a_id
    add(m.winner_id, l, meet.season_id, 'Dual meet', resultText(m.result_type, m.winner_score, m.loser_score, m.fall_time_seconds))
  }

  // in-season tournaments ("2025-26" → 2026)
  type B = { winner: number | null; wrestler1_id: string | null; wrestler2_id: string | null; result_type: string | null; winner_score: number | null; loser_score: number | null; fall_time_seconds: number | null; event: { name: string; season: string | null } | null }
  const bouts = await pages<B>(f => db.from(girls ? 'tournament_bouts_girls' : 'tournament_bouts')
    .select(`winner, wrestler1_id, wrestler2_id, result_type, winner_score, loser_score, fall_time_seconds, event:${girls ? 'in_season_tournaments_girls' : 'in_season_tournaments'}(name, season)`).order('id').range(f, f + 999))
  for (const b of bouts) {
    const evt = one(b.event)
    const sid = evt?.season ? parseInt(evt.season.split('-')[0], 10) + 1 : NaN
    if (!evt || (b.winner !== 1 && b.winner !== 2) || NO_CONTEST.test(b.result_type ?? '') || hidden.has(sid)) continue
    const [w, l] = b.winner === 1 ? [b.wrestler1_id, b.wrestler2_id] : [b.wrestler2_id, b.wrestler1_id]
    add(w, l, sid, evt.name, resultText(b.result_type, b.winner_score, b.loser_score, b.fall_time_seconds))
  }

  // NJ history finishes: the place bouts (1 over 2, 3 over 4, …) in each event and weight
  type H = { year: number; level: string; region: number | null; region_name: string | null; weight: string | null; place: number; tie: unknown; wrestler_id: string | null }
  const hist = await pages<H>(f => db.from('history_finishes').select('year, level, region, region_name, weight, place, tie, wrestler_id').eq('gender', g).order('id').range(f, f + 999))
  const slot = new Map<string, Map<number, string>>()
  for (const h of hist) {
    if (!h.wrestler_id || h.tie || !h.weight || !h.place) continue
    const k = `${h.year}|${h.level}|${h.region ?? ''}|${h.region_name ?? ''}|${h.weight}`
    const m = slot.get(k) ?? (slot.set(k, new Map()), slot.get(k)!)
    if (m.has(h.place)) m.set(h.place, '')   // two at one place: a tie or a data question; no bout from it
    else m.set(h.place, h.wrestler_id)
  }
  for (const [k, m] of slot) {
    const [year, level, region, regionName] = k.split('|')
    const name = level === 'state' ? 'State' : level === 'region' ? (regionName || `Region ${region}`) : level === 'district' ? `District ${region}` : level
    for (const p of [1, 3, 5, 7]) {
      const w = m.get(p), l = m.get(p + 1)
      if (w && l) add(w, l, Number(year), `${name} (${p === 1 ? 'final' : `${p}th-place bout`.replace('3th', '3rd')})`, p === 1 ? '1st over 2nd' : `${p === 3 ? '3rd' : p + 'th'} over ${p + 1}th`)
    }
  }

  // college: bouts between two NJ wrestlers matched to profiles
  const T = girls ? { entries: 'girls_college_entries', bouts: 'girls_college_bouts', events: 'girls_college_events' } : { entries: 'boys_college_entries', bouts: 'boys_college_bouts', events: 'boys_college_events' }
  try {
    const ce = await pages<{ id: number; wrestler_id: string }>(f => db.from(T.entries).select('id, wrestler_id').in('match_status', ['auto', 'confirmed']).not('wrestler_id', 'is', null).order('id').range(f, f + 999))
    const cw = new Map(ce.map(x => [x.id, x.wrestler_id])), cIds = [...cw.keys()]
    const evs = await pages<{ id: number; year: number; name: string | null }>(f => db.from(T.events).select('*').order('id').range(f, f + 999))
    const evOf = new Map(evs.map(x => [x.id, x]))
    for (let i = 0; i < cIds.length; i += 150) {
      const rows = await pages<{ event_id: number; winner_entry_id: number | null; loser_entry_id: number | null; result_raw: string | null; result_type: string | null; fall_secs: number | null }>(f =>
        db.from(T.bouts).select('event_id, winner_entry_id, loser_entry_id, result_raw, result_type, fall_secs').in('winner_entry_id', cIds.slice(i, i + 150)).order('id').range(f, f + 999))
      for (const b of rows) {
        const w = cw.get(b.winner_entry_id!), l = b.loser_entry_id != null ? cw.get(b.loser_entry_id) : undefined
        if (!w || !l || NO_CONTEST.test(b.result_type ?? '')) continue
        const x = evOf.get(b.event_id)
        add(w, l, Number(x?.year ?? NaN), `${x?.name ?? 'NCAA Championships'} (college)`, b.result_raw?.trim() || resultText(b.result_type, null, null, b.fall_secs))
      }
    }
  } catch { /* no college tables for this side */ }

  return { built: new Date().toISOString(), g, ids, ev, res, e }
}

export async function saveChainGraph(db: SupabaseClient, graph: ChainGraph) {
  const { data: buckets } = await db.storage.listBuckets()
  if (!buckets?.some(b => b.name === BUCKET)) {
    const { error } = await db.storage.createBucket(BUCKET, { public: false })
    if (error) throw new Error(`bucket: ${error.message}`)
  }
  const body = gzipSync(Buffer.from(JSON.stringify(graph)))
  const { error } = await db.storage.from(BUCKET).upload(`${graph.g}.json.gz`, body, { upsert: true, contentType: 'application/gzip' })
  if (error) throw new Error(`upload: ${error.message}`)
  memo.delete(graph.g)
  return body.length
}

type Loaded = { graph: ChainGraph; out: Map<number, number[]>; inn: Map<number, number[]>; at: number }
const memo = new Map<'M' | 'F', Promise<Loaded>>()
async function load(db: SupabaseClient, g: 'M' | 'F'): Promise<Loaded> {
  const hit = memo.get(g)
  if (hit) { const l = await hit.catch(() => null); if (l && Date.now() - l.at < 3600_000) return l; memo.delete(g) }
  const p = (async () => {
    const { data, error } = await db.storage.from(BUCKET).download(`${g}.json.gz`)
    if (error || !data) throw new Error('The connection graph has not been built yet')
    const graph = JSON.parse(gunzipSync(Buffer.from(await data.arrayBuffer())).toString()) as ChainGraph
    const out = new Map<number, number[]>(), inn = new Map<number, number[]>()
    // newest links first, so the chain found prefers recent bouts among equally short ones
    const order = Array.from({ length: graph.e.length / 5 }, (_, i) => i).sort((x, y) => graph.e[y * 5 + 2] - graph.e[x * 5 + 2])
    for (const i of order) {
      const w = graph.e[i * 5], l = graph.e[i * 5 + 1]
      ;(out.get(w) ?? (out.set(w, []), out.get(w)!)).push(i)
      ;(inn.get(l) ?? (inn.set(l, []), inn.get(l)!)).push(i)
    }
    return { graph, out, inn, at: Date.now() }
  })()
  memo.set(g, p)
  return p
}

/** the shortest path from a to b: wins only (each link's winner is the one before), or any bout either way */
function bfs(L: Loaded, a: number, b: number, kind: 'win' | 'bout', maxDepth = 10): number[] | null {
  if (a === b) return []
  const prev = new Map<number, [number, number]>([[a, [-1, -1]]])   // node → [previous node, edge]
  let frontier = [a]
  for (let d = 0; d < maxDepth && frontier.length; d++) {
    const next: number[] = []
    for (const n of frontier) {
      const steps: [number, number][] = (L.out.get(n) ?? []).map(i => [L.graph.e[i * 5 + 1], i])
      if (kind === 'bout') for (const i of L.inn.get(n) ?? []) steps.push([L.graph.e[i * 5], i])
      for (const [m, i] of steps) {
        if (prev.has(m)) continue
        prev.set(m, [n, i])
        if (m === b) {
          const path: number[] = []
          for (let x = b; x !== a; x = prev.get(x)![0]) path.unshift(prev.get(x)![1])
          return path
        }
        next.push(m)
      }
    }
    frontier = next
  }
  return null
}

export async function findChains(db: SupabaseClient, g: 'M' | 'F', a: string, b: string): Promise<ChainAnswer> {
  const L = await load(db, g)
  const ia = L.graph.ids.indexOf(a), ib = L.graph.ids.indexOf(b)
  const link = (i: number): ChainLink => ({ winner: L.graph.ids[L.graph.e[i * 5]], loser: L.graph.ids[L.graph.e[i * 5 + 1]], season: L.graph.e[i * 5 + 2], event: L.graph.ev[L.graph.e[i * 5 + 3]], result: L.graph.res[L.graph.e[i * 5 + 4]] })
  const chain = (path: number[] | null, kind: 'win' | 'bout', from: string, to: string): Chain | null => (path && path.length ? { kind, from, to, links: path.map(link) } : null)
  let aOverB: Chain | null = null, bOverA: Chain | null = null, anyLink: Chain | null = null
  if (ia >= 0 && ib >= 0) {
    aOverB = chain(bfs(L, ia, ib, 'win'), 'win', a, b)
    bOverA = chain(bfs(L, ib, ia, 'win'), 'win', b, a)
    // always: the shortest link through any bouts, wins or losses (Kyle 2026-12-10: "just want to see the connections if any")
    anyLink = chain(bfs(L, ia, ib, 'bout', 14), 'bout', a, b)
  }
  const people = new Set([a, b, ...[aOverB, bOverA, anyLink].flatMap(c => c?.links.flatMap(l => [l.winner, l.loser]) ?? [])])
  const { data: ws, error } = await db.from('wrestlers').select('id, first_name, last_name, suffix').in('id', [...people])
  if (error) throw new Error(`wrestlers: ${error.message}`)
  const names: ChainAnswer['names'] = {}
  for (const w of ws ?? []) names[w.id as string] = { name: [w.first_name, w.last_name, w.suffix].filter(Boolean).join(' '), school: null }
  return { aOverB, bOverA, anyLink, names, built: L.graph.built, edges: L.graph.e.length / 5 }
}
