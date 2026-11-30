import { Suspense } from 'react'
import { SearchResults } from '@/app/(site)/search/SearchResults'

export const metadata = { title: 'Boys Wrestler Search' }

export default function Page() {
  return <Suspense><SearchResults gender="M" /></Suspense>
}
