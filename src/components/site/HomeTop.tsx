'use client'
// The top of the home page under the header's score ticker (Kyle 2026-12-06): the 7 Things card with today's poll to its
// right on a desktop (under it, at the same width, on a phone), then My Schools / My Wrestlers under the 7 Things card.
// mobile: the phone layout regardless of the screen (the Aesthetic Tool's Mobile view); unset = follows the screen.
import { SevenThingsCard } from '@/components/site/rankings/SevenThingsCard'
import { PollCard } from '@/components/site/PollCard'
import { FollowingCards } from '@/components/site/FollowingCards'
import { ChallengeCard } from '@/components/challenge/ChallengeCard'
import { demoChallenge, demoPoll, demoFollowing, type DemoView } from '@/components/challenge/demoStates'
import type { PublicEdition } from '@/lib/sevenThingsShared'

// challenge: the Daily Challenge above the poll — one contest for boys and girls — with the new poll and My Schools /
// My Wrestlers looks (Kyle 2026-12-07; shipped from the Aesthetic Tool the same day: "everything in the aesthetic tool
// can now go live")
// view: the Aesthetic Tool's sample views (signed out, signed in, playing, answered, winner); 'live' = the real cards
// edition: a 7 Things Hub edition in the 7 Things card's place (the Aesthetic Tool mock until Kyle approves, 2026-12-07)
// foePick: My Wrestlers' next events with an opponent dropdown (Kyle 2026-12-09: mock approved, "ship it" — on everywhere)
export function HomeTop({ gender, mobile, font, next = false, challenge = false, view = 'live', edition, foePick = true }: { gender: 'M' | 'F'; mobile?: boolean; font?: string; next?: boolean; challenge?: boolean; view?: DemoView; edition?: PublicEdition | null; foePick?: boolean }) {
  const dc = demoChallenge(view), dp = demoPoll(view), df = demoFollowing(view)
  if (mobile) return (
    <div className="min-w-0 space-y-4">
      <SevenThingsCard gender={gender} mobile font={font} edition={edition} key={`7-${edition?.id ?? 'pre'}`} />
      {challenge && <ChallengeCard key={`challenge-${view}`} demo={dc} />}
      <PollCard key={`poll-${view}`} gender={gender} fresh={challenge} demo={dp} />
      <FollowingCards gender={gender} stacked next={next} fresh={challenge} signedOut={view === 'out'} sample={df} foePick={foePick} key={`follow-${view}`} />
    </div>
  )
  return (
    // min-w-0 on each column: the 7 Things tab rows scroll inside the card instead of stretching it past the screen
    // (Kyle 2026-12-06: the card was wider than the header on a phone)
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <div className="min-w-0 space-y-6 lg:col-span-2">
        <SevenThingsCard gender={gender} font={font} edition={edition} key={`7-${edition?.id ?? 'pre'}`} />
        <div className="hidden lg:block"><FollowingCards gender={gender} next={next} fresh={challenge} signedOut={view === 'out'} sample={df} foePick={foePick} key={`follow-${view}`} /></div>
      </div>
      <div className="min-w-0 space-y-6">
        {challenge && <ChallengeCard key={`challenge-${view}`} demo={dc} />}
        <PollCard key={`poll-${view}`} gender={gender} fresh={challenge} demo={dp} />
        <div className="lg:hidden"><FollowingCards gender={gender} stacked next={next} fresh={challenge} signedOut={view === 'out'} sample={df} foePick={foePick} key={`follow-${view}`} /></div>
      </div>
    </div>
  )
}
