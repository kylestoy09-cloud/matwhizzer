import { redirect } from 'next/navigation'

export default async function Page({ params }: { params: Promise<{ school: string; side: string }> }) {
  const { school, side } = await params
  redirect(`/coach/${school}/${side}/school`)
}
