// Class rankings (Kyle 2026-12-06: "I wanna do this by section and state"): preseason lists by grade (Fr / So / Jr / Sr)
// for the State and each section, pound-for-pound (weight 0) and each weight, top 7. Pool: everyone rated this season
// with that grade (wrestlers.grade) at the weight (any weight for P4P), at a school in the section (any section for the
// State; a Non-Public school by its locale section, as Whiz Rank); off-board statuses left out. Order: Kyle's saved list,
// else WRR. A freshman row carries his best 2026 result (src/lib/freshmanStart.ts). Storage class_ranking_lists.
import type { SupabaseClient } from '@supabase/supabase-js'
import { getWorkingSeason } from '@/lib/season-context'
import { schoolSections, offBoards, whizLists, WHIZ_STATE, type Side } from '@/lib/whizRank'
import { qualifiedFreshmen } from '@/lib/freshmanStart'
import type { createSupabaseAdmin } from '@/lib/supabase/service'
import { shortMemo } from '@/lib/shortMemo'

export const CLASS_TOP = 7
export const GRADES = ['Fr', 'So', 'Jr', 'Sr'] as const
const POOL = 40   // shown below the line, to swap in

export type ClassRow = { wrestler_id: string; name: string; school: string | null; weight: string | null; wrr: number; wrr_rank: number; rank: number | null; best_2026?: string | null }

export async function classSaved(db: SupabaseClient, g: Side) {
  const season = await getWorkingSeason(g)
  const { data, error } = await db.from('class_ranking_lists').select('grade, scope, weight').eq('gender', g).eq('season_id', season.id)
  return { saved: (data ?? []).map(r => `${r.grade}|${r.scope}|${r.weight}`), tableMissing: !!error && /class_ranking_lists/.test(error.message), ...whizLists(g) }
}

export async function classBoard(db: SupabaseClient, g: Side, grade: string, scope: string, weight: number) {
  if (!(GRADES as readonly string[]).includes(grade)) throw new Error('grade must be Fr, So, Jr or Sr')
  const { sections, weights } = whizLists(g)
  if (!sections.includes(scope) || !weights.includes(weight)) throw new Error(`No ${grade} ${scope} ${weight} list`)
  const season = await getWorkingSeason(g)
  const sec = await shortMemo(`class-sec|${g}`, 120_000, () => schoolSections(db, g))
  const inScope = (school: number | null) => school != null && (scope === WHIZ_STATE ? sec.has(school) : sec.get(school) === scope)
  // this season's ratings, best first (read once and shared for 2 minutes), in scope at the weight
  const all = await shortMemo(`class-rated|${g}|${season.label}`, 120_000, async () => {
    const out: { wrestler_id: string; school_id: number | null; hammer_score: number; weight_class: string | null }[] = []
    for (let from = 0; ; from += 1000) {
      const { data, error } = await db.from('wrestler_hammer_scores').select('wrestler_id, school_id, hammer_score, weight_class').eq('season', season.label).eq('gender', g).order('hammer_score', { ascending: false }).order('wrestler_id').range(from, from + 999)
      if (error) throw new Error(`wrestler_hammer_scores: ${error.message}`)
      out.push(...(data ?? []))
      if (!data || data.length < 1000) break
    }
    return out
  })
  const rated = all.filter(r => inScope(r.school_id) && (!weight || r.weight_class === String(weight)))
  const { data: saved } = await db.from('class_ranking_lists').select('wrestler_ids').eq('gender', g).eq('season_id', season.id).eq('grade', grade).eq('scope', scope).eq('weight', weight).maybeSingle()
  const savedIds = (saved?.wrestler_ids as string[] | undefined) ?? []
  const people = new Map<string, { name: string; grade: string | null }>()
  const pool: typeof rated = []
  for (let i = 0; i < rated.length && pool.length < POOL + CLASS_TOP; i += 300) {
    const chunk = rated.slice(i, i + 300)
    const { data: ws } = await db.from('wrestlers').select('id, first_name, last_name, suffix, grade').in('id', chunk.map(r => r.wrestler_id))
    for (const w of ws ?? []) people.set(w.id as string, { name: [w.first_name, w.last_name, w.suffix].filter(Boolean).join(' '), grade: w.grade as string | null })
    for (const r of chunk) if (people.get(r.wrestler_id)?.grade === grade && pool.length < POOL + CLASS_TOP) pool.push(r)
  }
  // saved wrestlers outside the WRR cut still belong on the list
  const missing = savedIds.filter(id => !pool.some(p => p.wrestler_id === id))
  if (missing.length) {
    const { data } = await db.from('wrestler_hammer_scores').select('wrestler_id, school_id, hammer_score, weight_class').eq('season', season.label).eq('gender', g).in('wrestler_id', missing)
    const { data: ws } = await db.from('wrestlers').select('id, first_name, last_name, suffix, grade').in('id', missing)
    for (const w of ws ?? []) people.set(w.id as string, { name: [w.first_name, w.last_name, w.suffix].filter(Boolean).join(' '), grade: w.grade as string | null })
    pool.push(...(data ?? []))
  }
  const off = await offBoards(db, pool.map(p => p.wrestler_id), season.id)
  const list = pool.filter(p => !off.has(p.wrestler_id)).sort((a, b) => b.hammer_score - a.hammer_score)
  const wrrRank = new Map(list.map((p, i) => [p.wrestler_id, i + 1]))
  const pos = new Map(savedIds.map((id, i) => [id, i]))
  const ordered = [...list].sort((a, b) => (pos.get(a.wrestler_id) ?? 999) - (pos.get(b.wrestler_id) ?? 999) || b.hammer_score - a.hammer_score)
  const sIds = [...new Set(ordered.map(p => p.school_id).filter((x): x is number => x != null))]
  const { data: sch } = sIds.length ? await db.from('schools').select('id, display_name').in('id', sIds) : { data: [] }
  const nm = new Map((sch ?? []).map(s => [s.id as number, s.display_name as string]))
  const fr = grade === 'Fr' ? new Map((await shortMemo(`class-fr|${g}`, 120_000, () => qualifiedFreshmen(g, db as ReturnType<typeof createSupabaseAdmin>))).rows.filter(r => r.wrestler_id).map(r => [r.wrestler_id!, r.best_2026])) : null
  const rows: ClassRow[] = ordered.map((p, i) => ({
    wrestler_id: p.wrestler_id, name: people.get(p.wrestler_id)?.name ?? '—', school: p.school_id != null ? nm.get(p.school_id) ?? null : null, weight: p.weight_class,
    wrr: Number(p.hammer_score), wrr_rank: wrrRank.get(p.wrestler_id)!, rank: i < CLASS_TOP ? i + 1 : null, ...(fr ? { best_2026: fr.get(p.wrestler_id) ?? null } : {}),
  }))
  return { grade, scope, weight, rows, saved: savedIds.length > 0, source: savedIds.length ? 'saved' : 'WRR' }
}

