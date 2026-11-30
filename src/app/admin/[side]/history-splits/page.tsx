import { redirect } from 'next/navigation'
import { createSupabaseServer } from '@/lib/supabase/server'
import { HistorySplitsClient } from './HistorySplitsClient'

export const dynamic = 'force-dynamic'

// Split history careers (Kyle 2026-11-29): one wrestler on two profiles because NJ Wrestling History spelled the name
// two ways (Jordan / Jordon Burroughs). Kyle merges each pair or marks it two wrestlers.
export default async function Page() {
  const sb = await createSupabaseServer()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) redirect('/admin/login')
  return <HistorySplitsClient />
}
