import { notFound } from 'next/navigation'
import { programOfSide } from '@/lib/auth/coachAccess'
import { requireScorer } from '@/lib/auth/parentScorer'
import { cardSchools } from '@/lib/coachSchedule'
import { scheduledCard } from '@/lib/matchCardSchedule'
import { CoachScorer } from '@/components/coach/CoachScore'

export const dynamic = 'force-dynamic'

// parent live scoring → one match (Kyle 2026-12-11): the same scorer as the coach area, on a card the school wrestles in
export default async function Page({ params }: { params: Promise<{ school: string; side: string; card: string }> }) {
  const { school, side, card } = await params
  const program = programOfSide(side)!
  const id = Number(school)
  const s = await requireScorer(id, program)
  if (!s) notFound()
  const teams = await cardSchools(program, card)
  if (!teams?.includes(id)) notFound()
  const detail = await scheduledCard(program, card)
  if (!detail) notFound()
  const m = detail.meet
  return <CoachScorer schoolId={id} program={program} side={side} card={card} me={s.email ?? null} defaultMode={s.scoringMode}
    date={m.meet_date ?? null} awayId={m.school_a_id ?? null} homeId={m.school_b_id ?? null} awayName={m.school_a} homeName={m.school_b} parent={s.parent} />
}
