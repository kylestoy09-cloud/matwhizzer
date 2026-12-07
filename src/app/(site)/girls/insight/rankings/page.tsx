import { InsightRankings } from '@/components/site/rankings/InsightRankings'

// Insight · Rankings, girls (Kyle 2026-12-07: shipped from the Aesthetic Tool mock): Preseason (Counties, Districts,
// Regions, Teams, Individuals, Classes, Off-Season) and Season (every published week). Data: /api/rankings/insight
export default function Page() {
  return <InsightRankings gender="F" />
}
