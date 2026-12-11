import { programOfSide } from '@/lib/auth/coachAccess'
import { CoachResults } from '@/components/coach/CoachResults'

// Coach area → Results (Kyle 2026-12-11)
export default async function Page({ params }: { params: Promise<{ school: string; side: string }> }) {
  const { school, side } = await params
  return <CoachResults schoolId={Number(school)} program={programOfSide(side)!} />
}
