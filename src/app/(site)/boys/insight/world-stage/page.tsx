import { WorldListCore } from '@/components/site/WorldProfile'
import { loadWorldRoster } from '@/lib/world/public'

// Insight · World Stage (Kyle 2026-11-30): NJSIAA wrestlers who represented the US at the senior World Championships
// and the Olympic Games (men's freestyle). Data cached 5 minutes (src/lib/world/public.ts).
export const revalidate = 300

export default async function Page() {
  return <WorldListCore rows={await loadWorldRoster()} embedded />
}
