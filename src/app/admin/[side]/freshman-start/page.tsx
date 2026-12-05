import { redirect } from 'next/navigation'

// Freshman starting points moved into the Rankings Hub as a tab (Kyle 2026-12-05); the old address forwards there
export default async function FreshmanStartPage({ params }: { params: Promise<{ side: string }> }) {
  const { side } = await params
  redirect(`/admin/${side === 'girls' ? 'girls' : 'boys'}/rankings-hub?tab=freshman`)
}
