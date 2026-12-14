import { redirect } from 'next/navigation'

// The course's first address. It lives at /whizzer-scoring-101 (Kyle 2026-12-14); links already sent still work.
export default async function Page({ searchParams }: { searchParams: Promise<{ back?: string }> }) {
  const { back } = await searchParams
  redirect(`/whizzer-scoring-101${back ? `?back=${encodeURIComponent(back)}` : ''}`)
}
