// A Track roster line with no profile yet, picked while an admin scores a dual by hand (Kyle 2026-12-08: "when admins
// score manually, they have access to entire track roster"). A bout is saved against a profile, so picking the line
// makes the kid's profile (name, grade from the roster) and links the line to it. Re-picking the same line, or a line
// linked in the meantime, returns the profile it already has. Server key only.
import type { SupabaseClient } from '@supabase/supabase-js'

import { stripNickname } from '@/lib/personName'

// "Charles (CJ) Palmisano" → Charles / Palmisano: the nickname is left off the profile name (code review 2026-12-08)
const split = (name: string) => { const p = stripNickname(name).split(/\s+/); return { first: p[0] ?? '', last: p.slice(1).join(' ') } }

export async function profileForRosterLine(db: SupabaseClient, g: 'M' | 'F', lineId: string): Promise<{ id: string } | { error: string }> {
  const T = g === 'F' ? 'girls_season_rosters' : 'boys_season_rosters'
  const { data: line, error } = await db.from(T).select('id, name, grade, school_id, wrestler_id').eq('id', lineId).maybeSingle()
  if (error) return { error: error.message }
  if (!line) return { error: 'No such roster line' }
  if (line.wrestler_id) return { id: line.wrestler_id as string }
  const { first, last } = split(String(line.name ?? ''))
  if (!first || !last) return { error: `Can't split the roster name "${line.name}"` }
  const { data: school } = await db.from('schools').select('is_nj').eq('id', line.school_id).maybeSingle()
  const grade = typeof line.grade === 'string' && line.grade ? line.grade : null
  const { data: w, error: wErr } = await db.from('wrestlers').insert({
    first_name: first, last_name: last, gender: g, is_stub: false, is_oos: school?.is_nj === false,
    ...(grade ? { grade, grade_confirmed_at: new Date().toISOString(), grade_confirmed_source: 'roster_upload' } : {}),
  }).select('id').single()
  if (wErr || !w) return { error: wErr?.message ?? 'Profile not created' }
  // link the line — only if it's still unlinked (two admins picking the same kid at once: the first link wins)
  const { data: linked } = await db.from(T).update({ wrestler_id: w.id }).eq('id', lineId).is('wrestler_id', null).select('id')
  if (linked?.length) return { id: w.id as string }
  const { data: again } = await db.from(T).select('wrestler_id').eq('id', lineId).maybeSingle()
  return again?.wrestler_id ? { id: again.wrestler_id as string } : { error: 'Roster line could not be linked' }
}
