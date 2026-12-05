// A section/group page, e.g. North I Group 3 (Kyle 2026-12-04, approved in the Aesthetic Tool): src/app/(site)/sections/_shared/GroupPageCore.tsx
import { Suspense } from 'react'
import { GroupPageCore } from '../../_shared/GroupPageCore'
import { GenderSync } from '../../GenderSync'

export const revalidate = 300

export default async function SectionGroupPage({ params, searchParams }: { params: Promise<{ section: string; group: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { section, group } = await params
  return (
    <>
      <Suspense><GenderSync /></Suspense>
      <GroupPageCore secSlug={section} grpSlug={group} raw={await searchParams} path={`/sections/${section}/${group}`} />
    </>
  )
}
