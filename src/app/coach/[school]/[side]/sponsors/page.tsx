import { programOfSide } from '@/lib/auth/coachAccess'
import { CoachSponsors } from '@/components/coach/CoachSponsors'

export const dynamic = 'force-dynamic'

// School Profile → Sponsor Banners (Kyle 2026-12-15). The layout already checked the coach.
export default async function Page({ params }: { params: Promise<{ school: string; side: string }> }) {
  const { school, side } = await params
  return <CoachSponsors schoolId={Number(school)} program={programOfSide(side)!} />
}
