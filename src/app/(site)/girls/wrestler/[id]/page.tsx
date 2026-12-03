export const revalidate = 300

// Built on first visit, then kept and rebuilt at most every 5 minutes (season-readiness review 2026-11-30: every
// profile visit was a fresh build). An empty list = no profiles built ahead of time; every id still works.
export async function generateStaticParams() { return [] }

import { WrestlerProfileCore } from '@/app/(site)/wrestler/_shared/WrestlerProfileCore'

export default async function GirlsWrestlerPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  return <WrestlerProfileCore wrestlerId={id} preview={{ offseason: true, order: true, career: true, rosterLine: true }} />
}
