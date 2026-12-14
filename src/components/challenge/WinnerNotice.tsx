'use client'
// "You won" (Kyle 2026-12-07: "we will send their account a message so the next time they log in, they get the notice that
// they won and they will need to provide address for us to send their prize. the prize is a hat and a tshirt"). A signed-in
// winner with a prize not yet claimed sees this under the header on every page until they send their size and address
// (/challenge/claim). Read in the browser, so public pages stay cached; signed out it asks nothing more.
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { weekName, weekStart, easternDate, RECEIPT_ASK_DAYS } from '@/lib/challenge'
import { ClaimForm } from './ChallengeExtras'

type PopClaim = { id: number; week_start: string; kind: 'top' | 'random'; submitted_at: string | null; declined_at?: string | null; mailed_at?: string | null; received_at?: string | null; address1?: string | null; message_title?: string | null; message_body?: string | null }
const seen = (k: string) => { try { return !!sessionStorage.getItem(`mw-prize-${k}`) } catch { return false } }
const later = (k: string) => { try { sessionStorage.setItem(`mw-prize-${k}`, '1') } catch { /* private mode */ } }

// demo: show it (the Aesthetic Tool's Winner view)
// kind: the challenge winner (red) or the random draw (powder blue), each with its own words
export function WinnerNotice({ demo, onClaim }: { demo?: 'top' | 'random'; onClaim?: () => void }) {
  const [open, setOpen] = useState(0)
  const [kind, setKind] = useState<'top' | 'random'>(demo ?? 'top')
  const [week, setWeek] = useState<string>(weekStart(easternDate()))
  const path = usePathname()
  // pop-ups (Kyle 2026-12-14): the prize form when they sign in (with the message sent to them), and a week after the
  // prize is marked mailed, "did it arrive?". Each shows once a browser session until it is answered.
  const [pop, setPop] = useState<PopClaim | null>(null)
  const [ask, setAsk] = useState<PopClaim | null>(null)
  const [busy, setBusy] = useState(false)
  const [thanks, setThanks] = useState<string | null>(null)
  const [done, setDone] = useState(false)   // the pop-up's form was sent or waived: the banner goes, Later becomes Close
  useEffect(() => {
    if (demo) return
    fetch('/api/challenge/claim').then(r => r.json())
      .then(d => {
        const all: PopClaim[] = d.signedIn ? d.claims ?? [] : []
        const o = all.filter(c => !c.submitted_at && !c.declined_at)
        setOpen(o.length); if (o[0]) { setKind(o[0].kind); setWeek(o[0].week_start) }
        setPop(o[0] && !seen(`claim${o[0].id}`) ? o[0] : null)
        const due = all.find(c => c.mailed_at && !c.received_at && c.address1 && Date.now() - Date.parse(c.mailed_at) >= RECEIPT_ASK_DAYS * 864e5)
        setAsk(due && !seen(`got${due.id}`) ? due : null)
      })
      .catch(() => {})
  }, [path, demo])
  const answer = async (c: PopClaim, got: boolean) => {
    setBusy(true)
    const r = await fetch('/api/challenge/claim', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: c.id, action: got ? 'received' : 'not_received' }) }).catch(() => null)
    setBusy(false); later(`got${c.id}`)
    setThanks(r?.ok ? (got ? 'Great! Your name, size and address have been deleted.' : 'Thanks for telling us. We’ll look into it.') : 'We couldn’t save that. We’ll ask again next time.')
  }
  const modal = !demo && !path?.startsWith('/challenge/claim') && (ask ? (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-md border border-slate-300 bg-white shadow-xl">
        <div className="bg-slate-900 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-white">Message from Mat Whizzer</div>
        <div className="px-4 py-4">
          {thanks ? (<>
            <p className="text-sm text-slate-800">{thanks}</p>
            <button onClick={() => { setAsk(null); setThanks(null) }} className="mt-4 bg-black px-4 py-1.5 text-sm font-semibold text-white">Close</button>
          </>) : (<>
            <h2 className="text-lg font-bold text-slate-900">Did your Daily Challenge prize arrive?</h2>
            <p className="mt-2 text-sm text-slate-700">We mailed your {weekName(ask.week_start)} prize on {new Date(ask.mailed_at!).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}. Once you tell us it arrived, we delete your name, size and address.</p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button disabled={busy} onClick={() => answer(ask, true)} className="bg-emerald-700 px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-50">Yes, I got it</button>
              <button disabled={busy} onClick={() => answer(ask, false)} className="border border-slate-400 px-4 py-1.5 text-sm font-semibold text-slate-700 disabled:opacity-50">Not yet</button>
            </div>
          </>)}
        </div>
      </div>
    </div>
  ) : pop ? (
    <div className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto bg-black/40 p-4" role="dialog" aria-modal="true">
      <div className="my-6 w-full max-w-lg border border-slate-300 bg-white shadow-xl">
        <div className="flex items-center bg-slate-900 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-white">Message from Mat Whizzer<button onClick={() => { later(`claim${pop.id}`); setPop(null); setDone(false) }} className="ml-auto normal-case font-normal underline">{done ? 'Close' : 'Later'}</button></div>
        {pop.message_body && <div className="border-b border-slate-200 px-4 py-3">{pop.message_title && <h2 className="text-lg font-bold text-slate-900">{pop.message_title}</h2>}<p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{pop.message_body}</p></div>}
        <ClaimForm onDone={() => { setDone(true); setOpen(n => Math.max(0, n - 1)) }} />
      </div>
    </div>
  ) : null)
  if (!demo && (!open || path?.startsWith('/challenge/claim'))) return modal || null
  return (<>
    {modal}
    <div className="border-b px-4 py-2 text-center text-sm text-white" style={kind === 'top' ? { background: '#d4192a', borderColor: '#a3111f' } : { background: '#0080c6', borderColor: '#005f94' }}>
      <b>{kind === 'top' ? `You won ${weekName(week)} of the Mat Whizzer Daily Challenge!` : `Your name was drawn in ${weekName(week)} of the Mat Whizzer Daily Challenge!`}</b> Your prize is a Mat Whizzer hat and t-shirt.{' '}
      {onClaim ? <button onClick={onClaim} className="font-bold underline">Tell us your shirt size and where to send →</button> : <Link href="/challenge/claim" className="font-bold underline">Tell us your shirt size and where to send →</Link>}
    </div>
  </>)
}
