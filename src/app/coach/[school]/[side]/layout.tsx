import { notFound, redirect } from 'next/navigation'
import { getCoach, programOfSide, requireCoach } from '@/lib/auth/coachAccess'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { CoachShell } from '@/components/coach/CoachShell'
import { eventsToCheck } from '@/lib/coachSchedule'
import { getWorkingSeason } from '@/lib/season-context'

export const dynamic = 'force-dynamic'

// One school's program (Kyle 2026-12-11: "limited to one gender and one program"). Only its coach, or an admin previewing.
export default async function CoachProgramLayout({ children, params }: { children: React.ReactNode; params: Promise<{ school: string; side: string }> }) {
  const { school, side } = await params
  const id = Number(school)
  const program = programOfSide(side)
  if (!program || !Number.isInteger(id)) notFound()
  const c = await requireCoach(id, program)
  if (!c) { if (!(await getCoach())) redirect('/signin'); redirect('/coach') }
  const { data: s } = await createSupabaseAdmin().from('schools').select('display_name, logo_url, color_primary, primary_color').eq('id', id).maybeSingle()
  if (!s) notFound()
  const toCheck = await eventsToCheck(id, program, (await getWorkingSeason(program)).id)
  return (
    <CoachShell schoolId={id} side={side as 'boys' | 'girls'} name={s.display_name} logo={s.logo_url} color={s.color_primary ?? s.primary_color ?? null} preview={c.isAdmin} toCheck={toCheck}>
      {children}
    </CoachShell>
  )
}
