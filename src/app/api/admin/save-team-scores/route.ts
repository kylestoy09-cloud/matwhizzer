import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { createSupabaseServer } from '@/lib/supabase/server'
import { isAdminUser } from '@/lib/auth/isAdminUser'
import { teamScoreSchools } from '@/lib/tournamentIntake'

export const dynamic = 'force-dynamic'

function serviceClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
    process.env.SUPABASE_SERVICE_ROLE_KEY ?? '',
  )
}

export async function POST(req: NextRequest) {
  const supabase = await createSupabaseServer()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!(await isAdminUser(user.id))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const { tournament_id, scores } = await req.json()
  if (!tournament_id || !Array.isArray(scores) || !scores.length) {
    return NextResponse.json({ error: 'Missing tournament_id or scores' }, { status: 400 })
  }

  const client = serviceClient()

  await client.from('in_season_tournament_team_scores').delete().eq('tournament_id', tournament_id)

  // every screen that pastes standings sent these with no school at all, so nothing showed on the site (Kyle
  // 2026-12-13: "these are obvious matches"): each name is matched to the tournament's own teams here
  const { data: girl } = await client.from('in_season_tournaments_girls').select('id').eq('id', tournament_id).maybeSingle()
  const matched = await teamScoreSchools(girl ? 'F' : 'M', String(tournament_id), scores.map((s: { school_name: string; score: number; school_id: number | null }) => ({ school_id: s.school_id ?? null, school_name: String(s.school_name ?? ''), score: Number(s.score) })), client as never)
  const rows = scores.map((s: { place: number; school_name: string; score: number; school_id: number | null }, i: number) => ({
    tournament_id,
    place: s.place,
    school_name: s.school_name,
    school_id: matched[i].school_id,
    score: s.score,
  }))

  const { data, error } = await client
    .from('in_season_tournament_team_scores')
    .insert(rows)
    .select('id')

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({ inserted: data?.length ?? 0, unmatched: rows.filter((r: { school_id: number | null }) => r.school_id == null).length })
}
