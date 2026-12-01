// Merge two NJSIAA profiles that are one wrestler (Kyle 2026-11-30: college guys who match two NJSIAA profiles — Sam
// Kotch (Camden Catholic 2019 / Samuel Kotch, Cinnaminson 2020–22) and Joey / Joseph Manginelli (Dumont 2016–17 / 2019);
// "there needs to be a button that points that college profile to both njsiaa profiles which means we need to merge
// the two and add the college to it").
//
// What it moves from the dropped profile to the kept one: postseason entries (tournament_entries), the Playoff History
// rows (entrants, joins, the import's profile record), history finishes, college and world entries, name aliases.
// The postseason leaderboards and fastest-pin awards are rebuilt for the seasons involved (they hold wrestler ids).
// It stops — nothing changed — when the dropped profile has anything else (in-season bouts, duals, ratings, rosters,
// rankings, follows …): those need a merge by hand. Every column pointing at wrestlers is counted first
// (src/lib/historySplitMerge.ts profileRefs). The dropped profile and every moved row id are kept in
// history_split_review.backup (key 'merge:<kept>:<dropped>').
import type { SupabaseClient } from '@supabase/supabase-js'
import { profileRefs } from '@/lib/historySplitMerge'
import { logAdmin } from '@/lib/adminLog'
import { refreshTerminators } from '@/lib/terminators'

// table.column → moved by re-pointing
const MOVE: [string, string][] = [
  ['tournament_entries', 'wrestler_id'], ['playoff_history_entrants', 'wrestler_id'], ['playoff_history_joins', 'b_wrestler_id'],
  ['history_finishes', 'wrestler_id'], ['history_podiums', 'wrestler_id'],
  ['boys_college_entries', 'wrestler_id'], ['girls_college_entries', 'wrestler_id'], ['boys_world_entries', 'wrestler_id'],
  ['wrestler_name_aliases', 'wrestler_id'],
]
// merged by hand below: Playoff History's profile record (one row per wrestler); the fastest-pin awards (re-pointed, then
// rebuilt for the seasons involved)
const SPECIAL = new Set(['playoff_history_profiles.wrestler_id', 'postseason_terminators.wrestler_id'])

export type ProfileMergeResult = { ok: true; moved: Record<string, number>; seasons: number[]; preview?: { table: string; n: number }[] } | { ok: false; error: string; refs?: { table: string; n: number }[] }

