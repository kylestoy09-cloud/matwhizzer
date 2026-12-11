import { programOfSide } from '@/lib/auth/coachAccess'
import { CoachSchoolEditor } from '@/components/coach/CoachSchoolEditor'

export default async function Page({ params }: { params: Promise<{ school: string; side: string }> }) {
  const { school, side } = await params
  return <CoachSchoolEditor schoolId={Number(school)} program={programOfSide(side)!} side={side} />
}
