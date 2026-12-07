import { HomeTop } from '@/components/site/HomeTop'
import { HomeVideo } from '@/components/site/HomeVideo'
import { currentHomeVideo } from '@/lib/homeVideo'
import { createSupabaseAdmin } from '@/lib/supabase/service'

// The girls home (Kyle 2026-12-07): the 7 Things card with the poll beside it (under it on a phone) and My Schools /
// My Wrestlers under 7 Things; then the Classic Match of the Week when its switch is on. The State Champions list and
// everything below it (On the Podium, postseason team scores, tournament buttons) came off ("the girls home page needs
// to get rid of the state champions list and everything below that").
export default async function GirlsPage() {
  const homeVideo = await currentHomeVideo(createSupabaseAdmin() as never, 'F')
  return (
    <div className="max-w-5xl mx-auto px-4 py-10">
      <div className="space-y-10">
        <HomeTop gender="F" next challenge />
        {homeVideo && <HomeVideo video={homeVideo} />}
      </div>
    </div>
  )
}
