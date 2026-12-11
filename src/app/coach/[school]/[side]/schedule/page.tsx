import { programOfSide } from '@/lib/auth/coachAccess'
import { CoachSchedule } from '@/components/coach/CoachSchedule'

// Coach area → Schedule (Kyle 2026-12-11)
export default async function Page({ params }: { params: Promise<{ school: string; side: string }> }) {
  const { school, side } = await params
  return <CoachSchedule schoolId={Number(school)} program={programOfSide(side)!} side={side} />
}
