import { PollCard } from '@/components/site/PollCard'

// Insight · Polls (Kyle 2026-12-06, approved): the current poll — vote once signed in, then the results; the home page's
// look (Kyle 2026-12-07: "the poll on the insights page doesn't look like the poll on the home page, they should")
export default function Page() {
  return <div className="max-w-xl"><PollCard fresh empty="No poll right now." gender="M" /></div>
}
