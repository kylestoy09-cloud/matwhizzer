import { programOfSide } from '@/lib/auth/coachAccess'
import { CoachStats } from '@/components/coach/CoachStats'

export const dynamic = 'force-dynamic'

// Coach area → Stats (Kyle 2026-12-11). The layout already checked the coach.
export default async function Page({ params }: { params: Promise<{ school: string; side: string }> }) {
  const { school, side } = await params
  return <CoachStats schoolId={Number(school)} program={programOfSide(side)!} />
}
