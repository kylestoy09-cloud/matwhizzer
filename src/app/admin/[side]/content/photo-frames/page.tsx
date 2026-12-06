// Photo Frames (Kyle 2026-12-06): a photo in one of Kyle's frames with headlines on it, for social media. Articles menu.
import { notFound, redirect } from 'next/navigation'
import { createSupabaseServer } from '@/lib/supabase/server'
import { isAdminSide } from '@/lib/admin-side'
import { LOOK_FONTS, fontsCss } from '@/lib/siteLook'
import { PhotoFrameTool } from './PhotoFrameTool'

export const dynamic = 'force-dynamic'

export default async function Page({ params }: { params: Promise<{ side: string }> }) {
  const { side } = await params
  if (!isAdminSide(side)) notFound()
  const sb = await createSupabaseServer()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) redirect('/admin/login')
  return (
    <div className="max-w-6xl space-y-3 p-4 sm:p-6">
      <link rel="stylesheet" href={fontsCss(Object.keys(LOOK_FONTS))!} precedence="default" />
      <div>
        <h1 className="text-xl font-bold text-slate-900">Photo Frames</h1>
        <p className="text-sm text-slate-500">Pick a frame, add a photo, type a headline, then Download. The photo stays on this device.</p>
      </div>
      <PhotoFrameTool />
    </div>
  )
}
