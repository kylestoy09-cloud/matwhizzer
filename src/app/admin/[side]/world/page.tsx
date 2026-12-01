import { AdminBackButton } from '@/app/admin/AdminBackButton'
import { WorldClient } from './WorldClient'

export const dynamic = 'force-dynamic'

// World stage — Men's Freestyle (Kyle 2026-11-30): the US reps at the senior Worlds and Olympics, tied to NJSIAA wrestlers
export default function WorldPage() {
  return (
    <div className="mx-auto max-w-[1600px] px-4 pt-4 pb-16">
      <AdminBackButton />
      <h1 className="mt-4 mb-1 text-xl font-bold text-slate-900">Men&apos;s Freestyle — World Stage</h1>
      <p className="mb-4 text-sm text-slate-500">Every US rep at the senior World Championships and the Olympics, tied to NJSIAA wrestlers (anyone on an NJSIAA postseason record). Certain matches (same full name, the only NJSIAA wrestler with it, 3–25 years after high school) go in on their own; everything else waits here for you.</p>
      <WorldClient />
    </div>
  )
}
