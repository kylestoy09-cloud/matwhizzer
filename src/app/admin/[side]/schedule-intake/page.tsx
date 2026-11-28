import { redirect } from 'next/navigation'
import { createSupabaseServer } from '@/lib/supabase/server'
import { AdminBackButton } from '@/app/admin/AdminBackButton'
import { ScheduleIntakeClient } from './ScheduleIntakeClient'

export const dynamic = 'force-dynamic'

// Preseason step 4 and the in-season rounds (Kyle 2026-11-28). Boys and girls each load their own schedules.
export default async function ScheduleIntakePage({ params }: { params: Promise<{ side: string }> }) {
  const { side } = await params
  const girls = side === 'girls'
  const supabase = await createSupabaseServer()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/admin/login')
  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <div className="mb-2"><AdminBackButton /></div>
      <h1 className="text-2xl font-bold text-slate-900">Schedule Import — {girls ? 'Girls' : 'Boys'}</h1>
      <p className="mb-6 mt-1 text-sm text-slate-500">
        Every school’s Track schedule, sorted into duals (checked from both sides: same date, same home team), tris and quads
        (one event, “Host Quad”), tournaments and dual tournaments (checked against our tournaments). What’s settled goes to
        the master schedule; the rest waits here. Rounds: 11/28, 12/7, 12/21, 1/10.
      </p>
      <ScheduleIntakeClient side={girls ? 'girls' : 'boys'} />
    </div>
  )
}
