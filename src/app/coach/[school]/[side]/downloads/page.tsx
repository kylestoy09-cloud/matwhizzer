import { programOfSide } from '@/lib/auth/coachAccess'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { CoachDownloads } from '@/components/coach/CoachDownloads'

export const dynamic = 'force-dynamic'

// Coach area → Downloads (Kyle 2026-12-11). The layout already checked the coach.
export default async function Page({ params }: { params: Promise<{ school: string; side: string }> }) {
  const { school, side } = await params
  const { data: s } = await createSupabaseAdmin().from('schools').select('display_name').eq('id', Number(school)).maybeSingle()
  return <CoachDownloads schoolId={Number(school)} program={programOfSide(side)!} schoolName={s?.display_name ?? 'School'} />
}
