// Social Media (Kyle 2026-12-06: "let's build a social media page inside the article menu - put this tool there"): the
// ranking graphics, formatted and locked in the Aesthetic Tool (Social graphics). Here they're made, not styled: the
// fonts are the saved look's (src/lib/siteLook.ts social), the side opens on this admin side's rankings.
import { notFound, redirect } from 'next/navigation'
import { createSupabaseServer } from '@/lib/supabase/server'
import { isAdminSide } from '@/lib/admin-side'
import { getSiteLook } from '@/lib/siteLookServer'
import { LOOK_FONTS, fontStack, fontsCss } from '@/lib/siteLook'
import { SocialGraphicLab } from '@/app/admin/aesthetic/SocialGraphicLab'

export const dynamic = 'force-dynamic'

export default async function Page({ params }: { params: Promise<{ side: string }> }) {
  const { side } = await params
  if (!isAdminSide(side)) notFound()
  const sb = await createSupabaseServer()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) redirect('/admin/login')
  const look = await getSiteLook()
  const body = fontStack(look.font) ?? 'sans-serif'
  return (
    <div className="max-w-4xl space-y-3 p-6">
      <link rel="stylesheet" href={fontsCss(Object.keys(LOOK_FONTS))!} precedence="default" />
      <div>
        <h1 className="text-xl font-bold text-slate-900">Social Media</h1>
        <p className="text-sm text-slate-500">Ranking graphics: pick a list and a template, then Download PNG. The look is set in the Aesthetic Tool.</p>
      </div>
      <SocialGraphicLab bodyFont={body} titleFont={fontStack(look.titleFont)} fonts={look.social} locked gender0={side === 'girls' ? 'F' as const : 'M' as const} />
    </div>
  )
}
