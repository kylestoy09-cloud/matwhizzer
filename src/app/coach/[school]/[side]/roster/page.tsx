import { programOfSide } from '@/lib/auth/coachAccess'
import { CoachRoster } from '@/components/coach/CoachRoster'

// Coach area → Roster (Kyle 2026-12-11)
export default async function Page({ params }: { params: Promise<{ school: string; side: string }> }) {
  const { school, side } = await params
  return <CoachRoster schoolId={Number(school)} program={programOfSide(side)!} side={side} />
}
