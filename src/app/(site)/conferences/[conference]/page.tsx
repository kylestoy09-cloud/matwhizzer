// A conference's page (Kyle 2026-12-04, approved in the Aesthetic Tool): src/app/(site)/conferences/_shared/ConferencePageCore.tsx
import { ConferencePageCore } from '../_shared/ConferencePageCore'

export const revalidate = 300

export default async function ConferencePage({ params, searchParams }: { params: Promise<{ conference: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { conference } = await params
  return <ConferencePageCore slug={conference} raw={await searchParams} path={`/conferences/${conference}`} />
}
