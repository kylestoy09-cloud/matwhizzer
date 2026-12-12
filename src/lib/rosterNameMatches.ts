// Name Matches (Kyle 2026-12-11: the roster girls held back when every roster girl got a profile — "that should be a tab
// on the roster grade import tool"). Confirmed roster lines this season still without a profile, each with the profiles
// that share the name (their last school, grade, last season seen, and whether they're already on a roster this season).
// Same girl → the line is linked to that profile; New profile → one is made from the line (src/lib/rosterProfile.ts).
import type { SupabaseClient } from '@supabase/supabase-js'
import { stripNickname } from '@/lib/personName'
import { profileForRosterLine } from '@/lib/rosterProfile'

type Side = 'M' | 'F'
const T = (g: Side) => (g === 'F' ? 'girls_season_rosters' : 'boys_season_rosters')
const BOUTS = (g: Side) => (g === 'F' ? 'dual_meet_matches_girls' : 'dual_meet_matches')
const split = (n: string) => { const p = stripNickname(n).split(/\s+/); return { first: p[0] ?? '', last: p.slice(1).join(' ') } }

export type Candidate = { id: string; name: string; grade: string | null; school: string | null; season: number | null; rosterNow: string | null }
export type NameMatchRow = { line: string; name: string; school: string; schoolId: number; weight: string | null; grade: string | null; candidates: Candidate[] }

export async function listNameMatches(db: SupabaseClient, g: Side, seasonId: number): Promise<NameMatchRow[]> {
  const lines: { id: string; name: string; school_id: number; weight: string | null; grade: string | null }[] = []
  for (let f = 0; ; f += 1000) {
    const { data, error } = await db.from(T(g)).select('id, name, school_id, weight, grade').eq('season_id', seasonId).eq('status', 'confirmed').is('wrestler_id', null).order('name').range(f, f + 999)
    if (error) throw new Error(error.message)
    lines.push(...(data ?? []))
    if ((data ?? []).length < 1000) break
  }
  const schoolName = new Map<number, string>()
  const nameOf = async (ids: number[]) => {
    const need = [...new Set(ids)].filter(i => !schoolName.has(i))
    if (need.length) { const { data } = await db.from('schools').select('id, display_name').in('id', need); for (const s of data ?? []) schoolName.set(s.id as number, s.display_name as string) }
  }
  await nameOf(lines.map(l => l.school_id))
  const out: NameMatchRow[] = []
  for (const l of lines.slice(0, 400)) {
    const { first, last } = split(String(l.name ?? ''))
    const { data: ws } = first && last ? await db.from('wrestlers').select('id, first_name, last_name, suffix, grade').eq('gender', g).ilike('first_name', first).ilike('last_name', last).limit(5) : { data: [] }
    const candidates: Candidate[] = []
    for (const w of ws ?? []) {
      const [{ data: past }, { data: b }] = await Promise.all([
        db.from(T(g)).select('school_id, season_id').eq('wrestler_id', w.id).order('season_id', { ascending: false }).limit(1),
        db.from(BOUTS(g)).select('school_a_id, school_b_id, wrestler_a_id').or(`wrestler_a_id.eq.${w.id},wrestler_b_id.eq.${w.id}`).limit(1),
      ])
      const sch = past?.[0]?.school_id ?? (b?.[0] ? (b[0].wrestler_a_id === w.id ? b[0].school_a_id : b[0].school_b_id) : null)
      const season = (past?.[0]?.season_id ?? null) as number | null
      const now = past?.[0]?.season_id === seasonId ? past[0].school_id as number : null
      await nameOf([sch, now].filter((x): x is number => x != null))
      candidates.push({ id: w.id as string, name: [w.first_name, w.last_name, w.suffix].filter(Boolean).join(' '), grade: (w.grade as string | null) ?? null,
        school: sch != null ? schoolName.get(sch) ?? `#${sch}` : null, season, rosterNow: now != null ? schoolName.get(now) ?? `#${now}` : null })
    }
    out.push({ line: l.id, name: l.name, school: schoolName.get(l.school_id) ?? `#${l.school_id}`, schoolId: l.school_id, weight: l.weight, grade: l.grade, candidates })
  }
  return out
}

/** Same girl: link the line to the profile (only while the line is still unlinked) */
export async function linkLine(db: SupabaseClient, g: Side, line: string, wrestlerId: string) {
  const { data: w } = await db.from('wrestlers').select('id, gender').eq('id', wrestlerId).maybeSingle()
  if (!w || w.gender !== g) return { error: 'No such profile on this side' }
  const { data, error } = await db.from(T(g)).update({ wrestler_id: wrestlerId, match: 'wrestler' }).eq('id', line).is('wrestler_id', null).select('id')
  if (error) return { error: error.message }
  return data?.length ? { ok: true } : { error: 'That line is already linked' }
}

export const newProfileForLine = (db: SupabaseClient, g: Side, line: string) => profileForRosterLine(db, g, line)
