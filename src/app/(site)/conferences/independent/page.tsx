// The Independent schools' page: the conference page like the rest (Kyle 2026-12-04)
import { ConferencePageCore } from '../_shared/ConferencePageCore'

export const revalidate = 300

export default async function IndependentPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <ConferencePageCore slug="independent" raw={await searchParams} path="/conferences/independent" />
}
