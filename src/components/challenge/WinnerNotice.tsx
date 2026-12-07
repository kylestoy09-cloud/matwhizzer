'use client'
// "You won" (Kyle 2026-12-07: "we will send their account a message so the next time they log in, they get the notice that
// they won and they will need to provide address for us to send their prize. the prize is a hat and a tshirt"). A signed-in
// winner with a prize not yet claimed sees this under the header on every page until they send their size and address
// (/challenge/claim). Read in the browser, so public pages stay cached; signed out it asks nothing more.
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'

// demo: show it (the Aesthetic Tool's Winner view)
export function WinnerNotice({ demo = false, onClaim }: { demo?: boolean; onClaim?: () => void }) {
  const [open, setOpen] = useState(0)
  const path = usePathname()
  useEffect(() => {
    if (demo) return
    fetch('/api/challenge/claim').then(r => r.json())
      .then(d => setOpen(d.signedIn ? (d.claims ?? []).filter((c: { submitted_at: string | null; declined_at?: string | null }) => !c.submitted_at && !c.declined_at).length : 0))
      .catch(() => {})
  }, [path, demo])
  if (!demo && (!open || path?.startsWith('/challenge/claim'))) return null
  return (
    <div className="border-b px-4 py-2 text-center text-sm text-white" style={{ background: '#d4192a', borderColor: '#a3111f' }}>
      <b>You won the Mat Whizzer Daily Challenge!</b> Your prize is a Mat Whizzer hat and t-shirt.{' '}
      {onClaim ? <button onClick={onClaim} className="font-bold underline">Tell us your shirt size and where to send →</button> : <Link href="/challenge/claim" className="font-bold underline">Tell us your shirt size and where to send →</Link>}
    </div>
  )
}
