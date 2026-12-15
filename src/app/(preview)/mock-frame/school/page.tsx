// The Aesthetic Tool's phone frame for a school page (Kyle 2026-12-10: "school profile on the mobile is tight … move that
// button and anchor to the right hand side of the header"): the real school page with the change waiting on Kyle, opened by
// the mock in a 390-px frame so its phone styles show. Admins only (anyone else: 404); outside /admin and the CDN paths.
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { createSupabaseServer } from '@/lib/supabase/server'
import { isAdminUser } from '@/lib/auth/isAdminUser'
import { SchoolProfileCore } from '@/app/(site)/schools/_shared/SchoolProfileCore'
import { SiteLookProvider } from '@/components/site/SiteLookProvider'
import { getSiteLook } from '@/lib/siteLookServer'
import { fontsCss } from '@/lib/siteLook'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { robots: { index: false, follow: false } }

export default async function SchoolPhoneFrame({ searchParams }: { searchParams: Promise<{ id?: string; g?: string; ran?: string }> }) {
  const sb = await createSupabaseServer()
  const { data: { user } } = await sb.auth.getUser()
  if (!user || !(await isAdminUser(user.id))) notFound()
  const { id, g, ran } = await searchParams
  if (!id) notFound()
  const gender = g === 'girls' ? 'girls' : 'boys'
  // the site's look around it, as on a public page (fonts, colors: without it the season picker and program link lost their style)
  const look = await getSiteLook()
  const css = fontsCss([look.font, look.titleFont])
  return <SiteLookProvider look={look}>{css && <link rel="stylesheet" href={css} precedence="default" />}<main className="relative z-10 bg-white"><SchoolProfileCore schoolParam={id} gender={gender} activeTab={gender === 'girls' ? 'postseason' : 'schedule'} preview={{ schoolRan: ran === '1', trophyCase: true, grads: true, upcoming: true, ranked: true, allTimeLineup: true, followRight: true, frame: true }} /></main></SiteLookProvider>
}
