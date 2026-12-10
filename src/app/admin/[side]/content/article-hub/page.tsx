import { AdminBackButton } from '@/app/admin/AdminBackButton'
import { genderOfSide, type AdminSide } from '@/lib/admin-side'
import { SevenThingsHubClient } from './SevenThingsHubClient'

export const dynamic = 'force-dynamic'

// The 7 Things Hub (Kyle 2026-12-07: "let's modify the article hub and call it the 7 Things hub"); same address as the
// Article Hub it replaced
export default async function SevenThingsHubPage({ params }: { params: Promise<{ side: string }> }) {
  const { side } = await params
  return (
    <div className="mx-auto max-w-[1600px] px-4 pt-4 pb-16">
      <AdminBackButton />
      <h1 className="mt-4 mb-1 text-xl font-bold text-slate-900">7 Things Hub</h1>
      <p className="mb-4 text-sm text-slate-500">Write the 7 things for each tab and rank them, check off the Snap Shot lines for each tab&apos;s Daily Report, then Publish: it goes out at the next noon (right away if that time has passed).</p>
      <SevenThingsHubClient gender={genderOfSide(side as AdminSide)} />
    </div>
  )
}
