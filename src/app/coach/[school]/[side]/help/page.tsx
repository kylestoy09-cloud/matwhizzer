import { programOfSide } from '@/lib/auth/coachAccess'
import { CoachHelp } from '@/components/coach/CoachHelp'

export const dynamic = 'force-dynamic'

// Coach area → Help (Kyle 2026-12-15). The layout already checked the coach.
export default async function Page({ params }: { params: Promise<{ school: string; side: string }> }) {
  const { school, side } = await params
  return <CoachHelp schoolId={Number(school)} program={programOfSide(side)!} />
}
