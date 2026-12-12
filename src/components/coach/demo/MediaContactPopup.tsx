'use client'
// The demo's first-visit pop-up (heading "Media Contact", Kyle) (Kyle 2026-12-11: "the is mat whizzer a media contact should be a pop up when anyone first
// visits the page ... a small link TrackWrestling Media Contact with an ok to click through and when they click ok, have
// another box say - Or control everything yourself here with an x to go to the demo page"). Once per browser.
import { useEffect, useState } from 'react'

const SEEN = 'mw-schoolaccess-media-popup'
export function MediaContactPopup() {
  const [step, setStep] = useState<0 | 1 | 2>(0)   // 0 hidden, 1 media contact, 2 control it yourself
  useEffect(() => {
    let seen = false
    try { seen = localStorage.getItem(SEEN) === '1' } catch { /* private mode: show it */ }
    if (!seen) { const t = setTimeout(() => setStep(1), 0); return () => clearTimeout(t) }
  }, [])
  const close = () => { try { localStorage.setItem(SEEN, '1') } catch { /* ignore */ } setStep(0) }
  if (!step) return null
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4">
      <div className="relative w-full max-w-md bg-white p-6 shadow-2xl">
        {step === 1 ? (
          <>
            <h2 className="text-xl font-bold">Media Contact</h2>
            <p className="mt-2 text-sm">Add info@matwhizzer.com as a media contact on TrackWrestling so you can send your results to us after every match.</p>
            <a href="https://support.trackwrestling.com/en/article/42e91e-adding-media-contacts-and-sending-results" target="_blank" rel="noreferrer"
              className="mt-2 inline-block text-xs text-blue-700 underline">TrackWrestling Media Contact</a>
            <div className="mt-5 text-right"><button onClick={() => setStep(2)} className="bg-black px-6 py-1.5 font-semibold text-white">OK</button></div>
          </>
        ) : (
          <>
            <button onClick={close} aria-label="Close" className="absolute right-3 top-2 text-2xl leading-none text-slate-400 hover:text-black">×</button>
            <h2 className="pr-6 text-xl font-bold">Or control everything yourself here</h2>
          </>
        )}
      </div>
    </div>
  )
}
