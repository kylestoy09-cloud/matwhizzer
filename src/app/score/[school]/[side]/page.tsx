import { redirect } from 'next/navigation'

export default async function Page({ params }: { params: Promise<{ school: string; side: string }> }) {
  const { school, side } = await params
  redirect(`/score/${school}/${side}/score`)
}
