import { DEFAULT_SCORE_MODE } from '@/lib/scoreModes'
import { notFound } from 'next/navigation'
import { getCoach, programOfSide } from '@/lib/auth/coachAccess'
import { cardSchools } from '@/lib/coachSchedule'
import { scheduledCard } from '@/lib/matchCardSchedule'
import { CoachScorer } from '@/components/coach/CoachScore'

export const dynamic = 'force-dynamic'

// Coach area → Score → one match: the match card's live scorer (Kyle 2026-12-11). The layout already checked the coach;
// here the card must be one their school wrestles in.
export default async function Page({ params }: { params: Promise<{ school: string; side: string; card: string }> }) {
  const { school, side, card } = await params
  const program = programOfSide(side)!
  const id = Number(school)
  const teams = await cardSchools(program, card)
  if (!teams?.includes(id)) notFound()
  const detail = await scheduledCard(program, card)
  if (!detail) notFound()
  const c = await getCoach()
  const m = detail.meet
  return <CoachScorer schoolId={id} program={program} side={side} card={card} me={c?.email ?? null} defaultMode={c?.scoringMode ?? DEFAULT_SCORE_MODE}
    date={m.meet_date ?? null} awayId={m.school_a_id ?? null} homeId={m.school_b_id ?? null} awayName={m.school_a} homeName={m.school_b} />
}
