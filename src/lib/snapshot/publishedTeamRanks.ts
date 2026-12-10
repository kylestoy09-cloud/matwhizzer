// The Snap Shot's Top 25 Teams (Kyle 2026-12-08: "Top 25 Teams shows rankings not available — we have rankings"): the
// Whiz Rank team lists of the newest week published on or before the report day (team_ranking_lists +
// individual_ranking_weeks — what the public rankings show), in the shape the Snap Shot already reads (it used the old
// ranking_published table, which never got the 2026-27 rankings). Keys: state:, section:<name>, group:<list name>.
import type { SupabaseClient } from '@supabase/supabase-js'
import { WHIZ_SECTIONS } from '@/lib/whizRank'

export type PublishedRank = { scope: string; scope_id: string | null; published_at: string; results: { rank: number; school_id: number; label: string; score: number | null }[] }

export async function publishedTeamRanks(db: SupabaseClient, g: 'M' | 'F', seasonId: number, date: string): Promise<PublishedRank[]> {
  const { data: wk, error } = await db.from('individual_ranking_weeks').select('id, published_at').eq('gender', g).eq('season_id', seasonId)
    .not('published_at', 'is', null).lte('published_at', `${date}T23:59:59.999Z`).order('published_at', { ascending: false }).limit(1).maybeSingle()
  if (error) throw new Error(`ranking weeks: ${error.message}`)
  if (!wk) return []
  const { data: lists, error: e2 } = await db.from('team_ranking_lists').select('list, school_ids, team_wrr').eq('gender', g).eq('season_id', seasonId).eq('week_id', wk.id)
  if (e2) throw new Error(`team ranking lists: ${e2.message}`)
  const ids = [...new Set((lists ?? []).flatMap(l => ((l.school_ids ?? []) as number[]).slice(0, 25)))]
  const names = new Map<number, string>()
  for (let i = 0; i < ids.length; i += 300) {
    const { data } = await db.from('schools').select('id, display_name').in('id', ids.slice(i, i + 300))
    for (const s of data ?? []) names.set(s.id as number, s.display_name as string)
  }
  return (lists ?? []).map(l => {
    const list = l.list as string
    const [scope, scope_id] = list === 'State' ? ['state', null] : WHIZ_SECTIONS[g].includes(list) ? ['section', list] : ['group', list]
    const wrr = (l.team_wrr ?? {}) as Record<string, number>
    return {
      scope, scope_id, published_at: wk.published_at as string,
      results: ((l.school_ids ?? []) as number[]).slice(0, 25).map((id, i) => ({ rank: i + 1, school_id: id, label: names.get(id) ?? '', score: wrr[String(id)] ?? null })),
    }
  })
}
