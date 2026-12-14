import { DEFAULT_SCORE_MODE } from '@/lib/scoreModes'
import { getCoach, programOfSide } from '@/lib/auth/coachAccess'
import { CoachSettings } from '@/components/coach/CoachSettings'

export const dynamic = 'force-dynamic'

// Coach area → Settings (Kyle 2026-12-11). The layout already checked the coach.
export default async function Page({ params }: { params: Promise<{ school: string; side: string }> }) {
  const { school, side } = await params
  const c = await getCoach()
  return <CoachSettings schoolId={Number(school)} program={programOfSide(side)!} email={c?.email ?? null} scoringMode={c?.scoringMode ?? DEFAULT_SCORE_MODE} />
}
