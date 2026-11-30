// The name a history finish shows (Kyle 2026-11-29: "change jordon burroughs in the winslow trophy case and the post
// season history and champions by weight table - basically everywhere"). NJ Wrestling History prints some names wrong
// ("Jordon Burroughs", "Vnce Fitz"); once a finish is tied to a profile, every page shows the profile's name, so a
// merge or a name fix on the profile reaches the Trophy Case, the postseason history and the research tabs at once.
// history_finishes.name stays as printed (it's what school matching reads).
import type { SupabaseClient } from '@supabase/supabase-js'

export async function profileNames(db: SupabaseClient, ids: (string | null | undefined)[]): Promise<Map<string, string>> {
  const list = [...new Set(ids.filter((x): x is string => !!x))]
  const out = new Map<string, string>()
  for (let i = 0; i < list.length; i += 300) {
    const { data, error } = await db.from('wrestlers').select('id, first_name, last_name, suffix').in('id', list.slice(i, i + 300))
    if (error) throw new Error(error.message)
    // a profile with no real first name ("?", an initial) keeps the name as printed
    for (const w of data ?? []) if ((w.first_name ?? '').replace(/[^a-z]/gi, '').length >= 2) out.set(w.id, [w.first_name, w.last_name, w.suffix].filter(Boolean).join(' '))
  }
  return out
}
