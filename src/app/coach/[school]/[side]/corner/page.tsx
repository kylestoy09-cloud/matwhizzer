import { programOfSide } from '@/lib/auth/coachAccess'
import { CoachCorner } from '@/components/coach/CoachCorner'

export default async function Page({ params }: { params: Promise<{ school: string; side: string }> }) {
  const { school, side } = await params
  return <CoachCorner schoolId={Number(school)} program={programOfSide(side)!} />
}
