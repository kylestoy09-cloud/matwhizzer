import { redirect } from 'next/navigation'
import { createSupabaseServer } from '@/lib/supabase/server'
import { AdminBackButton } from '@/app/admin/AdminBackButton'
import { ClassificationsImportClient } from './ClassificationsImportClient'

export const dynamic = 'force-dynamic'

// The NJSIAA group classifications import (Kyle 2026-12-04)
export default async function ClassificationsImportPage({ params }: { params: Promise<{ side: string }> }) {
  const { side } = await params
  const supabase = await createSupabaseServer()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/admin/login')
  return (
    <div className="mx-auto max-w-5xl px-6 py-8">
      <div className="mb-2"><AdminBackButton /></div>
      <h1 className="text-2xl font-bold text-slate-900">Classifications Import — {side === 'girls' ? 'Girls' : 'Boys'}</h1>
      <p className="mb-6 mt-1 text-sm text-slate-500">Drop the NJSIAA group classifications PDF. Each school&apos;s section, group and enrollment are read and matched to our schools; review the changes, then apply. Last season&apos;s groups are kept.</p>
      <ClassificationsImportClient gender={side === 'girls' ? 'F' : 'M'} />
    </div>
  )
}
