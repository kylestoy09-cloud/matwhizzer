import { Suspense } from 'react'
import { SearchResults } from '@/app/(site)/search/SearchResults'

export const metadata = { title: 'Girls Wrestler Search' }

export default function Page() {
  return <Suspense><SearchResults gender="F" /></Suspense>
}
