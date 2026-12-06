// The public match card (Kyle 2026-12-02/03; live 12-03 with the school Schedule's links): a scheduled dual or tri / quad pairing, at its result address
// (/meets/<event or pairing id>). Upcoming → the card; once wrestled the page shows the result (resolveCard().result).
import { PublicMatchCard, type MeetDetail } from '@/components/matchcard/MatchCard'
import { resolveCard, scheduledCard } from '@/lib/matchCardSchedule'
import { teamRanks } from '@/lib/publicRankings'

export async function MatchCardCore({ id, pairHref, preview }: { id: string; pairHref?: string; preview?: { teamRank?: boolean } }) {
  const r = await resolveCard(id)
  if (!r) return <p className="text-sm text-slate-500 text-center py-12">Not a scheduled dual or tri / quad pairing (pushed). Pick another card id.</p>
  const card = await scheduledCard(r.g, id)
  if (!card) return null
  // the State team ranking next to each school's name (Kyle 2026-12-06, approved; live for every card)
  if (preview?.teamRank !== false) {
    const m = (card as unknown as MeetDetail).meet, ranks = await teamRanks(r.g)
    const rk = (id: number | null) => (id != null ? ranks[id]?.state ?? null : null)
    if (rk(m.school_a_id)) m.school_a = `#${rk(m.school_a_id)} ${m.school_a}`
    if (rk(m.school_b_id)) m.school_b = `#${rk(m.school_b_id)} ${m.school_b}`
  }
  return (
    <>
      {r.result && <p className="max-w-3xl mx-auto mb-3 text-xs text-slate-500">Wrestled: on the site this address opens <a className="underline" href={`/meets/${r.result}`}>the result</a>.</p>}
      <PublicMatchCard detail={card as unknown as MeetDetail} pairHref={pairHref} />
    </>
  )
}
