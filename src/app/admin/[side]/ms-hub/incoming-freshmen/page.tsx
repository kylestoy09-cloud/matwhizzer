import { redirect } from 'next/navigation'
import { createSupabaseServer } from '@/lib/supabase/server'
import { IncomingFreshmenClient } from './IncomingFreshmenClient'

export const dynamic = 'force-dynamic'

// Preview (Kyle 2026-11-29): the Middle School Hub's Incoming Freshmen tab, mock-first — not on the hub's tabs until
// Kyle approves it.
export default async function Page() {
  const sb = await createSupabaseServer()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) redirect('/admin/login')
  return <IncomingFreshmenClient />
}
