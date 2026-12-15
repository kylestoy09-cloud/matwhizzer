import { redirect } from 'next/navigation'
import { createSupabaseServer } from '@/lib/supabase/server'
import { SponsorBannersClient } from './SponsorBannersClient'

export const dynamic = 'force-dynamic'

// Admin → Banners → Sponsor Banners (Kyle 2026-12-15): the ad control center
export default async function Page() {
  const sb = await createSupabaseServer()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) redirect('/admin/login')
  return <SponsorBannersClient />
}
