// Social Media (Kyle 2026-12-06: "let's build a social media page inside the article menu - put this tool there"): the
// ranking graphics, formatted and locked in the Aesthetic Tool (Social graphics). Here they're made, not styled: the
// fonts are the saved look's (src/lib/siteLook.ts social), the side opens on this admin side's rankings.
import { notFound, redirect } from 'next/navigation'
import { createSupabaseServer } from '@/lib/supabase/server'
import { isAdminSide } from '@/lib/admin-side'
import { getSiteLook } from '@/lib/siteLookServer'
import { LOOK_FONTS, fontStack, fontsCss } from '@/lib/siteLook'
import { SocialGraphicLab } from '@/app/admin/aesthetic/SocialGraphicLab'
import { SocialTabs } from './SocialTabs'
import { ChallengeGraphic } from './ChallengeGraphic'
import { SevenThingsGraphic } from './SevenThingsGraphic'
import { AboutGraphic } from './AboutGraphic'
import { PostEditor } from './PostEditor'
import { SiteGraphics } from './SiteGraphics'
import { createSupabaseAdmin } from '@/lib/supabase/service'

export const dynamic = 'force-dynamic'

export default async function Page({ params, searchParams }: { params: Promise<{ side: string }>; searchParams: Promise<{ from?: string; edition?: string }> }) {
  const { side } = await params
  // the 7 Things Hub's "Make graphics from this report" link lands on From the site → Daily Report, on that edition
  const sp = await searchParams, fromReport = sp.from === 'report'
  if (!isAdminSide(side)) notFound()
  const sb = await createSupabaseServer()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) redirect('/admin/login')
  const look = await getSiteLook()
  const body = fontStack(look.font) ?? 'sans-serif'
  const g = side === 'girls' ? 'F' as const : 'M' as const
  const { data: about } = await createSupabaseAdmin().from('site_content').select('body_md').eq('key', 'about_matwhizzer').maybeSingle()
  return (
    <div className="max-w-6xl space-y-3 p-4 sm:p-6">
      <link rel="stylesheet" href={fontsCss(Object.keys(LOOK_FONTS))!} precedence="default" />
      <div>
        <h1 className="text-xl font-bold text-slate-900">Social Media</h1>
        <p className="text-sm text-slate-500">Three ways to make a post, all in our look. Everything downloads as a picture; stories keep clear of Instagram&apos;s own buttons.</p>
      </div>
      <SocialTabs
        start={fromReport ? 'site' : undefined}
        create={<PostEditor gender={g} />}
        site={<SiteGraphics gender={g} fonts={{ title: fontStack(look.titleFont) ?? body, body }} start={fromReport ? { source: 'report', edition: /^[0-9a-f-]{36}$/i.test(sp.edition ?? '') ? sp.edition : undefined } : undefined} />}
        rankings={<SocialGraphicLab bodyFont={body} titleFont={fontStack(look.titleFont)} fonts={look.social} locked gender0={g} />}
        challenge={<ChallengeGraphic gender0={g} bodyFont={body} titleFont={fontStack(look.titleFont)} />}
        seven={<SevenThingsGraphic gender0={g} bodyFont={body} titleFont={fontStack(look.titleFont)} />}
        about={<AboutGraphic gender0={g} about={(about?.body_md as string | undefined) ?? ''} bodyFont={body} titleFont={fontStack(look.titleFont)} />} />
    </div>
  )
}
