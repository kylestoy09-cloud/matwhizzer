// The wrestlers a scorer can put at a weight while scoring a dual (live scoring + the match card's bout editor), for
// admins (/api/admin/wrestlers-at-weight) and coaches (/api/coach/wrestlers-at-weight, the two schools of their card).
// Kyle 2026-12-08: "when admins score a match, they need access to the entire roster" — every wrestler on the school's
// roster this season (src/lib/rolledRoster.ts) plus anyone who has wrestled a dual for the school this season, closest
// roster weight first; roster lines with no profile yet come as "r:<line id>" (new: true).
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { getWorkingSeason } from '@/lib/season-context'
import { seasonRosters } from '@/lib/rolledRoster'
import { stripNickname } from '@/lib/personName'

export type WeightOption = { id: string; first_name: string; last_name: string; weight: number | null; new: boolean }

export async function wrestlersAtWeight(g: 'M' | 'F', sid: number, wNum: number, db = createSupabaseAdmin()): Promise<WeightOption[]> {
  const season = await getWorkingSeason(g)
  const side = g === 'F' ? 'girls' : 'boys'

  // 1. the roster
  const ids = new Set<string>((await seasonRosters(g, season.id, [sid], db as never)).get(sid)?.wrestlers ?? [])
  // 2. anyone who wrestled a dual for the school this season
  const meetT = g === 'F' ? 'dual_meets_girls' : 'dual_meets'
  const boutT = g === 'F' ? 'dual_meet_matches_girls' : 'dual_meet_matches'
  const { data: meets } = await db.from(meetT).select('id').eq('season_id', season.id).or(`team1_school_id.eq.${sid},team2_school_id.eq.${sid}`)
  const meetIds = (meets ?? []).map(m => m.id as string)
  for (let i = 0; i < meetIds.length; i += 150) {
    const { data: bouts } = await db.from(boutT).select('wrestler_a_id, wrestler_b_id, school_a_id, school_b_id').in('dual_meet_id', meetIds.slice(i, i + 150))
    for (const b of bouts ?? []) {
      if (b.school_a_id === sid && b.wrestler_a_id) ids.add(b.wrestler_a_id)
      if (b.school_b_id === sid && b.wrestler_b_id) ids.add(b.wrestler_b_id)
    }
  }
  // …and every roster line of this season with a profile, whatever its review status
  const { data: linkedLines } = await db.from(`${side}_season_rosters`).select('wrestler_id').eq('season_id', season.id).eq('school_id', sid).not('wrestler_id', 'is', null)
  for (const l of linkedLines ?? []) ids.add(l.wrestler_id as string)
  // 3. this season's Track roster lines with no profile yet
  const { data: noProfile } = await db.from(`${side}_season_rosters`).select('id, name, weight').eq('season_id', season.id).eq('school_id', sid).is('wrestler_id', null).neq('status', 'removed')
  const fresh = (noProfile ?? []).filter(l => String(l.name ?? '').trim()).map(l => {
    const p = stripNickname(String(l.name)).split(/\s+/)   // the nickname off, as the profile it makes will have
    return { id: `r:${l.id}`, first_name: p[0], last_name: p.slice(1).join(' '), weight: l.weight ? Number(l.weight) : null, new: true }
  })
  if (!ids.size && !fresh.length) return []

  // each one's weight: this season's roster line, else last season's
  const list = [...ids]
  const weight = new Map<string, number>()
  const people: { id: string; first_name: string; last_name: string }[] = []
  for (let i = 0; i < list.length; i += 150) {
    const c = list.slice(i, i + 150)
    const [{ data: w }, { data: now }, { data: last }] = await Promise.all([
      db.from('wrestlers').select('id, first_name, last_name').in('id', c).eq('is_oos', false),
      db.from(`${side}_season_rosters`).select('wrestler_id, weight').eq('season_id', season.id).in('wrestler_id', c),
      db.from(`${side}_season_rosters`).select('wrestler_id, weight').eq('season_id', season.id - 1).in('wrestler_id', c),
    ])
    people.push(...(w ?? []))
    for (const r of last ?? []) if (r.weight) weight.set(r.wrestler_id, Number(r.weight))
    for (const r of now ?? []) if (r.weight) weight.set(r.wrestler_id, Number(r.weight))
  }
  const all = [...people.map(p => ({ ...p, weight: weight.get(p.id) ?? null, new: false })), ...fresh]
  const gap = (w: { weight: number | null }) => (w.weight && wNum ? Math.abs(w.weight - wNum) : 9999)
  all.sort((a, b) => gap(a) - gap(b) || a.last_name.localeCompare(b.last_name) || a.first_name.localeCompare(b.first_name))
  return all
}