export async function mergeNjProfiles(db: SupabaseClient, o: { keep: string; drop: string; name?: { first_name: string; last_name: string } | null; admin: string | null; dryRun?: boolean }): Promise<ProfileMergeResult> {
  if (o.keep === o.drop) return { ok: false, error: 'Pick two different profiles' }
  const [kw, dw] = await Promise.all([db.from('wrestlers').select('*').eq('id', o.keep).maybeSingle(), db.from('wrestlers').select('*').eq('id', o.drop).maybeSingle()])
  if (!kw.data || !dw.data) return { ok: false, error: 'One of the two profiles is gone. Reload.' }
  if (kw.data.gender !== dw.data.gender) return { ok: false, error: 'The two profiles are on different sides' }
  const ready = await db.from('history_split_review').select('key').limit(1)
  if (ready.error) return { ok: false, error: `The backup table isn't there: ${ready.error.message}` }

  const refs = await profileRefs(db, o.drop)
  const movable = new Set([...MOVE.map(([t, c]) => `${t}.${c}`), ...SPECIAL])
  const blocking = refs.filter(r => !movable.has(r.table))
  if (blocking.length) return { ok: false, error: `${dw.data.first_name} ${dw.data.last_name} has records this merge doesn't move: merge by hand.`, refs }

  // one postseason entry per tournament: both profiles in the same tournament means two people
  const ent = async (id: string) => (await db.from('tournament_entries').select('id, tournament_id, tournament:tournaments(season_id)').eq('wrestler_id', id)).data ?? []
  const [ke, de] = await Promise.all([ent(o.keep), ent(o.drop)])
  const shared = de.filter(d => ke.some(k => k.tournament_id === d.tournament_id))
  if (shared.length) return { ok: false, error: `Both profiles are entered in the same postseason tournament (${shared.length}): two different wrestlers.` }
  const seasons = [...new Set([...ke, ...de].map(e => (e.tournament as unknown as { season_id: number } | null)?.season_id).filter((s): s is number => !!s))]
  // the preview Kyle confirms before anything changes (CLAUDE.md "Deleting Data": counts first, then approval)
  if (o.dryRun) return { ok: true, moved: {}, seasons, preview: refs }

  // backup: the dropped profile and every row about to move
  const rows: Record<string, unknown[]> = {}
  for (const [t, c] of MOVE) { const r = await db.from(t).select('*').eq(c, o.drop); if (r.error) return { ok: false, error: `${t}: ${r.error.message}` }; rows[`${t}.${c}`] = r.data ?? [] }
  const php = await db.from('playoff_history_profiles').select('*').in('wrestler_id', [o.keep, o.drop])
  rows['playoff_history_profiles'] = php.data ?? []

  // aliases: the same name at the same school already on the kept profile → the dropped copy goes with the profile
  // (deleted only once the merge can no longer be undone)
  const keepAliases = new Set(((await db.from('wrestler_name_aliases').select('raw_name, school_id').eq('wrestler_id', o.keep)).data ?? []).map(a => `${a.raw_name}|${a.school_id}`))
  const aliasRows = rows['wrestler_name_aliases.wrestler_id'] as { id: number; raw_name: string; school_id: number }[]
  const dupAliases = aliasRows.filter(a => keepAliases.has(`${a.raw_name}|${a.school_id}`))
  rows['wrestler_name_aliases.wrestler_id'] = aliasRows.filter(a => !dupAliases.includes(a))
  const terms = ((await db.from('postseason_terminators').select('season_id, level, num').eq('wrestler_id', o.drop)).data ?? []) as { season_id: number; level: string; num: number }[]
  rows['postseason_terminators'] = terms

  // every step is recorded so a failure puts everything back (review 2026-11-30)
  const moved: Record<string, number> = {}
  const done: [string, string, (string | number)[]][] = []
  let termsMoved = false, phpChange: 'updated' | 'inserted' | null = null
  const pk = (php.data ?? []).find(r => r.wrestler_id === o.keep), pd = (php.data ?? []).find(r => r.wrestler_id === o.drop)
  const undo = async () => {
    for (const [t, c, ids] of done) await db.from(t).update({ [c]: o.drop }).in('id', ids)
    if (termsMoved) for (const t of terms) await db.from('postseason_terminators').update({ wrestler_id: o.drop }).eq('season_id', t.season_id).eq('level', t.level).eq('num', t.num).eq('wrestler_id', o.keep)
    if (phpChange === 'updated' && pk) await db.from('playoff_history_profiles').update({ first_season: pk.first_season, last_season: pk.last_season }).eq('wrestler_id', o.keep)
    if (phpChange === 'inserted') await db.from('playoff_history_profiles').delete().eq('wrestler_id', o.keep)
  }
  const fail = async (msg: string, refs?: { table: string; n: number }[]): Promise<ProfileMergeResult> => { await undo(); return { ok: false, error: `${msg}; everything was put back`, refs } }
  for (const [t, c] of MOVE) {
    const ids = (rows[`${t}.${c}`] as { id?: number | string }[]).map(r => r.id).filter((x): x is number | string => x != null)
    if (!ids.length) continue
    const u = await db.from(t).update({ [c]: o.keep }).in('id', ids).select('id')
    if (u.error) return fail(`${t}: ${u.error.message}`)
    done.push([t, c, ids]); moved[t] = u.data?.length ?? 0
  }
  if (terms.length) {
    const u = await db.from('postseason_terminators').update({ wrestler_id: o.keep }).eq('wrestler_id', o.drop)
    if (u.error) return fail(`postseason_terminators: ${u.error.message}`)
    termsMoved = true
  }

  // Playoff History's own record of the profile: one row per wrestler, the seasons covering both
  if (pd) {
    const r = pk
      ? await db.from('playoff_history_profiles').update({ first_season: Math.min(pk.first_season ?? Infinity, pd.first_season ?? Infinity), last_season: Math.max(pk.last_season ?? 0, pd.last_season ?? 0) }).eq('wrestler_id', o.keep)
      : await db.from('playoff_history_profiles').insert({ ...pd, wrestler_id: o.keep })
    if (r.error) return fail(`playoff_history_profiles: ${r.error.message}`)
    phpChange = pk ? 'updated' : 'inserted'
  }

  // the dropped profile goes (its playoff_history_profiles row and duplicate aliases with it); anything else still
  // pointing at it means stop
  const left = (await profileRefs(db, o.drop)).filter(r => r.table !== 'playoff_history_profiles.wrestler_id' && !(r.table === 'wrestler_name_aliases.wrestler_id' && r.n === dupAliases.length))
  if (left.length) return fail('Something still points at the dropped profile', left)
  // the duplicate aliases go just before the profile (put back if the delete fails)
  if (dupAliases.length) {
    const x = await db.from('wrestler_name_aliases').delete().in('id', dupAliases.map(a => a.id))
    if (x.error) return fail(`wrestler_name_aliases: ${x.error.message}`)
  }
  const d = await db.from('wrestlers').delete().eq('id', o.drop).select('id')
  if (d.error || !d.data?.length) {
    if (dupAliases.length) await db.from('wrestler_name_aliases').insert(dupAliases)
    return fail(`Delete stopped (${d.error?.message ?? 'nothing deleted'})`)
  }
  rows['wrestler_name_aliases.duplicates_removed'] = dupAliases
  if (o.name && (o.name.first_name !== kw.data.first_name || o.name.last_name !== kw.data.last_name)) {
    await db.from('wrestlers').update({ first_name: o.name.first_name, last_name: o.name.last_name }).eq('id', o.keep)
  }
  const keptName = o.name ? `${o.name.first_name} ${o.name.last_name}` : `${kw.data.first_name} ${kw.data.last_name}`
  await db.from('history_split_review').upsert({ key: `merge:${o.keep}:${o.drop}`, gender: kw.data.gender, decision: 'merge', kept_id: o.keep, dropped_id: o.drop, kept_name: keptName,
    backup: { dropped: dw.data, kept_before: { first_name: kw.data.first_name, last_name: kw.data.last_name }, rows }, decided_by: o.admin, decided_at: new Date().toISOString() })

  // rebuild what holds wrestler ids by season: postseason leaderboards and fastest-pin awards
  const g = kw.data.gender as 'M' | 'F'
  for (const s of seasons) await db.rpc('lb_ps_refresh', { p_gender: g, p_season: s })
  await refreshTerminators(db, g, seasons).catch(() => null)
  await logAdmin(db, { admin_email: o.admin, action: 'merge_profiles', entity_type: 'wrestler', entity_id: o.keep, details: { dropped: o.drop, kept_name: keptName, moved, seasons } })
  return { ok: true, moved, seasons }
}
