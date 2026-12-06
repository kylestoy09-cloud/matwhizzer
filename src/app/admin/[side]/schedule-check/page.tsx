// Schedule Check (Kyle 2026-12-06): TrackWrestling's master dual list against our schedule. Each side its own.
import { notFound, redirect } from 'next/navigation'
import { createSupabaseServer } from '@/lib/supabase/server'
import { isAdminSide } from '@/lib/admin-side'
import { ScheduleCheckClient } from './ScheduleCheckClient'

export const dynamic = 'force-dynamic'

export default async function Page({ params }: { params: Promise<{ side: string }> }) {
  const { side } = await params
  if (!isAdminSide(side)) notFound()
  const sb = await createSupabaseServer()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) redirect('/admin/login')
  return (
    <div className="max-w-5xl space-y-3 p-4 sm:p-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">{side === 'girls' ? 'Girls' : 'Boys'} Schedule Check</h1>
        <p className="text-sm text-slate-500">TrackWrestling’s master dual list against our schedule.</p>
      </div>
      <ScheduleCheckClient gender={side === 'girls' ? 'F' : 'M'} side={side} />
    </div>
  )
}
