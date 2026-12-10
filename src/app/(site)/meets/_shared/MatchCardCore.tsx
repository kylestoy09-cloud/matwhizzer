// The public match card (Kyle 2026-12-02/03; live 12-03 with the school Schedule's links): a scheduled dual or tri / quad pairing, at its result address
// (/meets/<event or pairing id>). Upcoming → the card; once wrestled the page shows the result (resolveCard().result).
import { PublicMatchCard, type MeetDetail } from '@/components/matchcard/MatchCard'
import { resolveCard, scheduledCard } from '@/lib/matchCardSchedule'
import { teamRanks, wrestlerStateRanks } from '@/lib/publicRankings'

// rankHover: live for every card since 2026-12-10 (Kyle: "ship it")
export async function MatchCardCore({ id, pairHref, preview }: { id: string; pairHref?: string; preview?: { teamRank?: boolean; rankHover?: boolean } }) {
  const r = await resolveCard(id)
  if (!r) return <p className="text-sm text-slate-500 text-center py-12">Not a scheduled dual or tri / quad pairing (pushed). Pick another card id.</p>
  const card = await scheduledCard(r.g, id)
  if (!card) return null
  // the State team ranking next to each school's name (Kyle 2026-12-06, approved; live for every card)
  if (preview?.teamRank !== false) {
    const m = (card as unknown as MeetDetail).meet, ranks = await teamRanks(r.g)
    // the State rank in front; the section rank after, always with its section (Kyle 2026-12-06; written "(#2-South)" since
    // 2026-12-10, Kyle: "make it #11 Delsea · (#2-South)"): "#24 Point Pleasant Boro · (#3-Central)", or
    // "Collingswood · (#12-South)" for a team ranked only in its section
    const label = (id: number | null, name: string) => {
      const r = id != null ? ranks[id] : undefined
      return `${r?.state ? `#${r.state} ` : ''}${name}${r?.section ? ` · (#${r.section.rank}-${r.section.name})` : ''}`
    }
    m.school_a = label(m.school_a_id, m.school_a)
    m.school_b = label(m.school_b_id, m.school_b)
  }
  // a State-ranked wrestler carries the rank in front of the name (Kyle 2026-12-10): "#3 Tanner Hodgins"
  {
    const wr = await wrestlerStateRanks(r.g)
    for (const b of (card as unknown as MeetDetail).matches) {
      if (b.wrestler_a_id && wr[b.wrestler_a_id] && b.wrestler_a_name) b.wrestler_a_name = `#${wr[b.wrestler_a_id]} ${b.wrestler_a_name}`
      if (b.wrestler_b_id && wr[b.wrestler_b_id] && b.wrestler_b_name) b.wrestler_b_name = `#${wr[b.wrestler_b_id]} ${b.wrestler_b_name}`
    }
  }
  return (
    <>
      {r.result && <p className="max-w-3xl mx-auto mb-3 text-xs text-slate-500">Wrestled: on the site this address opens <a className="underline" href={`/meets/${r.result}`}>the result</a>.</p>}
      <PublicMatchCard detail={card as unknown as MeetDetail} pairHref={pairHref} rankHover={preview?.rankHover !== false} />
    </>
  )
}
