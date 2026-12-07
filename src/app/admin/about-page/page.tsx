import { createSupabaseServer } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { AdminBackButton } from '@/app/admin/AdminBackButton'
import { AboutPageEditor } from './AboutPageEditor'

export const dynamic = 'force-dynamic'

// Admin Settings · About Page (Kyle 2026-12-07): the About page's Mat Whizzer tab
export default async function AboutPageAdmin() {
  const supabase = await createSupabaseServer()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/admin/login')
  const { data: appUser } = await supabase.from('app_users').select('role').eq('id', user.id).single()
  if (!appUser || appUser.role !== 'admin') redirect('/admin')
  return (
    <div className="max-w-6xl mx-auto px-4 pt-4 pb-16">
      <AdminBackButton href="/admin" label="← Dashboard" />
      <h1 className="text-xl font-bold text-slate-900 mt-4 mb-1">About Page · Mat Whizzer tab</h1>
      <p className="mb-5 text-sm text-slate-500">What shows on the Mat Whizzer tab of the About page (Insight → About, boys and girls). Save puts it live right away.</p>
      <AboutPageEditor />
    </div>
  )
}
