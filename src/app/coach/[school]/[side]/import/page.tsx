import { programOfSide } from '@/lib/auth/coachAccess'
import { CoachImport } from '@/components/coach/CoachImport'

export const dynamic = 'force-dynamic'

// Coach area → Import (Kyle 2026-12-11). The layout already checked the coach.
export default async function Page({ params }: { params: Promise<{ school: string; side: string }> }) {
  const { school, side } = await params
  return <CoachImport schoolId={Number(school)} program={programOfSide(side)!} />
}
