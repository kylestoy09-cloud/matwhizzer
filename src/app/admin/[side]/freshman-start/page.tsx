import { redirect } from 'next/navigation'
import { createSupabaseServer } from '@/lib/supabase/server'
import { AdminBackButton } from '@/app/admin/AdminBackButton'
import { FreshmanStartClient } from './FreshmanStartClient'

export const dynamic = 'force-dynamic'

// Freshman starting points (Kyle 2026-12-04): each qualified freshman, weight by weight
export default async function FreshmanStartPage({ params }: { params: Promise<{ side: string }> }) {
  const { side } = await params
  const supabase = await createSupabaseServer()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/admin/login')
  return (
    <div className="mx-auto max-w-5xl px-6 py-8">
      <div className="mb-2"><AdminBackButton /></div>
      <h1 className="text-2xl font-bold text-slate-900">Freshman Starting Points — {side === 'girls' ? 'Girls' : 'Boys'}</h1>
      <p className="mb-6 mt-1 text-sm text-slate-500">Freshmen with a scored middle school or offseason result start with postseason points instead of 0, kept until this season&apos;s postseason replaces them. The result&apos;s score only suggests a band; it has no bearing on WRR. Set each one by weight.</p>
      <FreshmanStartClient gender={side === 'girls' ? 'F' : 'M'} />
    </div>
  )
}
