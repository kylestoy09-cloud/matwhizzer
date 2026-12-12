import { programOfSide } from '@/lib/auth/coachAccess'
import { CoachScoreList } from '@/components/coach/CoachScore'

// parent live scoring → the program's matches (Kyle 2026-12-11); the layout checked the scorer
export default async function Page({ params }: { params: Promise<{ school: string; side: string }> }) {
  const { school, side } = await params
  return <CoachScoreList schoolId={Number(school)} program={programOfSide(side)!} side={side} />
}
