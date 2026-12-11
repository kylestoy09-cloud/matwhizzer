import { programOfSide } from '@/lib/auth/coachAccess'
import { CoachUsers } from '@/components/coach/CoachUsers'

export const dynamic = 'force-dynamic'

// Coach area → Users (Kyle 2026-12-11). The layout already checked the coach.
export default async function Page({ params }: { params: Promise<{ school: string; side: string }> }) {
  const { school, side } = await params
  return <CoachUsers schoolId={Number(school)} program={programOfSide(side)!} side={side} />
}
