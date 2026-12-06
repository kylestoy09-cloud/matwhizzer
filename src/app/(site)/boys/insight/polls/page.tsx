import { PollCard } from '@/components/site/PollCard'

// Insight · Polls (Kyle 2026-12-06, approved): today's poll — vote once signed in, then the results
export default function Page() {
  return <div className="max-w-xl"><PollCard empty="No poll today." gender="M" /></div>
}
