import { notFound, redirect } from 'next/navigation'
import { getCoach, programOfSide, requireCoach } from '@/lib/auth/coachAccess'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { CoachShell } from '@/components/coach/CoachShell'
import { eventsToCheck } from '@/lib/coachSchedule'
import { getWorkingSeason } from '@/lib/season-context'
import { markPartnerOnLogin } from '@/lib/partnerSchool'
import { MediaContactAsk } from '@/components/site/MediaContactAsk'

export const dynamic = 'force-dynamic'

// One school's program (Kyle 2026-12-11: "limited to one gender and one program"). Only its coach, or an admin previewing.
export default async function CoachProgramLayout({ children, params }: { children: React.ReactNode; params: Promise<{ school: string; side: string }> }) {
  const { school, side } = await params
  const id = Number(school)
  const program = programOfSide(side)
  if (!program || !Number.isInteger(id)) notFound()
  const c = await requireCoach(id, program)
  if (!c) { if (!(await getCoach())) redirect('/signin'); redirect('/coach') }
  // a school that logs in is a partner (Kyle 2026-12-11); an admin previewing doesn't count
  if (!c.isAdmin) await markPartnerOnLogin(createSupabaseAdmin(), id, program, c.email ?? null)
  const { data: s } = await createSupabaseAdmin().from('schools').select('display_name, logo_url, color_primary, primary_color').eq('id', id).maybeSingle()
  if (!s) notFound()
  // a media contact on TrackWrestling yet? (School Contacts → Media contact; until then the coach sees how, Kyle 2026-12-11)
  const { data: mc } = await createSupabaseAdmin().from('school_program_partners').select('media_contact').eq('school_id', id).eq('program', program).maybeSingle()
  const toCheck = await eventsToCheck(id, program, (await getWorkingSeason(program)).id)
  // parents Mat Whizzer let score before this program had a head coach: its coaches say keep or remove (Kyle 2026-12-11;
  // assistants too, 2026-12-12)
  const { count: parentAsk } = !c.isAdmin
    ? await createSupabaseAdmin().from('school_team_members').select('user_id', { count: 'exact', head: true }).eq('school_id', id).eq('program', program).eq('can_score', true).eq('score_by_admin', true).is('coach_kept_at', null)
    : { count: 0 }
  // both programs here for this login (or an admin previewing): the Boys / Girls switch (Kyle 2026-12-11)
  const sides = (['boys', 'girls'] as const).filter(x => c.isAdmin || c.access.some(a => a.school_id === id && a.program === programOfSide(x)))
  return (
    <CoachShell schoolId={id} side={side as 'boys' | 'girls'} name={s.display_name} logo={s.logo_url} color={s.color_primary ?? s.primary_color ?? null} preview={c.isAdmin} toCheck={toCheck} mediaAsk={!mc?.media_contact} sides={[...sides]} parentAsk={parentAsk ?? 0}>
      {children}
      {!c.isAdmin && <MediaContactAsk />}
    </CoachShell>
  )
}
