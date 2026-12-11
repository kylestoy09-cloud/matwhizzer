import { redirect } from 'next/navigation'
import Link from 'next/link'
import { getCoach, sideOfProgram } from '@/lib/auth/coachAccess'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { CoachSchoolPicker } from '@/components/coach/CoachSchoolPicker'

export const dynamic = 'force-dynamic'

// /coach: a coach with one program goes straight to it; with more, picks one. An admin picks any school to preview
// what its coach sees.
export default async function CoachHome() {
  const c = await getCoach()
  if (!c) redirect('/signin')
  if (!c.isAdmin && c.access.length === 1) redirect(`/coach/${c.access[0].school_id}/${sideOfProgram(c.access[0].program)}`)
  const ids = [...new Set(c.access.map(a => a.school_id))]
  const { data: sch } = ids.length ? await createSupabaseAdmin().from('schools').select('id, display_name').in('id', ids) : { data: [] }
  const name = new Map((sch ?? []).map(s => [s.id as number, s.display_name as string]))
  return (
    <div className="mx-auto max-w-lg p-8">
      <h1 className="text-2xl font-bold">Coach</h1>
      {c.isAdmin ? (
        <>
          <p className="mt-2 text-sm text-slate-600">Admin preview: open any school&apos;s coach area to see what its coach sees.</p>
          <CoachSchoolPicker />
        </>
      ) : c.access.length === 0 ? (
        <p className="mt-2 text-sm text-slate-600">Your account isn&apos;t set up for a school yet. Contact Mat Whizzer.</p>
      ) : (
        <div className="mt-4 space-y-2">
          {c.access.map(a => (
            <Link key={`${a.school_id}${a.program}`} href={`/coach/${a.school_id}/${sideOfProgram(a.program)}`} className="block border border-slate-300 bg-white px-4 py-3 hover:bg-slate-50">
              <b>{name.get(a.school_id) ?? `School ${a.school_id}`}</b> · {a.program === 'F' ? 'Girls' : 'Boys'}
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