export async function saveClassList(db: SupabaseClient, g: Side, grade: string, scope: string, weight: number, order: string[], who: string | null) {
  if (!(GRADES as readonly string[]).includes(grade)) throw new Error('grade must be Fr, So, Jr or Sr')
  const { sections, weights } = whizLists(g)
  if (!sections.includes(scope) || !weights.includes(weight)) throw new Error(`No ${grade} ${scope} ${weight} list`)
  const season = await getWorkingSeason(g)
  const ids = [...new Set(order.map(String))].slice(0, CLASS_TOP)
  const { error } = await db.from('class_ranking_lists').upsert({ gender: g, season_id: season.id, grade, scope, weight, wrestler_ids: ids, saved_by: who, saved_at: new Date().toISOString() }, { onConflict: 'gender,season_id,grade,scope,weight' })
  if (error) throw new Error(/class_ranking_lists/.test(error.message) ? 'Run docs/migrations/20261206_class_ranking_lists.sql first' : error.message)
  return { saved: ids.length }
}

/** Save every unsaved list of a grade in the order it shows (WRR) — Kyle 2026-12-06: "give me a submit all button".
 *  Lists already saved are left alone. */
export async function saveAllClass(db: SupabaseClient, g: Side, grade: string, who: string | null) {
  if (!(GRADES as readonly string[]).includes(grade)) throw new Error('grade must be Fr, So, Jr or Sr')
  const { sections, weights } = whizLists(g)
  const season = await getWorkingSeason(g)
  const { data: have } = await db.from('class_ranking_lists').select('scope, weight').eq('gender', g).eq('season_id', season.id).eq('grade', grade)
  const done = new Set((have ?? []).map(r => `${r.scope}|${r.weight}`))
  let saved = 0
  for (const sc of sections) for (const w of weights) {
    if (done.has(`${sc}|${w}`)) continue
    const b = await classBoard(db, g, grade, sc, w)
    await saveClassList(db, g, grade, sc, w, b.rows.slice(0, CLASS_TOP).map(r => r.wrestler_id), who)
    saved++
  }
  return { saved, already: done.size, total: sections.length * weights.length }
}
