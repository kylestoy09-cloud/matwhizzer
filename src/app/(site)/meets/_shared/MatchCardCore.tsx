// The public match card (Kyle 2026-12-02/03; live 12-03 with the school Schedule's links): a scheduled dual or tri / quad pairing, at its result address
// (/meets/<event or pairing id>). Upcoming → the card; once wrestled the page shows the result (resolveCard().result).
import { PublicMatchCard, type MeetDetail } from '@/components/matchcard/MatchCard'
import { resolveCard, scheduledCard } from '@/lib/matchCardSchedule'

export async function MatchCardCore({ id, pairHref }: { id: string; pairHref?: string }) {
  const r = await resolveCard(id)
  if (!r) return <p className="text-sm text-slate-500 text-center py-12">Not a scheduled dual or tri / quad pairing (pushed). Pick another card id.</p>
  const card = await scheduledCard(r.g, id)
  if (!card) return null
  return (
    <>
      {r.result && <p className="max-w-3xl mx-auto mb-3 text-xs text-slate-500">Wrestled: on the site this address opens <a className="underline" href={`/meets/${r.result}`}>the result</a>.</p>}
      <PublicMatchCard detail={card as unknown as MeetDetail} pairHref={pairHref} />
    </>
  )
}
