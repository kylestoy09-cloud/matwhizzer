import { TournamentPageCore } from '../_shared/TournamentPageCore'

export const dynamic = 'force-dynamic'

export default async function TournamentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <TournamentPageCore id={id} preview={{ entrants: true, qualifiersTop: true }} />
}
