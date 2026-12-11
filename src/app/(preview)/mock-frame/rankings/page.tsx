// The Aesthetic Tool's phone frame for Insight → Rankings (Kyle 2026-12-10: a drop-down on every ranked wrestler in the
// preseason rankings): the real rankings with the change waiting on Kyle, opened by the mock in a 390-px frame so its
// phone styles show. Admins only (anyone else: 404); outside /admin and the CDN-cached paths.
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { createSupabaseServer } from '@/lib/supabase/server'
import { isAdminUser } from '@/lib/auth/isAdminUser'
import { InsightRankings } from '@/components/site/rankings/InsightRankings'
import { SiteLookProvider } from '@/components/site/SiteLookProvider'
import { getSiteLook } from '@/lib/siteLookServer'
import { fontsCss } from '@/lib/siteLook'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { robots: { index: false, follow: false } }

export default async function RankingsPhoneFrame({ searchParams }: { searchParams: Promise<{ g?: string }> }) {
  const sb = await createSupabaseServer()
  const { data: { user } } = await sb.auth.getUser()
  if (!user || !(await isAdminUser(user.id))) notFound()
  const { g } = await searchParams
  const look = await getSiteLook()
  const css = fontsCss([look.font, look.titleFont])
  return <SiteLookProvider look={look}>{css && <link rel="stylesheet" href={css} precedence="default" />}<main className="relative z-10 bg-white"><InsightRankings gender={g === 'F' ? 'F' : 'M'} preview={{ card: true }} /></main></SiteLookProvider>
}
