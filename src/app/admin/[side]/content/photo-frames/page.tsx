// Photo Frames moved into Social Media → Create (Kyle 2026-12-18: "make the social media tab just have everything
// including the photo frame"): frames are in its Frames tray. Old links land there.
import { notFound, redirect } from 'next/navigation'
import { isAdminSide } from '@/lib/admin-side'

export default async function Page({ params }: { params: Promise<{ side: string }> }) {
  const { side } = await params
  if (!isAdminSide(side)) notFound()
  redirect(`/admin/${side}/content/social-media`)
}
