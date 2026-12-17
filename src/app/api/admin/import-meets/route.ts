// ─────────────────────────────────────────────────────────────────────────────
// import-meets/route.ts
// Server action for Stage 5: write imported BOYS dual meets to the database.
//
// Boys weight classes: 106, 113, 120, 126, 132, 138, 144, 150, 157, 165, 175, 190, 215, 285
//
// Steps:
//   1. Collect all isNew wrestlers across all non-skipped meets
//   2. Check which already exist in wrestlers table; INSERT only truly new ones
//   3. For each non-skipped meet: INSERT dual_meets row, then INSERT all
//      dual_meet_matches rows in one batch
// ─────────────────────────────────────────────────────────────────────────────

import { NextRequest, NextResponse } from 'next/server'
import type { GradeChoice } from '@/lib/rosterGradeSuggest'
import { createClient } from '@supabase/supabase-js'
import { createSupabaseServer } from '@/lib/supabase/server'
import { importBoysMeets } from '@/lib/importBoysMeets'
import { type SchoolOverride, type WrestlerOverride } from '@/app/admin/[side]/import/types'

export const dynamic = 'force-dynamic'

// Only a draft ID is sent — meets/resolutions are derived server-side from the saved draft.
// This keeps the request body tiny regardless of batch size (fixes HTTP 413 on large imports).
type ImportRequest = {
  draftId: string
  skipped: number[]
  // meets that don't add up to their final score, marked "import anyway" in the review (src/lib/dualMeetCheck.ts)
  acceptScoreOff?: number[]
  seasonId: number
}

const GENDER = 'M' as const

// ── Route handler ──────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  // Auth
  const userSupabase = await createSupabaseServer()
  const { data: { user } } = await userSupabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { data: appUser } = await userSupabase.from('app_users').select('role').eq('id', user.id).single()
  if (!appUser || appUser.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const body: ImportRequest = await req.json().catch(() => null)
  if (!body?.draftId) return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })

  const { draftId, skipped, seasonId } = body

  // Service-role client — required for INSERT and draft fetch
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL  ?? '',
    process.env.SUPABASE_SERVICE_ROLE_KEY ?? '',
  )

  const { data: seasonRow } = Number.isInteger(seasonId)
    ? await supabase.from('seasons').select('id').eq('id', seasonId).maybeSingle()
    : { data: null }
  if (!seasonRow) return NextResponse.json({ error: `Unknown season: ${seasonId}` }, { status: 400 })
  // never into a finished season (Kyle 2026-12-08: girls Dec 7 duals landed in archived 2025-26)
  const { data: stageRow } = await supabase.from('season_gender_state').select('stage').eq('season_id', seasonId).eq('gender', GENDER).maybeSingle()
  if (stageRow?.stage === 'archived') return NextResponse.json({ error: 'That season is archived — pick the current season' }, { status: 400 })

  // ── Fetch draft ───────────────────────────────────────────────────────────────
  const { data: draft, error: draftErr } = await supabase
    .from('dual_import_drafts')
    .select('raw_text, school_overrides, wrestler_overrides, grade_choices, gender')
    .eq('id', draftId)
    .eq('user_id', user.id)
    .single()

  if (draftErr || !draft) {
    return NextResponse.json({ error: 'Draft not found or access denied' }, { status: 404 })
  }

  if (draft.gender === 'F') {
    return NextResponse.json({ error: 'Use /api/admin/import-meets-girls for girls drafts' }, { status: 400 })
  }

  const schoolOverrides:   Record<string, SchoolOverride>   = (draft.school_overrides   as Record<string, SchoolOverride>)   ?? {}
  const wrestlerOverrides: Record<string, WrestlerOverride> = (draft.wrestler_overrides as Record<string, WrestlerOverride>) ?? {}

  // the import itself: src/lib/importBoysMeets.ts (shared with the emailed-result auto import)
  const r = await importBoysMeets(supabase, {
    rawText: draft.raw_text as string, schoolOverrides, wrestlerOverrides,
    gradeChoices: (draft.grade_choices as Record<string, GradeChoice> | null) ?? {},
    skipped: skipped ?? [], acceptScoreOff: body.acceptScoreOff, seasonId, adminEmail: user.email ?? null,
  })
  return NextResponse.json(r.body, { status: r.status })
}
