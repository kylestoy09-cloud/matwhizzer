import { notFound } from 'next/navigation'
import GirlsPage from './GirlsPage'

export const dynamic = 'force-dynamic'

// Girls only: boys jamborees import through the regular dual meet import
// ?name=&date= (MM/DD/YYYY): filled in from the Tournament Hub's Jamborees tab
export default async function Page({ params, searchParams }: { params: Promise<{ side: string }>; searchParams: Promise<{ name?: string; date?: string }> }) {
  const { side } = await params
  const sp = await searchParams
  if (side !== 'girls') notFound()
  return <GirlsPage name={sp.name} date={sp.date} />
}
