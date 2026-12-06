'use client'
// The top of the home page under the header's score ticker (Kyle 2026-12-06): the 7 Things card with today's poll to its
// right on a desktop (under it, at the same width, on a phone), then My Schools / My Wrestlers under the 7 Things card.
// mobile: the phone layout regardless of the screen (the Aesthetic Tool's Mobile view); unset = follows the screen.
import { SevenThingsCard } from '@/components/site/rankings/SevenThingsCard'
import { PollCard } from '@/components/site/PollCard'
import { FollowingCards } from '@/components/site/FollowingCards'

export function HomeTop({ gender, mobile, font }: { gender: 'M' | 'F'; mobile?: boolean; font?: string }) {
  if (mobile) return (
    <div className="space-y-4">
      <SevenThingsCard gender={gender} mobile font={font} />
      <PollCard />
      <FollowingCards gender={gender} stacked />
    </div>
  )
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-6 lg:col-span-2">
        <SevenThingsCard gender={gender} font={font} />
        <div className="hidden lg:block"><FollowingCards gender={gender} /></div>
      </div>
      <div className="space-y-6">
        <PollCard />
        <div className="lg:hidden"><FollowingCards gender={gender} stacked /></div>
      </div>
    </div>
  )
}
