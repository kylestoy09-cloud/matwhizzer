import { redirect } from 'next/navigation'
import { createSupabaseServer } from '@/lib/supabase/server'
import { AdminBackButton } from '@/app/admin/AdminBackButton'
import { MemorialsClient } from './MemorialsClient'

export const dynamic = 'force-dynamic'

// Memorial tournaments (Kyle 2026-11-28). Boys and girls each have their own tournaments and memorial rows.
export default async function MemorialsPage({ params }: { params: Promise<{ side: string }> }) {
  const { side } = await params
  const girls = side === 'girls'
  const supabase = await createSupabaseServer()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/admin/login')
  return (
    <div className="mx-auto max-w-5xl px-6 py-8">
      <div className="mb-2"><AdminBackButton /></div>
      <h1 className="text-2xl font-bold text-slate-900">Memorial Tournaments — {girls ? 'Girls' : 'Boys'}</h1>
      <p className="mb-6 mt-1 text-sm text-slate-500">Who each memorial tournament honors: a write-up and a photo, kept for every season of the tournament. The tournament page shows it only when there’s a write-up or a photo; otherwise the page stays standard. Amber = my first guess, not checked yet.</p>
      <MemorialsClient gender={girls ? 'F' : 'M'} />
    </div>
  )
}
