import { redirect } from 'next/navigation'
import Link from 'next/link'
import { createSupabaseServer } from '@/lib/supabase/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { parentScoring } from '@/lib/auth/parentScorer'
import { sideOfProgram } from '@/lib/auth/coachAccess'
import { COURSE_PATH } from '@/lib/scoreModes'

export const dynamic = 'force-dynamic'

// /score (Kyle 2026-12-11, parent scoring): the programs this account may live score; one goes straight in
export default async function ScoreHome() {
  const { data: { user } } = await (await createSupabaseServer()).auth.getUser()
  if (!user) redirect('/signin')
  const mine = await parentScoring(user.id)
  // Whizzer Scoring 101 first (Kyle 2026-12-14)
  if (mine.length && !user.user_metadata?.score_course_done) redirect(COURSE_PATH)
  if (mine.length === 1) redirect(`/score/${mine[0].school_id}/${sideOfProgram(mine[0].program)}/score`)
  const { data: sch } = mine.length ? await createSupabaseAdmin().from('schools').select('id, display_name').in('id', mine.map(m => m.school_id)) : { data: [] }
  const name = new Map((sch ?? []).map(s => [s.id as number, s.display_name as string]))
  return (
    <div className="mx-auto max-w-lg p-8">
      <h1 className="text-2xl font-bold">Live scoring</h1>
      {!mine.length ? <p className="mt-2 text-sm text-slate-600">You aren&apos;t set up to score for a team. Ask your team&apos;s coach to turn on Scoring for you.</p> : (
        <div className="mt-4 space-y-2">
          {mine.map(m => (
            <Link key={`${m.school_id}${m.program}`} href={`/score/${m.school_id}/${sideOfProgram(m.program)}/score`} className="block border border-slate-300 bg-white px-4 py-3 hover:bg-slate-50">
              <b>{name.get(m.school_id) ?? `School ${m.school_id}`}</b> · {m.program === 'F' ? 'Girls' : 'Boys'}
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
